#!/usr/bin/env bash
#
# Sets up this Pokémon Showdown server on one Debian/Ubuntu VM (Google Cloud,
# Oracle Cloud...), with everything players need behind one web address:
#
#   - the game server (this repo)
#   - the client (Aeronash21/pokemon-showdown-client)
#   - accounts: Showdown's own login server (smogon/pokemon-showdown-loginserver)
#     with a SQLite database, so players register and log in on your site
#   - HTTPS (Caddy gets a free certificate automatically)
#
# Usage, on the VM:
#   sudo bash install.sh your-name.duckdns.org
#
# Safe to run again: it updates everything and keeps your accounts, ranks,
# ladders and logs. For later updates: sudo showdown-update (tools/vm/update.sh)
#
# tools/vm/update.sh runs this with SHOWDOWN_PREBUILT set to a build GitHub made
# (.github/workflows/vm-build.yml, unpacked: build-info.txt, server/dist/,
# client/...), which it uses instead of building the game server and client here.

set -euo pipefail

DOMAIN="${1:-}"
SERVER_REPO="https://github.com/Aeronash21/pokemon-showdown.git"
SERVER_RAW="https://raw.githubusercontent.com/Aeronash21/pokemon-showdown/master"
CLIENT_REPO="https://github.com/Aeronash21/pokemon-showdown-client.git"
LOGIN_REPO="https://github.com/smogon/pokemon-showdown-loginserver.git"
# the login server version this setup was tested with
LOGIN_COMMIT="fed2f4a41b7f29c93448dd78a2f658a01631485c"

BASE=/opt/showdown
RUN_USER=showdown
SERVER_DIR="$BASE/server"
CLIENT_DIR="$BASE/client"
LOGIN_DIR="$BASE/loginserver"
DATA_DIR="$BASE/data"
# replays, saved as pages by the game server and served by Caddy at /replays/
REPLAYS_DIR="$BASE/replays"
KEY_DIR="$BASE/keys"
LOGIN_DB="$DATA_DIR/login.sqlite"
LOGIN_DB_TOOL="$SERVER_DIR/tools/vm/login-db.cjs"

step() { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }
warn() { printf '\033[1;33m!!  %s\033[0m\n' "$*"; }
fail() { printf '\033[1;31mXX  %s\033[0m\n' "$*"; exit 1; }
as_user() { sudo -u "$RUN_USER" -H bash -c "$1"; }
node_ok() {
	command -v node >/dev/null || return 1
	node -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit(a > 24 || (a === 24 && b >= 12) ? 0 : 1)'
}
is_registered() { # name (only once the login server is set up)
	[[ -f "$LOGIN_DB" && -f "$LOGIN_DB_TOOL" ]] && node_ok &&
		sudo -u "$RUN_USER" -H node --no-warnings "$LOGIN_DB_TOOL" has-user "$LOGIN_DB" "$1"
}

[[ $EUID -eq 0 ]] || fail "Run it with sudo:  sudo bash install.sh ${DOMAIN:-your-name.duckdns.org}"

# A build from GitHub (see the top): used if it's for the versions that get downloaded.
PREBUILT="${SHOWDOWN_PREBUILT:-}"
PREBUILT_SERVER=""
PREBUILT_CLIENT=""
if [[ -n "$PREBUILT" ]]; then
	PREBUILT_SERVER=$(sed -n 's/^server=//p' "$PREBUILT/build-info.txt" 2>/dev/null || true)
	PREBUILT_CLIENT=$(sed -n 's/^client=//p' "$PREBUILT/build-info.txt" 2>/dev/null || true)
	if [[ -z "$PREBUILT_SERVER" || -z "$PREBUILT_CLIENT" || ! -d "$PREBUILT/server/dist" || ! -d "$PREBUILT/client" ]]; then
		echo "The build from GitHub in $PREBUILT is incomplete; building here instead."
		PREBUILT=""
	fi
