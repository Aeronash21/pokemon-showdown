#!/usr/bin/env bash
#
# Updates the self-hosted VM to the newest game server and client on GitHub.
# Accounts, ranks, ladders and logs are kept. On the VM:
#
#   sudo showdown-update
#
# (or sudo bash /opt/showdown/server/tools/vm/update.sh, before install.sh has
# added the showdown-update command)
#
# - It runs as its own service (showdown-update), so it carries on if the SSH
#   window closes; the window just shows how it's going. Running the command
#   again while it's going shows it again.
# - It downloads the game server and client GitHub has built for the VM
#   (.github/workflows/vm-build.yml) instead of building them here, which takes
#   ~20 minutes on a small VM with the server down. If GitHub is still building
#   them, it waits; if GitHub has no build for them, it builds them here.
# - Before restarting the server it locks it down (players are told it's
#   restarting soon and no new battles can start) and waits for the battles in
#   progress to finish.
#
# Options:
#   --now         don't wait for battles to finish (they end when the server restarts)
#   --wait N      wait up to N minutes for battles to finish (default 15)
#   --build-here  build here instead of using GitHub's build

set -euo pipefail

UNIT=showdown-update
BASE=/opt/showdown
SERVER_DIR="$BASE/server"
GITHUB_OWNER=Aeronash21
REPOS=(pokemon-showdown pokemon-showdown-client)
INSTALL_URL="https://raw.githubusercontent.com/$GITHUB_OWNER/pokemon-showdown/master/tools/vm/install.sh"
RESULT_FILE=/run/showdown-update.result

usage() {
	sed -n '/^# Options:/,/^$/p' "$0" | sed 's/^# \{0,1\}//'
}

NOW=0
BUILD_HERE=0
WAIT_MINUTES=15
args=("$@")
while [[ $# -gt 0 ]]; do
	case "$1" in
	--now) NOW=1 ;;
	--build-here) BUILD_HERE=1 ;;
	--wait)
		[[ "${2:-}" =~ ^[0-9]+$ ]] || { echo "--wait needs a number of minutes"; exit 1; }
		WAIT_MINUTES="$2"
		shift
		;;
	-h|--help) usage; exit 0 ;;
	*) echo "Unknown option: $1"; usage; exit 1 ;;
	esac
	shift
done

[[ $EUID -eq 0 ]] || { echo "Run it with sudo:  sudo showdown-update"; exit 1; }

# ---------------------------------------------------------------------------
# In the SSH window: start the update as its own service and show its log.
if [[ "${SHOWDOWN_UPDATE_SERVICE:-}" != 1 ]]; then
	# (Only lists it, as asking about it once it's gone makes systemd log "Failed to
	# open /run/systemd/transient/showdown-update.service".)
	update_running() {
		[[ -n "$(systemctl list-units --no-legend --plain --state=active,activating,deactivating "$UNIT.service" 2>/dev/null)" ]]
	}
	if update_running; then
		echo "An update is already running; here's how it's going."
		SINCE="$(systemctl show -p ActiveEnterTimestamp --value "$UNIT" 2>/dev/null || true)"
		[[ -n "$SINCE" ]] || SINCE="-1h"
	else
		cp "$0" /run/showdown-update.sh
		rm -f "$RESULT_FILE"
		SINCE="$(date '+%Y-%m-%d %H:%M:%S')"
		systemd-run --quiet --unit="$UNIT" --collect --setenv=SHOWDOWN_UPDATE_SERVICE=1 --setenv=HOME=/root \
			bash /run/showdown-update.sh "${args[@]}"
	fi
	echo "(Closing this window or pressing Ctrl+C doesn't stop the update. To see it again: sudo showdown-update)"
	echo
	journalctl --all --output=cat --follow --unit="$UNIT" --since="$SINCE" &
	LOG_PID=$!
	trap 'kill "$LOG_PID" 2>/dev/null || true' EXIT
	sleep 2
	while update_running; do sleep 2; done
	sleep 2
	if [[ "$(cat "$RESULT_FILE" 2>/dev/null)" == ok ]]; then exit 0; fi
	echo
	echo "The update didn't finish (see above). Its whole log: sudo journalctl -u $UNIT --since today"
	exit 1
fi

# ---------------------------------------------------------------------------
# The update itself (the showdown-update service).

step() { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }
warn() { printf '\033[1;33m!!  %s\033[0m\n' "$*"; }
STARTED=$(date +%s)
echo failed > "$RESULT_FILE"

