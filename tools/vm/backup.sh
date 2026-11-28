#!/usr/bin/env bash
#
# Backs up everything this VM keeps that isn't on GitHub: accounts (the login
# server's database and keys), ranks, ladders, chat rooms, punishments, custom
# avatars and CSS, replays, the game server's settings and databases and, unless LOGS=no,
# its logs (battles, chat, modlog).
#
# install.sh sets this to run every night (the showdown-backup timer) and runs it
# before each update. To make one now:
#
#   sudo bash /opt/showdown/server/tools/vm/backup.sh
#
# Each backup is one file in /opt/showdown/backups, also copied to a Google Cloud
# Storage bucket if one is set, so a backup survives the VM. To put one back:
#
#   sudo bash /opt/showdown/server/tools/vm/restore.sh
#
# Settings are in /etc/showdown-backup.conf (see the README).

set -euo pipefail
umask 077 # (a backup holds password hashes and keys)

BASE=/opt/showdown
RUN_USER=showdown
SERVER_DIR="$BASE/server"
DB_TOOL="$SERVER_DIR/tools/vm/login-db.cjs"
CONF=/etc/showdown-backup.conf

# defaults: /etc/showdown-backup.conf changes them
BACKUP_DIR="$BASE/backups"
KEEP=7
LOGS=yes
BUCKET=""
BUCKET_KEEP=14
# shellcheck disable=SC1090
[[ -f "$CONF" ]] && source "$CONF"

warn() { printf '\033[1;33m!!  %s\033[0m\n' "$*" >&2; }
fail() { printf '\033[1;31mXX  %s\033[0m\n' "$*" >&2; exit 1; }

LABEL=""
UPLOAD=yes
while [[ $# -gt 0 ]]; do
	case "$1" in
		--label) LABEL=$(printf '%s' "${2:-}" | tr -cd 'a-z0-9-'); shift 2 ;;
		--no-upload) UPLOAD=no; shift ;;
		*) echo "Usage: sudo bash $0 [--label NAME] [--no-upload]"; exit 2 ;;
	esac
done

[[ $EUID -eq 0 ]] || fail "Run it with sudo:  sudo bash $0"
[[ -d "$SERVER_DIR" ]] || fail "There's no server in $SERVER_DIR to back up."
[[ "$KEEP" =~ ^[0-9]+$ && "$KEEP" -ge 1 ]] || fail "KEEP in $CONF has to be a number, at least 1."
[[ "$BUCKET_KEEP" =~ ^[0-9]+$ ]] || fail "BUCKET_KEEP in $CONF has to be a number (0 keeps every backup)."

NAME="showdown-backup-$(date -u +%Y%m%d-%H%M%S)${LABEL:+-$LABEL}"
FILE="$BACKUP_DIR/$NAME.tar.gz"
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

