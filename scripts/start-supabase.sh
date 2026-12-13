#!/usr/bin/env bash
# Starts a THROW-AWAY local Supabase stack (Postgres, PostgREST, Realtime, Kong) with the official CLI, for the
# adapter contract and the E2E scenarios (ADR-013). The CLI is the official release, checked against the checksums.txt
# published with it; the stack's images come from the CLI's own pinned list. Needs Docker and `psql`. Never use it
# for real data: the tests drop the app's tables.
#
#   bash scripts/start-supabase.sh
#
# Environment (all optional):
#   SUPABASE_CLI_VERSION  CLI release                       (default 3.6.0)
#   SUPABASE_CLI_TARGET   release asset suffix              (default linux_amd64; macOS: darwin_arm64)
#   SUPABASE_DIR          working directory, created if need (default ${RUNNER_TEMP:-/tmp}/supabase-local)
# Output: SUPABASE_URL, SUPABASE_ANON_KEY (the public key) and SUPABASE_DB_URL as NAME=value lines, appended to
# $GITHUB_ENV when it is set, otherwise printed on stdout. Stop it with `$SUPABASE_DIR/bin/supabase stop` from
# $SUPABASE_DIR.
set -euo pipefail
export DO_NOT_TRACK=1 # the CLI sends usage statistics otherwise

VERSION="${SUPABASE_CLI_VERSION:-3.6.0}"
TARGET="${SUPABASE_CLI_TARGET:-linux_amd64}"
DIR="${SUPABASE_DIR:-${RUNNER_TEMP:-/tmp}/supabase-local}"
BASE="https://github.com/supabase/cli/releases/download/v${VERSION}"
ARCHIVE="supabase_${VERSION}_${TARGET}.tar.gz"

command -v psql >/dev/null || { echo "psql (PostgreSQL client) is needed by the tests" >&2; exit 1; }
mkdir -p "$DIR/bin"
cd "$DIR"
curl -fsSLo "$ARCHIVE" "$BASE/$ARCHIVE"
curl -fsSLo checksums.txt "$BASE/checksums.txt"
grep " ${ARCHIVE}\$" checksums.txt > "$ARCHIVE.sha256"
test -s "$ARCHIVE.sha256"
if command -v sha256sum >/dev/null; then sha256sum -c "$ARCHIVE.sha256"; else shasum -a 256 -c "$ARCHIVE.sha256"; fi
tar -xzf "$ARCHIVE" -C bin supabase
CLI="$DIR/bin/supabase"

[ -f supabase/config.jsonc ] || [ -f supabase/config.toml ] || "$CLI" init --force >/dev/null
# Without Studio, logs and the other extras; the auth service stays because the CLI only reports the project keys with it.
"$CLI" start -x studio,imgproxy,edge-runtime,logflare,vector,mailpit,supavisor

"$CLI" status -o env > status.env
get() { sed -n "s/^$1=\"\\(.*\\)\"\$/\\1/p" status.env | head -n 1; }
URL="$(get API_URL)"; KEY="$(get PUBLISHABLE_KEY)"; DBURL="$(get DB_URL)"
test -n "$URL" && test -n "$KEY" && test -n "$DBURL"
OUT="${GITHUB_ENV:-/dev/stdout}"
{ echo "SUPABASE_URL=$URL"; echo "SUPABASE_ANON_KEY=$KEY"; echo "SUPABASE_DB_URL=$DBURL"; } >> "$OUT"