DOMAIN=$(cat "$BASE/domain" 2>/dev/null || true)
[[ -n "$DOMAIN" ]] || { echo "Couldn't find $BASE/domain. Run install.sh again with your web address instead."; exit 1; }

# The running game server's console (a socket in its logs folder): runs a line
# of JavaScript in the server and prints the result.
server_console() {
	node -e '
		const [socketPath, code] = process.argv.slice(1);
		const socket = require("net").connect(socketPath);
		let output = "";
		let sent = false;
		setTimeout(() => process.exit(1), 15000);
		socket.on("error", () => process.exit(1));
		socket.on("data", data => {
			output += data;
			if (!output.endsWith("> ")) return;
			if (!sent) {
				sent = true;
				output = "";
				socket.write(code + "\n");
				return;
			}
			console.log(output.slice(0, -2).trim());
			process.exit(0);
		});
	' "$SERVER_DIR/logs/repl/app" "$1" 2>/dev/null
}
LOCKED_DOWN=0
SERVER_STOPPED=0
SERVER_SHA=""
PREBUILT=""
finish() {
	local status=$?
	if [[ $status -ne 0 ]]; then
		if [[ $SERVER_STOPPED == 1 ]]; then
			warn "Starting the game server again."
			systemctl start showdown || true
		elif [[ -n "$PREBUILT" && -n "$SERVER_SHA" && "$(cat "$SERVER_DIR/dist/.vm-build" 2>/dev/null)" == "$SERVER_SHA" ]]; then
			# (the new game server was already in place)
			warn "Restarting the game server, which already has the new version."
			systemctl restart showdown || true
		elif [[ $LOCKED_DOWN == 1 ]]; then
			warn "Ending the lockdown, so battles can start again."
			server_console 'Rooms.global.lockdown = false, Config.autolockdown = true, [...Rooms.rooms.values()].forEach(room => room.addRaw(`<div class="broadcast-green"><b>The server restart was canceled.</b></div>`).update()), "ok"' >/dev/null || true
		fi
		printf '\n\033[1;31mXX  The update failed.\033[0m\n'
	fi
	rm -rf "$BASE/prebuilt"
}
trap finish EXIT

# ---------------------------------------------------------------------------
step "Getting the newest installer"
if ! curl -fsSL --max-time 30 -o /run/showdown-install.sh "$INSTALL_URL"; then
	echo "Couldn't download the newest installer; using this VM's copy."
	cp "$SERVER_DIR/tools/vm/install.sh" /run/showdown-install.sh
fi

