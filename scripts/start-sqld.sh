#!/usr/bin/env bash
# Starts a THROW-AWAY `sqld` (libSQL server) with authentication, for the adapter contract and the E2E scenarios
# (ADR-013). The binary is the official release, checked against the .sha256 file published with it; the key pair and
# the tokens are generated here and only exist for this instance. Never use it for real data.
#
#   bash scripts/start-sqld.sh
#
# Environment (all optional):
#   SQLD_VERSION  release to use                     (default: the latest stable release, via the GitHub API)
#   SQLD_TARGET   release asset suffix               (default: derived from this machine, e.g. x86_64-unknown-linux-gnu)
#   SQLD_DIR      working directory, created if need (default ${RUNNER_TEMP:-/tmp}/sqld)
#   SQLD_PORT     port on 127.0.0.1                  (default 8080)
# Output: LIBSQL_URL, LIBSQL_TOKEN and LIBSQL_TOKEN_RO as NAME=value lines, appended to $GITHUB_ENV when it is set
# (tokens are masked in the CI log), otherwise printed on stdout. The server keeps running in the background; its pid
# is written to $SQLD_DIR/sqld.pid.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VERSION="${SQLD_VERSION:-$(bash "$ROOT/scripts/latest-release.sh" tursodatabase/libsql libsql-server-v)}"
case "$(uname -s)-$(uname -m)" in
  Linux-x86_64) DEFAULT_TARGET=x86_64-unknown-linux-gnu ;;
  Linux-aarch64 | Linux-arm64) DEFAULT_TARGET=aarch64-unknown-linux-gnu ;;
  Darwin-arm64) DEFAULT_TARGET=aarch64-apple-darwin ;;
  Darwin-x86_64) DEFAULT_TARGET=x86_64-apple-darwin ;;
  *) DEFAULT_TARGET="" ;;
esac
TARGET="${SQLD_TARGET:-$DEFAULT_TARGET}"
test -n "$TARGET" || { echo "unknown platform: set SQLD_TARGET" >&2; exit 1; }
DIR="${SQLD_DIR:-${RUNNER_TEMP:-/tmp}/sqld}"
PORT="${SQLD_PORT:-8080}"
BASE="https://github.com/tursodatabase/libsql/releases/download/libsql-server-v${VERSION}"
ARCHIVE="libsql-server-${TARGET}.tar.xz"

mkdir -p "$DIR/bin"
cd "$DIR"
curl -fsSLo "$ARCHIVE" "$BASE/$ARCHIVE"
curl -fsSLo "$ARCHIVE.sha256" "$BASE/$ARCHIVE.sha256"
if command -v sha256sum >/dev/null; then sha256sum -c "$ARCHIVE.sha256"; else shasum -a 256 -c "$ARCHIVE.sha256"; fi
tar -xJf "$ARCHIVE" -C bin
SQLD="$(find bin -name sqld -type f | head -n 1)"
test -n "$SQLD"

node "$ROOT/scripts/libsql-keys.mjs" "$DIR/keys" > env.txt
OUT="${GITHUB_ENV:-/dev/stdout}"
if [ -n "${GITHUB_ENV:-}" ]; then
  while IFS= read -r line; do echo "::add-mask::${line#*=}"; done < env.txt
fi
{ cat env.txt; echo "LIBSQL_URL=http://127.0.0.1:${PORT}"; } >> "$OUT"

nohup "$SQLD" --no-welcome --db-path "$DIR/data" --http-listen-addr "127.0.0.1:${PORT}" \
  --auth-jwt-key-file "$DIR/keys/jwt.pub" > "$DIR/serve.log" 2>&1 &
echo $! > "$DIR/sqld.pid"
for _ in $(seq 1 30); do
  curl -fs "http://127.0.0.1:${PORT}/health" >/dev/null && exit 0
  sleep 1
done
echo "sqld did not answer on port ${PORT}:" >&2
cat "$DIR/serve.log" >&2
exit 1