fi
[[ -n "$DOMAIN" ]] || fail "Give your web address:  sudo bash install.sh your-name.duckdns.org"
[[ "$DOMAIN" =~ ^[a-z0-9.-]+$ ]] || fail "\"$DOMAIN\" doesn't look like a web address (lowercase, no https://)."
STARTED=$(date +%s)

# ---------------------------------------------------------------------------
step "Your owner account"
# Ranks go by name, so whoever registers a ranked name first gets its rank:
# the owner's name is registered before the site goes up.
if [[ -f "$SERVER_DIR/config/usergroups.csv" ]]; then
	USERGROUPS=$(cat "$SERVER_DIR/config/usergroups.csv")
else
	USERGROUPS=$(curl -fsS --max-time 10 "$SERVER_RAW/config/usergroups.csv" 2>/dev/null || true)
fi
OWNER_DEFAULT=$(printf '%s\n' "$USERGROUPS" | awk -F, '$2 == "~" && !found {gsub(/ /, "", $1); print $1; found = 1}')
OWNER=""
OWNER_PASSWORD=""
if [[ -n "$OWNER_DEFAULT" ]] && is_registered "$OWNER_DEFAULT"; then
	echo "\"$OWNER_DEFAULT\" is already registered."
elif [[ ! -t 0 ]]; then
	warn "Not running in a terminal, so I can't ask for a password. Register your owner name on the site straight away."
else
	echo "Ranks go by name: whoever registers a ranked name first gets its rank. So your owner name"
	echo "gets registered now, before the site goes up."
	read -rp "Your owner username [${OWNER_DEFAULT}]: " OWNER
	OWNER="${OWNER:-$OWNER_DEFAULT}"
	if [[ -z "$(printf '%s' "$OWNER" | tr -cd 'A-Za-z0-9')" ]]; then
		warn "No name given; skipping. Register your owner name on the site straight away."
		OWNER=""
	elif is_registered "$OWNER"; then
		echo "\"$OWNER\" is already registered."
		OWNER=""
	else
		while true; do
			read -rsp "Choose a password for $OWNER (at least 5 characters): " OWNER_PASSWORD; echo
			read -rsp "Type it again: " PASSWORD_AGAIN; echo
			if [[ "$OWNER_PASSWORD" != "$PASSWORD_AGAIN" ]]; then warn "They don't match; try again."; continue; fi
			if [[ $(printf '%s' "$OWNER_PASSWORD" | tr -d '[:space:]' | wc -c) -lt 5 ]]; then warn "Too short; try again."; continue; fi
			break
		done
		unset PASSWORD_AGAIN
		echo "Got it. The rest runs by itself and takes 20-30 minutes."
	fi
fi