rm -f "$BACKUP_DIR"/*.partial

WORK=$(mktemp -d)
# the databases are copied as the servers' user (so SQLite's side files stay theirs)
DB_WORK=$(sudo -u "$RUN_USER" mktemp -d)
trap 'rm -rf "$WORK" "$DB_WORK" "$FILE.partial"' EXIT

# What goes in, as paths under /opt/showdown.
PATHS=()
for path in domain server/config data keys replays loginserver/config/config.cjs; do
	[[ -e "$BASE/$path" ]] && PATHS+=("$path")
done
[[ "$LOGS" == yes && -d "$SERVER_DIR/logs" ]] && PATHS+=(server/logs)

# Not the files in config/ that come from GitHub (restoring them would undo
# updates), except the two the VM changes: ranks and avatars.
sudo -u "$RUN_USER" git -C "$SERVER_DIR" ls-files config 2>/dev/null |
	grep -vxE 'config/(usergroups\.csv|avatars\.json)' | sed 's,^,server/,' > "$WORK/from-github" || true

# The SQLite databases are copied with SQLite's own backup, which is safe while
# the servers are using them; they go in the backup under sqlite/.
DATABASES=()
[[ -f "$BASE/data/login.sqlite" ]] && DATABASES+=(data/login.sqlite)
if [[ -d "$SERVER_DIR/databases" ]]; then
	while IFS= read -r db; do DATABASES+=("server/databases/$db"); done < <(
		find "$SERVER_DIR/databases" -maxdepth 1 -type f -name '*.db' -printf '%f\n' | sort)
fi
for db in "${DATABASES[@]}"; do
	copy="$DB_WORK/$(printf '%s' "$db" | tr / _)"
	sudo -u "$RUN_USER" node --no-warnings "$DB_TOOL" backup "$BASE/$db" "$copy" ||
		fail "Couldn't copy the database $BASE/$db"
	mkdir -p "$WORK/sqlite/$(dirname "$db")"
	mv "$copy" "$WORK/sqlite/$db"
done

cat > "$WORK/README.txt" <<EOF
A backup of the Pokémon Showdown server on $(cat "$BASE/domain" 2>/dev/null || hostname),
made $(date -u '+%Y-%m-%d %H:%M UTC') by tools/vm/backup.sh.

To put it back on this VM, or on a new one after running install.sh there:

    sudo bash /opt/showdown/server/tools/vm/restore.sh $NAME.tar.gz

Paths are under /opt/showdown, except sqlite/, which holds safe copies of
the SQLite databases (data/login.sqlite is every account).
EOF

# Room for it? (The files' full size, though compressed it's much smaller.)
NEED_KB=$(( $(du -sk "${PATHS[@]/#/$BASE/}" "$WORK" 2>/dev/null | awk '{s += $1} END {print s + 0}') + 512 * 1024 ))
FREE_KB=$(df -Pk "$BACKUP_DIR" | awk 'NR == 2 {print $4}')
if [[ "$FREE_KB" -lt "$NEED_KB" ]]; then
	fail "Not enough disk space: $((FREE_KB / 1024)) MB free, up to $((NEED_KB / 1024)) MB needed. Lower KEEP, or set LOGS=no, in $CONF."
fi

# (sockets can't be backed up, and the repl folder only has sockets)
tar -czf "$FILE.partial" --anchored --exclude='data/*.sqlite*' --exclude='server/logs/repl' \
	--exclude-from="$WORK/from-github" --warning=no-file-changed --warning=no-file-ignored \
	-C "$WORK" README.txt $([[ -d "$WORK/sqlite" ]] && echo sqlite) \
	-C "$BASE" "${PATHS[@]}" || [[ $? -eq 1 ]] # 1: a log file grew while being read, which is fine
mv "$FILE.partial" "$FILE"
# (older ones only go once this one is made)
mapfile -t OLD < <(find "$BACKUP_DIR" -maxdepth 1 -name 'showdown-backup-*.tar.gz' -printf '%f\n' | sort)
if [[ ${#OLD[@]} -gt $KEEP ]]; then
	for old in "${OLD[@]:0:${#OLD[@]}-KEEP}"; do rm -f "$BACKUP_DIR/$old"; done
fi
echo "Backed up to $FILE ($(du -h "$FILE" | cut -f1); keeping the newest $KEEP here)"

[[ -n "$BUCKET" && "$UPLOAD" == yes ]] || exit 0

# Copy it off the VM.
BUCKET="gs://${BUCKET#gs://}"
BUCKET="${BUCKET%/}"
if command -v gcloud >/dev/null; then
	gs_cp() { gcloud storage cp --quiet "$1" "$2"; }
	gs_ls() { gcloud storage ls "$1"; }
	gs_rm() { gcloud storage rm --quiet "$@"; }
elif command -v gsutil >/dev/null; then
	gs_cp() { gsutil -q cp "$1" "$2"; }
	gs_ls() { gsutil ls "$1"; }
	gs_rm() { gsutil -q rm "$@"; }
else
	fail "BUCKET is set, but this VM has neither gcloud nor gsutil to copy the backup there. It's kept in $BACKUP_DIR."
fi
if ! gs_cp "$FILE" "$BUCKET/"; then
	fail "Couldn't copy the backup to $BUCKET (it's kept in $BACKUP_DIR). If it says access is denied or insufficient scopes, see \"Backups\" in tools/vm/README.md."
fi
echo "Copied to $BUCKET/$NAME.tar.gz"
if [[ "$BUCKET_KEEP" -gt 0 ]]; then
	mapfile -t REMOTE < <(gs_ls "$BUCKET/showdown-backup-*.tar.gz" 2>/dev/null | grep -E '/showdown-backup-[^/]+\.tar\.gz$' | sort)
	if [[ ${#REMOTE[@]} -gt $BUCKET_KEEP ]]; then
		gs_rm "${REMOTE[@]:0:${#REMOTE[@]}-BUCKET_KEEP}" || warn "Couldn't delete the bucket's oldest backups."
	fi
	echo "Keeping the newest $BUCKET_KEEP in the bucket"
fi