# ---------------------------------------------------------------------------
if [[ $BUILD_HERE == 0 ]]; then
	step "Getting GitHub's build"
	SERVER_SHA=$(git ls-remote "https://github.com/$GITHUB_OWNER/pokemon-showdown.git" refs/heads/master | cut -f1 || true)
	CLIENT_SHA=$(git ls-remote "https://github.com/$GITHUB_OWNER/pokemon-showdown-client.git" refs/heads/master | cut -f1 || true)
	NAME="build-${SERVER_SHA:0:12}-${CLIENT_SHA:0:12}.tar.gz"
	echo "Newest versions: game server ${SERVER_SHA:0:12}, client ${CLIENT_SHA:0:12}"

	release_url() { echo "https://github.com/$GITHUB_OWNER/$1/releases/download/vm-build/$2"; }
	# (the first byte of a file is enough to know it's there)
	exists() { curl -fsL --max-time 20 -r 0-0 -o /dev/null "$1"; }
	# Which repo's vm-build release has it (a push to either repo builds both)?
	find_build() {
		for repo in "${REPOS[@]}"; do
			if exists "$(release_url "$repo" "$NAME")"; then
				release_url "$repo" "$NAME"
				return 0
			fi
		done
		return 1
	}
	# Is GitHub building for the VM right now (in either repo)?
	building() {
		for repo in "${REPOS[@]}"; do
			curl -fsS --max-time 20 "https://api.github.com/repos/$GITHUB_OWNER/$repo/actions/workflows/vm-build.yml/runs?per_page=3" 2>/dev/null |
				node -e '
					let text = ""; process.stdin.on("data", d => text += d).on("end", () => {
						const runs = JSON.parse(text).workflow_runs || [];
						process.exit(runs.some(run => run.status !== "completed") ? 0 : 1);
					});' && return 0
		done
		return 1
	}

	URL=""
	if [[ -n "$SERVER_SHA" && -n "$CLIENT_SHA" ]]; then
		URL=$(find_build || true)
		if [[ -z "$URL" ]] && building; then
			echo "GitHub is still building them (usually 5-10 minutes); waiting for it."
			DEADLINE=$(( $(date +%s) + 30 * 60 ))
			CHECKS=0
			while [[ -z "$URL" && $(date +%s) -lt $DEADLINE ]]; do
				sleep 20
				URL=$(find_build || true)
				CHECKS=$((CHECKS + 1))
				# (GitHub's API only allows a few checks an hour without logging in)
				if [[ -z "$URL" && $((CHECKS % 6)) == 0 ]]; then
					if ! building; then
						URL=$(find_build || true)
						break
					fi
					echo "Still building..."
				fi
			done
		fi
	else
		warn "Couldn't reach GitHub to see the newest versions."
	fi

	if [[ -n "$URL" ]]; then
		echo "Downloading $URL"
		rm -rf "$BASE/prebuilt"
		mkdir -p "$BASE/prebuilt/unpacked"
		curl -fL --retry 3 --max-time 600 -o "$BASE/prebuilt/$NAME" "$URL"
		tar --no-same-owner -xzf "$BASE/prebuilt/$NAME" -C "$BASE/prebuilt/unpacked"
		rm -f "$BASE/prebuilt/$NAME"
		if grep -qx "server=$SERVER_SHA" "$BASE/prebuilt/unpacked/build-info.txt" &&
			grep -qx "client=$CLIENT_SHA" "$BASE/prebuilt/unpacked/build-info.txt"; then
			PREBUILT="$BASE/prebuilt/unpacked"
			echo "Got it."
		else
			warn "That build is for different versions than its name says."
		fi
	fi
	if [[ -z "$PREBUILT" ]]; then
		if ! exists "$(release_url pokemon-showdown latest.txt)" &&
			! exists "$(release_url pokemon-showdown-client latest.txt)"; then
			warn "GitHub hasn't built anything for the VM yet: turn on GitHub Actions in both repos (see \"Updating\" in $SERVER_DIR/tools/vm/README.md)."
		else
			warn "GitHub doesn't have a build of these versions (its build may have failed: see the Actions tab of either repo)."
		fi
		echo "Building them here instead: about 20 minutes, with the game server down."
		BUILD_HERE=1
	fi
fi

# ---------------------------------------------------------------------------
if systemctl is-active --quiet showdown; then
	if [[ $NOW == 1 ]]; then
		echo
		echo "Not waiting for battles (--now): any still going end when the server restarts."
	else
		step "Letting battles finish (up to $WAIT_MINUTES minutes; sudo showdown-update --now doesn't wait)"
		# Locked down: players are told the server is restarting soon, and no new
		# battles can start. (Not the automatic restart when the last battle ends:
		# this update restarts it.)
		BATTLES=$(server_console 'Config.autolockdown = false, Rooms.global.lockdown === true || Rooms.global.startLockdown(), Rooms.global.battleCount' || true)
		if [[ ! "$BATTLES" =~ ^[0-9]+$ ]]; then
			warn "Couldn't reach the game server's console, so battles still going will end when it restarts."
		else
			LOCKED_DOWN=1
			echo "Locked down: players have been told the server is restarting soon, and no new battles can start."
			DEADLINE=$(( $(date +%s) + WAIT_MINUTES * 60 ))
			LAST=""
			while [[ "$BATTLES" =~ ^[0-9]+$ && $BATTLES -gt 0 && $(date +%s) -lt $DEADLINE ]]; do
				[[ "$BATTLES" != "$LAST" ]] && echo "$BATTLES battle(s) still going..."
				LAST="$BATTLES"
				sleep 10
				BATTLES=$(server_console 'Rooms.global.battleCount' || true)
			done
			if [[ "$BATTLES" == 0 ]]; then
				echo "No battles left."
			else
				warn "Battles still going after $WAIT_MINUTES minutes end now."
			fi
		fi
	fi
fi

if [[ $BUILD_HERE == 1 ]] && systemctl is-active --quiet showdown; then
	echo "Stopping the game server while this VM builds (it doesn't have the memory for both)."
	systemctl stop showdown
	SERVER_STOPPED=1
fi

# ---------------------------------------------------------------------------
SHOWDOWN_PREBUILT="$PREBUILT" bash /run/showdown-install.sh "$DOMAIN" </dev/null
SERVER_STOPPED=0
LOCKED_DOWN=0
echo ok > "$RESULT_FILE"
printf '\nThe whole update took %s minutes.\n' "$(( ($(date +%s) - STARTED) / 60 ))"