# ---------------------------------------------------------------------------
step "Checking that $DOMAIN points at this VM"
MY_IP=$(curl -fsS --max-time 5 https://api.ipify.org 2>/dev/null || true)
DNS_IP=$(getent ahostsv4 "$DOMAIN" 2>/dev/null | awk 'NR==1 {print $1}' || true)
if [[ -z "$DNS_IP" ]]; then
	warn "$DOMAIN doesn't resolve yet. Set its IP on duckdns.org; HTTPS starts working once it does."
elif [[ -n "$MY_IP" && "$MY_IP" != "$DNS_IP" ]]; then
	warn "$DOMAIN points at $DNS_IP, but this VM's address is $MY_IP. Update it on duckdns.org."
else
	echo "OK: $DOMAIN -> $DNS_IP"
fi

# ---------------------------------------------------------------------------
if [[ -f "$SERVER_DIR/tools/vm/backup.sh" ]] && node_ok; then
	step "Backing up before updating"
	bash "$SERVER_DIR/tools/vm/backup.sh" --label before-update ||
		warn "The backup didn't finish (see above); updating anyway, which keeps accounts, ranks, ladders and logs."
fi

# ---------------------------------------------------------------------------
step "Installing system packages (git, build tools, Caddy)"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -y -q git curl ca-certificates gnupg openssl build-essential python3
if ! apt-get install -y -q caddy; then
	echo "Caddy isn't in this system's package list; adding Caddy's own package repository"
	apt-get install -y -q debian-keyring debian-archive-keyring apt-transport-https
	curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' |
		gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
	curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
	apt-get update -q
	apt-get install -y -q caddy
fi

# ---------------------------------------------------------------------------
step "Installing Node.js 24"
if ! node_ok; then
	curl -fsSL https://deb.nodesource.com/setup_24.x -o /tmp/nodesource_setup.sh
	bash /tmp/nodesource_setup.sh
	apt-get install -y -q nodejs
fi
node_ok || fail "Node.js 24.12 or newer is needed, but $(node -v 2>/dev/null || echo 'none') is installed."
NODE_BIN=$(command -v node)
echo "Node.js $(node -v)"

# ---------------------------------------------------------------------------
step "Creating the '$RUN_USER' user and folders"
if ! id "$RUN_USER" >/dev/null 2>&1; then
	useradd --system --create-home --home-dir "$BASE" --shell /usr/sbin/nologin "$RUN_USER"
fi
mkdir -p "$DATA_DIR" "$KEY_DIR"
echo "$DOMAIN" > "$BASE/domain" # (for update.sh)
chown "$RUN_USER:$RUN_USER" "$BASE" "$DATA_DIR" "$KEY_DIR" "$BASE/domain"
chmod 755 "$BASE" # Caddy needs to read the client's files
chmod 700 "$DATA_DIR" "$KEY_DIR"
mkdir -p "$REPLAYS_DIR"
chown "$RUN_USER:$RUN_USER" "$REPLAYS_DIR"
chmod 755 "$REPLAYS_DIR" # Caddy serves them

# ---------------------------------------------------------------------------
step "Login keys (they let the game server trust logins from your login server)"
if [[ ! -f "$KEY_DIR/login-private.pem" ]]; then
	as_user "openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out '$KEY_DIR/login-private.pem' 2>/dev/null"
	as_user "openssl pkey -in '$KEY_DIR/login-private.pem' -pubout -out '$KEY_DIR/login-public.pem'"
	chmod 600 "$KEY_DIR/login-private.pem"
	echo "Made a new key pair in $KEY_DIR"
else
	echo "Keeping the existing keys in $KEY_DIR"
fi

# ---------------------------------------------------------------------------
step "Game server: downloading and building (a few minutes)"
if [[ -d "$SERVER_DIR/.git" ]]; then
	# Keep this VM's ranks (config/usergroups.csv changes when you /promote people)
	# and custom avatars set with commands (config/avatars.json), adding any new
	# avatars from GitHub. Other files the server changed in config/ take GitHub's
	# version; the VM's own changes are kept in `git stash list` in the server folder.
	cp "$SERVER_DIR/config/usergroups.csv" "$DATA_DIR/usergroups.csv.keep" 2>/dev/null || true
	cp "$SERVER_DIR/config/avatars.json" "$DATA_DIR/avatars.json.keep" 2>/dev/null || true
	as_user "cd '$SERVER_DIR' && { git stash push --quiet -m 'VM changes before update' -- config >/dev/null 2>&1 || true; }"
	if [[ -n "$PREBUILT" ]]; then
		# exactly the version GitHub built (master may have moved on since)
		as_user "cd '$SERVER_DIR' && git fetch --quiet origin master && git merge --quiet --ff-only '$PREBUILT_SERVER' 2>/dev/null" ||
			as_user "cd '$SERVER_DIR' && git pull --quiet --ff-only origin master"
	else
		as_user "cd '$SERVER_DIR' && git pull --quiet --ff-only origin master"
	fi
	if [[ -f "$DATA_DIR/usergroups.csv.keep" ]]; then
		install -o "$RUN_USER" -g "$RUN_USER" -m 644 "$DATA_DIR/usergroups.csv.keep" "$SERVER_DIR/config/usergroups.csv"
	fi
	if [[ -f "$DATA_DIR/avatars.json.keep" ]]; then
		# Users the VM has avatars for keep the VM's settings, plus any avatars
		# GitHub added for them (a new one at the front of GitHub's list becomes
		# their default); GitHub's other users are added as they are.
		"$NODE_BIN" -e '
			const fs = require("fs");
			const [kept, current] = process.argv.slice(1);
			const read = file => { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return {}; } };
			const github = read(current);
			const vm = read(kept);
			const merged = { ...github, ...vm };
			for (const id of Object.keys(vm)) {
				const fromGithub = github[id];
				if (!fromGithub || !Array.isArray(fromGithub.allowed) || !Array.isArray(vm[id].allowed)) continue;
				const entry = merged[id] = { ...vm[id], allowed: [...vm[id].allowed] };
				const added = fromGithub.allowed.filter(avatar => avatar && !entry.allowed.includes(avatar));
				if (!added.length) continue;
				const newDefault = fromGithub.allowed[0];
				if (newDefault && added.includes(newDefault)) {
					entry.allowed = [newDefault, ...entry.allowed.filter(avatar => avatar !== null),
						...added.filter(avatar => avatar !== newDefault)];
					delete entry.default;
				} else {
					entry.allowed.push(...added);
				}
				entry.timeUpdated = Math.max(entry.timeUpdated || 0, fromGithub.timeUpdated || 0);
			}
			fs.writeFileSync(current, JSON.stringify(merged));
		' "$DATA_DIR/avatars.json.keep" "$SERVER_DIR/config/avatars.json"
		chown "$RUN_USER:$RUN_USER" "$SERVER_DIR/config/avatars.json"
	fi
