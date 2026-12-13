#!/usr/bin/env bash
# Prints the version of the latest stable GitHub release of a repository, without its tag prefix, so that the scripts
# that download tools never carry a version of their own.
#
#   bash scripts/latest-release.sh <owner/repo> [tag-prefix]
#     bash scripts/latest-release.sh pocketbase/pocketbase v                          -> 0.40.6
#     bash scripts/latest-release.sh tursodatabase/libsql libsql-server-v             -> 0.24.32
#
# Without a prefix the repository's "latest" release is used; with one, the newest non-prerelease, non-draft release
# whose tag starts with it (a repository that publishes several products). GITHUB_TOKEN, when set, raises the API rate
# limit (it is set in CI). Fails, printing nothing on stdout, when nothing is found.
set -euo pipefail
repo="${1:?usage: latest-release.sh <owner/repo> [tag-prefix]}"
prefix="${2:-}"
get() { if [ -n "${GITHUB_TOKEN:-}" ]; then curl -fsSL -H "Authorization: Bearer ${GITHUB_TOKEN}" "$1"; else curl -fsSL "$1"; fi; }
api="https://api.github.com/repos/${repo}/releases"
if [ -z "$prefix" ]; then
  tag="$(get "$api/latest" | jq -r '.tag_name')"
else
  tag="$(get "$api?per_page=100" |
    jq -r --arg p "$prefix" '[.[] | select((.prerelease or .draft) | not) | select(.tag_name | startswith($p))][0].tag_name // empty')"
fi
[ -n "$tag" ] && [ "$tag" != "null" ] || { echo "no release found for $repo" >&2; exit 1; }
echo "${tag#"$prefix"}"
