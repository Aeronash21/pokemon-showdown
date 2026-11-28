#!/usr/bin/env bash
#
# Puts back a backup made by backup.sh: accounts, ranks, ladders, chat rooms,
# punishments, settings, databases and logs. The servers stop while it runs
# (ending any battles), and this VM's current state is backed up first, so a
# restore can be undone.
#
#   sudo bash /opt/showdown/server/tools/vm/restore.sh           lists the backups
#   sudo bash /opt/showdown/server/tools/vm/restore.sh BACKUP    puts one back
#
# BACKUP is a name from the list, a path, or a gs://bucket/... address. On a new
# VM, run install.sh (with your web address) first, then this.

set -euo pipefail

BASE=/opt/showdown
RUN_USER=showdown
SERVER_DIR="$BASE/server"
CONF=/etc/showdown-backup.conf
BACKUP_DIR="$BASE/backups"
BUCKET=""
# shellcheck disable=SC1090
[[ -f "$CONF" ]] && source "$CONF"
[[ -n "$BUCKET" ]] && BUCKET="gs://${BUCKET#gs://}" && BUCKET="${BUCKET%/}"

step() { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }
fail() { printf '\033[1;31mXX  %s\033[0m\n' "$*" >&2; exit 1; }

BACKUP=""
YES=no
for arg in "$@"; do
	case "$arg" in
		--yes) YES=yes ;;
		-*) echo "Usage: sudo bash $0 [BACKUP] [--yes]"; exit 2 ;;
		*) BACKUP="$arg" ;;
	esac
done

[[ $EUID -eq 0 ]] || fail "Run it with sudo:  sudo bash $0 $*"
[[ -d "$SERVER_DIR" ]] || fail "There's no server in $SERVER_DIR. On a new VM, run install.sh first, then this."

if command -v gcloud >/dev/null; then
	gs_cp() { gcloud storage cp --quiet "$1" "$2"; }
	gs_ls() { gcloud storage ls "$1"; }
elif command -v gsutil >/dev/null; then
	gs_cp() { gsutil -q cp "$1" "$2"; }
	gs_ls() { gsutil ls "$1"; }
else
	gs_cp() { fail "This VM has neither gcloud nor gsutil to download from a bucket."; }
	gs_ls() { return 1; }
fi

if [[ -z "$BACKUP" ]]; then
	echo "Backups on this VM, newest first ($BACKUP_DIR):"
	find "$BACKUP_DIR" -maxdepth 1 -name 'showdown-backup-*.tar.gz' -printf '%f\t%s\n' 2>/dev/null | sort -r |
		awk -F'\t' '{printf "  %s  (%.1f MB)\n", $1, $2 / 1048576} END {if (!NR) print "  (none)"}'
	if [[ -n "$BUCKET" ]]; then
		echo "In $BUCKET:"
		{ gs_ls "$BUCKET/showdown-backup-*.tar.gz" 2>/dev/null || true; } | sed 's,.*/,,' | sort -r |
			awk '{print "  " $0} END {if (!NR) print "  (none, or the bucket can'"'"'t be read)"}'
	fi
	echo
	echo "To put one back:  sudo bash $0 NAME"
	exit 0
fi

WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

# Find it.
SOURCE=""
if [[ "$BACKUP" == gs://* ]]; then
	gs_cp "$BACKUP" "$WORK/backup.tar.gz" || fail "Couldn't download $BACKUP"
	SOURCE="$WORK/backup.tar.gz"
elif [[ -f "$BACKUP" ]]; then
	SOURCE="$BACKUP"
elif [[ -f "$BACKUP_DIR/$BACKUP" ]]; then
	SOURCE="$BACKUP_DIR/$BACKUP"
elif [[ -f "$BACKUP_DIR/$BACKUP.tar.gz" ]]; then
	SOURCE="$BACKUP_DIR/$BACKUP.tar.gz"
elif [[ -n "$BUCKET" && "$BACKUP" != */* ]]; then
	echo "Not on this VM; downloading it from $BUCKET"
	gs_cp "$BUCKET/${BACKUP%.tar.gz}.tar.gz" "$WORK/backup.tar.gz" || fail "Couldn't find $BACKUP here or in $BUCKET."
	SOURCE="$WORK/backup.tar.gz"
else
	fail "Couldn't find $BACKUP. To see the backups there are:  sudo bash $0"
fi
tar -xzOf "$SOURCE" README.txt > "$WORK/README.txt" 2>/dev/null || fail "$BACKUP isn't a backup made by backup.sh."
head -n 2 "$WORK/README.txt"

if [[ "$YES" != yes ]]; then
	[[ -t 0 ]] || fail "Not running in a terminal, so I can't ask first. Add --yes to go ahead."
	echo
	read -rp "Replace this VM's accounts, ranks, ladders and settings with it? The servers restart, ending any battles. [y/N] " ANSWER
	[[ "$ANSWER" =~ ^[Yy] ]] || { echo "Nothing was changed."; exit 0; }
fi

# (unpacked first: making the next backup can rotate this one out)
step "Unpacking"
mkdir "$WORK/files"
tar -xzf "$SOURCE" -C "$WORK/files" --no-same-owner
FILES="$WORK/files"

step "Backing up the current state first (so this can be undone)"
UNDO=$(bash "$SERVER_DIR/tools/vm/backup.sh" --label before-restore --no-upload) ||
	fail "Couldn't back up the current state, so nothing was changed."
echo "$UNDO"
UNDO=$(printf '%s\n' "$UNDO" | sed -n 's,^Backed up to .*/\(showdown-backup-[^ ]*\.tar\.gz\).*,\1,p')

step "Stopping the servers and putting the backup in place"
systemctl stop showdown showdown-login
# (not domain or the login server's config.cjs: install.sh writes those for this VM's web address)
for path in server/config server/logs data keys replays; do
	[[ -d "$FILES/$path" ]] || continue
	mkdir -p "$BASE/$path"
	cp -a "$FILES/$path/." "$BASE/$path/"
	chown -R "$RUN_USER:$RUN_USER" "$BASE/$path"
	echo "Restored $BASE/$path"
done
if [[ -d "$FILES/sqlite" ]]; then
	while IFS= read -r db; do
		[[ "$db" =~ ^(data/[A-Za-z0-9._-]+\.sqlite|server/databases/[A-Za-z0-9._-]+\.db)$ ]] || continue
		# (the old database's side files would otherwise be applied to the restored one)
		rm -f "$BASE/$db" "$BASE/$db-wal" "$BASE/$db-shm" "$BASE/$db-journal"
		mkdir -p "$(dirname "$BASE/$db")"
		install -o "$RUN_USER" -g "$RUN_USER" -m 600 "$FILES/sqlite/$db" "$BASE/$db"
		echo "Restored $BASE/$db"
	done < <(cd "$FILES/sqlite" && find . -type f -printf '%P\n' | sort)
fi

step "Starting the servers"
systemctl start showdown-login showdown
for _ in $(seq 1 24); do curl -fsS http://127.0.0.1:8000/ >/dev/null 2>&1 && break; sleep 5; done
if curl -fsS http://127.0.0.1:8000/ >/dev/null 2>&1; then
	echo "OK: the game server is up"
else
	echo "The game server isn't answering yet. To see why: sudo journalctl -u showdown -n 50"
fi
printf '\n\033[1;32mRestored.\033[0m'
[[ -n "$UNDO" ]] && printf ' To undo it:  sudo bash %s %s' "$0" "$UNDO"
echo