else
	as_user "git clone --quiet --branch master '$SERVER_REPO' '$SERVER_DIR'"
fi
if [[ ! -f "$SERVER_DIR/config/config.js" ]]; then
	# Only the settings that differ from config/config-example.js (it fills in the rest).
	cat > "$SERVER_DIR/config/config.js" <<EOF
// Written by tools/vm/install.sh. Every setting not listed here comes from
// config/config-example.js. Restart after editing: sudo systemctl restart showdown
'use strict';
const fs = require('fs');

exports.port = 8000;
// only reachable through Caddy (HTTPS) on this VM
exports.bindaddress = '127.0.0.1';
// Caddy passes on each player's real IP address
exports.proxyip = ['127.0.0.0/8'];
// nobody gets console access just by connecting through Caddy
exports.consoleips = [];

// accounts come from the login server on this VM
exports.loginserver = 'http://127.0.0.1:8080/';
exports.loginserverkeyalgo = 'RSA-SHA1';
exports.loginserverpublickeyid = 4;
exports.loginserverpublickey = fs.readFileSync('$KEY_DIR/login-public.pem', 'utf8');
EOF
	chown "$RUN_USER:$RUN_USER" "$SERVER_DIR/config/config.js"
fi
# Replays: written every time (between the markers), so configs from before
# replays get them too, and a new web address is picked up.
sed -i '/^\/\/ >>> replays (install.sh)/,/^\/\/ <<< replays/d' "$SERVER_DIR/config/config.js"
cat >> "$SERVER_DIR/config/config.js" <<EOF
// >>> replays (install.sh)
// Replays are saved as pages on this site, https://$DOMAIN/replays/ (Caddy
// serves the folder), and play back with this site's client.
exports.replaysdir = '$REPLAYS_DIR';
exports.routes = { client: '$DOMAIN', replays: '$DOMAIN/replays' };
// <<< replays
EOF
as_user "cd '$SERVER_DIR' && npm install --no-audit --no-fund --loglevel=error"
if [[ -n "$PREBUILT" && "$(as_user "git -C '$SERVER_DIR' rev-parse HEAD")" != "$PREBUILT_SERVER" ]]; then
	warn "The build from GitHub is for a different version of the game server; building it here instead."
	PREBUILT=""
fi
if [[ -n "$PREBUILT" ]]; then
	echo "Using GitHub's build of the game server"
	chown -R "$RUN_USER:$RUN_USER" "$PREBUILT"
	rm -rf "$SERVER_DIR/dist.old"
	if [[ -d "$SERVER_DIR/dist" ]]; then mv "$SERVER_DIR/dist" "$SERVER_DIR/dist.old"; fi
	mv "$PREBUILT/server/dist" "$SERVER_DIR/dist"
	rm -rf "$SERVER_DIR/dist.old"
	# (which build this is, for update.sh)
	as_user "echo '$PREBUILT_SERVER' > '$SERVER_DIR/dist/.vm-build'"
	# (and this VM's own TypeScript files, which GitHub doesn't have)
	as_user "cd '$SERVER_DIR' && node tools/vm/build-vm-only.cjs"
