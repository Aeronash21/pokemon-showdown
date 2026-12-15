#!/usr/bin/env bash
#
# Builds the game server and the client the way tools/vm/install.sh and
# build-client.sh do on the VM (keep them in step), and packs what the builds
# make into one file the VM downloads instead of building them itself:
#
#   OUT_DIR/build-SERVER-CLIENT.tar.gz   (the first 12 characters of each commit)
#     build-info.txt   server=COMMIT, client=COMMIT
#     server/dist/     the built game server
#     client/...       every file the client build makes (data/, js/, index.html...)
#   OUT_DIR/latest.txt   that file's name
#
# Run by .github/workflows/vm-build.yml (the same workflow is in both repos):
#   bash ci-build.sh SERVER_DIR CLIENT_DIR OUT_DIR

set -euo pipefail

SERVER_DIR="$(cd "$1" && pwd)"
CLIENT_DIR="$(cd "$2" && pwd)"
mkdir -p "$3"
OUT_DIR="$(cd "$3" && pwd)"

SERVER_SHA="$(git -C "$SERVER_DIR" rev-parse HEAD)"
CLIENT_SHA="$(git -C "$CLIENT_DIR" rev-parse HEAD)"
NAME="build-${SERVER_SHA:0:12}-${CLIENT_SHA:0:12}.tar.gz"
echo "Game server $SERVER_SHA, client $CLIENT_SHA"

echo "::group::Game server"
cd "$SERVER_DIR"
# (npm install, as on the VM: npm ci would stop if package-lock.json is behind package.json)
npm install --no-audit --no-fund --loglevel=error
PS_BUILD_SOURCEMAPS=0 npm run build --silent
node tools/build-nd-shared-sets.cjs
node -e 'require("./tools/build-utils").copyOverDataJSON()'
echo "::endgroup::"

echo "::group::Client"
cd "$CLIENT_DIR"
mkdir -p caches play.pokemonshowdown.com/data play.pokemonshowdown.com/js \
	play.pokemonshowdown.com/js/server play.pokemonshowdown.com/caches replay.pokemonshowdown.com/js \
	replay.pokemonshowdown.com/caches teams.pokemonshowdown.com/js teams.pokemonshowdown.com/caches
[[ -f config/config.js ]] || cp config/config-example.js config/config.js
npm ci --no-audit --no-fund --loglevel=error
rm -rf caches/pokemon-showdown
ln -s "$SERVER_DIR" caches/pokemon-showdown
PS_SERVER_PREBUILT=1 node build indexes
node build
node "$SERVER_DIR/tools/vm/make-client-index.cjs" "$CLIENT_DIR/play.pokemonshowdown.com"
echo "::endgroup::"

echo "::group::Packing $NAME"
STAGE="$(mktemp -d)"
printf 'server=%s\nclient=%s\nbuilt=%s\n' "$SERVER_SHA" "$CLIENT_SHA" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$STAGE/build-info.txt"
mkdir -p "$STAGE/server" "$STAGE/client"
cp -a "$SERVER_DIR/dist" "$STAGE/server/dist"
# The client build's files are the ones git doesn't track (other than its
# dependencies and the link to the game server).
(cd "$CLIENT_DIR" && git ls-files -z --others -- . ':!:node_modules' ':!:caches/pokemon-showdown') |
	tar -C "$CLIENT_DIR" --null -T - -cf - | tar -C "$STAGE/client" -xf -
for needed in play.pokemonshowdown.com/index.html play.pokemonshowdown.com/data/teambuilder-tables.js \
	play.pokemonshowdown.com/js/battle.js config/config.js; do
	[[ -f "$STAGE/client/$needed" ]] || { echo "The client build didn't make $needed"; exit 1; }
done
[[ -f "$STAGE/server/dist/server/index.js" ]] || { echo "The game server build didn't make dist/server/index.js"; exit 1; }
tar -C "$STAGE" -czf "$OUT_DIR/$NAME" .
echo "$NAME" > "$OUT_DIR/latest.txt"
rm -rf "$STAGE"
ls -l "$OUT_DIR"
echo "::endgroup::"