else
	# Built a few files at a time and without source maps: building everything at
	# once needs ~1.5GB of memory, which on a small VM means hours of swapping.
	# (build-nd-shared-sets only writes JSON, so after it only the data is copied.)
	# (Keep tools/vm/ci-build.sh, GitHub's build, in step with this.)
	as_user "cd '$SERVER_DIR' && PS_BUILD_BATCH=10 PS_BUILD_SOURCEMAPS=0 npm run build --silent && \
		node tools/build-nd-shared-sets.cjs && node -e 'require(\"./tools/build-utils\").copyOverDataJSON()'"
fi

# ---------------------------------------------------------------------------
step "Login server: downloading and setting up"
if [[ -d "$LOGIN_DIR/.git" ]]; then
	as_user "cd '$LOGIN_DIR' && git fetch --quiet origin && git checkout --quiet '$LOGIN_COMMIT'"
else
	as_user "git clone --quiet '$LOGIN_REPO' '$LOGIN_DIR' && cd '$LOGIN_DIR' && git checkout --quiet '$LOGIN_COMMIT'"
fi
as_user "cd '$LOGIN_DIR' && npm ci --omit=dev --no-audit --no-fund --loglevel=error"
cat > "$LOGIN_DIR/config/config.cjs" <<EOF
// Written by tools/vm/install.sh in the Pokémon Showdown server repo (re-running it rewrites this).
// Every setting not listed here comes from config/config-example.cjs.
'use strict';
const fs = require('fs');

// accounts, in a SQLite file
exports.logindb = { driver: 'sqlite', path: '$LOGIN_DB', prefix: '' };
exports.replaysdb = null;
exports.ladderdb = null;
exports.friendsdb = null;

// the login cookie is for this site
exports.routes = { root: '$DOMAIN' };
// no registered-server list (that's for Showdown's own network)
exports.serverlist = '';
exports.cors = [];
exports.sysops = [];
exports.pspath = '';
exports.colorpath = null;
exports.coilpath = null;
exports.cssdir = '$DATA_DIR/customcss/';

// signs logins for the game server, which checks them with the public key
exports.privatekey = fs.readFileSync('$KEY_DIR/login-private.pem', 'utf8');
exports.challengekeyid = 4;

// only reachable through Caddy on this VM
exports.bindaddress = '127.0.0.1';
exports.port = 8080;
exports.watchconfig = false;
exports.loadprivaterelayips = false;
EOF
chown "$RUN_USER:$RUN_USER" "$LOGIN_DIR/config/config.cjs"
if [[ ! -f "$LOGIN_DB" ]]; then
	as_user "'$NODE_BIN' --no-warnings '$LOGIN_DB_TOOL' init '$LOGIN_DB' '$SERVER_DIR/tools/vm/login-schema.sql'"
	chmod 600 "$LOGIN_DB"
	echo "Made a new account database: $LOGIN_DB"
else
	echo "Keeping the existing account database: $LOGIN_DB"
fi
if [[ -n "$OWNER" && -n "$OWNER_PASSWORD" ]]; then
	if is_registered "$OWNER"; then
		echo "\"$OWNER\" is already registered."
	else
		printf '%s' "$OWNER_PASSWORD" |
			sudo -u "$RUN_USER" -H "$NODE_BIN" --no-warnings "$LOGIN_DB_TOOL" set-password "$LOGIN_DIR" "$LOGIN_DB" "$OWNER"
	fi
fi
unset OWNER_PASSWORD

# ---------------------------------------------------------------------------
if [[ -n "$PREBUILT" ]]; then
	step "Client: downloading"
else
	step "Client: downloading and building (the longest step: 10-20 minutes on a small VM)"
fi
SHOWDOWN_PREBUILT="$PREBUILT" SHOWDOWN_PREBUILT_CLIENT="$PREBUILT_CLIENT" \
	bash "$SERVER_DIR/tools/vm/build-client.sh" "$CLIENT_REPO" "$CLIENT_DIR" "$RUN_USER"

# ---------------------------------------------------------------------------
step "Services (they start on boot and restart if they crash)"
cat > /etc/systemd/system/showdown-login.service <<EOF
[Unit]
Description=Pokemon Showdown login server
After=network-online.target
Wants=network-online.target

[Service]
User=$RUN_USER
WorkingDirectory=$LOGIN_DIR
ExecStart=$NODE_BIN src/index.js config/config.cjs
KillSignal=SIGINT
Restart=always
RestartSec=5
Environment=NODE_ENV=production

[Install]
WantedBy=multi-user.target
EOF
cat > /etc/systemd/system/showdown.service <<EOF
[Unit]
Description=Pokemon Showdown game server
After=network-online.target showdown-login.service
Wants=network-online.target

[Service]
User=$RUN_USER
WorkingDirectory=$SERVER_DIR
ExecStart=$NODE_BIN pokemon-showdown start --skip-build 8000
Restart=always
RestartSec=5
Environment=NODE_ENV=production

[Install]
WantedBy=multi-user.target
EOF
# nightly backups (tools/vm/backup.sh); the settings file is only written once
cat > /etc/systemd/system/showdown-backup.service <<EOF
[Unit]
Description=Back up the Pokemon Showdown server (tools/vm/backup.sh)
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
ExecStart=/bin/bash $SERVER_DIR/tools/vm/backup.sh
Environment=HOME=/root
Environment=PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin:/snap/bin
Nice=10
IOSchedulingClass=idle
EOF
cat > /etc/systemd/system/showdown-backup.timer <<EOF
[Unit]
Description=Back up the Pokemon Showdown server every night

[Timer]
OnCalendar=*-*-* 04:00:00
RandomizedDelaySec=1h
Persistent=true

[Install]
WantedBy=timers.target
EOF
if [[ ! -f /etc/showdown-backup.conf ]]; then
	cat > /etc/showdown-backup.conf <<EOF
# Settings for the nightly backups (tools/vm/backup.sh). install.sh only writes
# this file once, so edit it freely. Backups go in $BASE/backups.

# how many backups to keep on the VM
KEEP=7
# include the game server's logs (battles, chat, modlog)? yes or no; they can get big
LOGS=yes
# a Google Cloud Storage bucket to copy each backup to, so it survives the VM,
# e.g. BUCKET=gs://your-showdown-backups (see "Backups" in tools/vm/README.md)
BUCKET=
# how many backups to keep in the bucket (0 keeps them all)
BUCKET_KEEP=14
EOF
	chmod 644 /etc/showdown-backup.conf
fi
# the update command: sudo showdown-update (the newest tools/vm/update.sh on GitHub)
cat > /usr/local/bin/showdown-update <<UPDATE_COMMAND
#!/usr/bin/env bash
# Updates this Pokémon Showdown server: sudo showdown-update [--now] [--build-here] [--wait MINUTES]
# Written by tools/vm/install.sh; runs the newest tools/vm/update.sh on GitHub (or this VM's copy).
[[ \$EUID -eq 0 ]] || exec sudo "\$0" "\$@"
if curl -fsSL --max-time 30 -o /run/showdown-update-newest.sh '$SERVER_RAW/tools/vm/update.sh'; then
	exec bash /run/showdown-update-newest.sh "\$@"
fi
echo "Couldn't download the newest update script; using this VM's copy."
exec bash '$SERVER_DIR/tools/vm/update.sh' "\$@"
UPDATE_COMMAND
chmod 755 /usr/local/bin/showdown-update
systemctl daemon-reload
systemctl enable --quiet showdown-login showdown
systemctl enable --quiet --now showdown-backup.timer
systemctl restart showdown-login showdown

# ---------------------------------------------------------------------------
step "HTTPS and routing (Caddy)"
if [[ -f /etc/caddy/Caddyfile && ! -f /etc/caddy/Caddyfile.original ]]; then
	cp /etc/caddy/Caddyfile /etc/caddy/Caddyfile.original
fi
cat > /etc/caddy/Caddyfile <<EOF
# Written by tools/vm/install.sh in the Pokémon Showdown server repo (re-running it rewrites this).
$DOMAIN {
	# the game server: battles and chat, custom avatars and CSS
	@game path /showdown/* /avatars/* /custom.css
	handle @game {
		reverse_proxy 127.0.0.1:8000
	}

	# the login server: registering, logging in and out
	@login path_regexp ^/(~~[^/]*/)?action\.php$
	handle @login {
		reverse_proxy 127.0.0.1:8080
	}

	# replays, saved as pages by the game server: /replays/ lists them
	redir /replays /replays/ 308
	handle_path /replays/* {
		root * $REPLAYS_DIR
		encode zstd gzip
		header /index.json Cache-Control no-cache
		try_files {path} {path}.html
		file_server
	}

	# the client
	handle {
		root * $CLIENT_DIR/play.pokemonshowdown.com
		encode zstd gzip
		# Browsers check for a newer copy of each file every time (just a quick "not modified"
		# when it hasn't changed), so players get an update's new data and code straight away
		# instead of their cached copy for up to days.
		header Cache-Control "no-cache"
		# sprites, sounds and anything else this client doesn't have: load them from Showdown
		# (Caddy's file check counts the home page "/" as missing, so it's left out)
		@missing {
			not path /
			not file
		}
		redir @missing https://play.pokemonshowdown.com{uri} 302
		file_server
	}
}
EOF
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null 2>&1 ||
	fail "Caddy didn't accept /etc/caddy/Caddyfile. See: caddy validate --config /etc/caddy/Caddyfile"
systemctl enable --quiet caddy
systemctl restart caddy

# ---------------------------------------------------------------------------
step "Checking everything is running"
check() { # description, command, service to look at
	if bash -c "$2" >/dev/null 2>&1; then
		echo "OK: $1"
	else
		warn "$1 isn't answering yet. To see why: sudo journalctl -u $3 -n 50"
	fi
}
for _ in $(seq 1 24); do curl -fsS http://127.0.0.1:8000/ >/dev/null 2>&1 && break; sleep 5; done
check "game server" "curl -fsS http://127.0.0.1:8000/" showdown
check "login server" "curl -fsS -d act=upkeep http://127.0.0.1:8080/action.php | grep -q loggedin" showdown-login
for _ in $(seq 1 12); do curl -fsS --max-time 10 "https://$DOMAIN/" -o /dev/null 2>/dev/null && break; sleep 5; done
check "HTTPS (https://$DOMAIN)" "curl -fsS --max-time 10 https://$DOMAIN/ -o /dev/null" caddy

RANKED=$(printf '%s\n' "$USERGROUPS" | awk -F, -v owner="$(printf '%s' "${OWNER:-$OWNER_DEFAULT}" | tr '[:upper:]' '[:lower:]' | tr -cd 'a-z0-9')" \
	'$2 != "" {gsub(/ /, "", $1); if ($1 != owner) print "  " $1 " (" $2 ")"}')
if [[ -n "$RANKED" ]]; then
	echo
	echo "Other ranked names on your server. They should register soon, before anyone else does:"
	echo "$RANKED"
fi

echo
echo "Backups: every night in $BASE/backups (settings: /etc/showdown-backup.conf)."
if ! grep -qE '^BUCKET=.+' /etc/showdown-backup.conf; then
	echo "They're only on this VM until you set a bucket for them; see \"Backups\" in $SERVER_DIR/tools/vm/README.md."
fi

MINUTES=$(( ($(date +%s) - STARTED) / 60 ))
printf '\n\033[1;32mDone in %s minutes.\033[0m Your site: https://%s\n' "$MINUTES" "$DOMAIN"
echo "Updates later:  sudo showdown-update"
