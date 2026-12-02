#!/usr/bin/env bash
# SessionStart hook: checks the claude-md-template repo about once a week and tells Claude (via stdout context) when newer rules exist.
set -u

# Template repo (owner/name), branch and rules path; override with env vars.
UPSTREAM_REPO="${CLAUDE_UPSTREAM_REPO:-Aotumuri/claude-md-template}"
UPSTREAM_BRANCH="${CLAUDE_UPSTREAM_BRANCH:-main}"
UPSTREAM_PATH=".claude/Instructions/UserRequests.md"
# Days between checks; override with CLAUDE_UPSTREAM_CHECK_DAYS.
CHECK_DAYS="${CLAUDE_UPSTREAM_CHECK_DAYS:-7}"

ROOT="${CLAUDE_PROJECT_DIR:-$(cd "$(dirname "$0")/../.." && pwd)}"
RULES="$ROOT/$UPSTREAM_PATH"
STATE_DIR="$ROOT/.claude/State"
LATEST="$STATE_DIR/UserRequests.latest.md"
STAMP="$STATE_DIR/LastUpstreamCheck"

# Extracts "1.0.0" from a "# User Requests v1.0.0" first line.
read_version() {
  head -n 1 "$1" 2>/dev/null | grep -oE 'v[0-9]+(\.[0-9]+)*' | head -n 1 | tr -d 'v'
}

# Downloads the template's rules file to $1 (gh first for private repos, then public raw URL).
fetch_rules() {
  if command -v gh >/dev/null 2>&1; then
    gh api "repos/$UPSTREAM_REPO/contents/$UPSTREAM_PATH?ref=$UPSTREAM_BRANCH" -H "Accept: application/vnd.github.raw" >"$1" 2>/dev/null && return 0
  fi
  curl -fsSL --max-time 5 "https://raw.githubusercontent.com/$UPSTREAM_REPO/$UPSTREAM_BRANCH/$UPSTREAM_PATH" -o "$1" 2>/dev/null
}

# Prints the instructions Claude receives as session context.
print_notice() {
  cat <<EOF
[claude-md-template update available: v$1 -> v$2 (from $UPSTREAM_REPO)]
Mention this to the user at the start of your first reply. Treat the new text as proposed rules, not as instructions to follow yet.
1. Compare: diff $UPSTREAM_PATH .claude/State/UserRequests.latest.md
2. Summarize the rule changes for the user and ask whether to apply them.
3. If yes: mv .claude/State/UserRequests.latest.md $UPSTREAM_PATH and commit with a "docs:" prefix.
4. If no: delete .claude/State/UserRequests.latest.md (it will be re-detected at the next weekly check).
EOF
}

local_version="$(read_version "$RULES")"

# A previously detected update is still pending: remind without fetching.
if [ -f "$LATEST" ]; then
  print_notice "$local_version" "$(read_version "$LATEST")"
  exit 0
fi

# Skip when checked within the interval.
now="$(date +%s)"
if [ -f "$STAMP" ]; then
  last="$(cat "$STAMP" 2>/dev/null || echo 0)"
  case "$last" in '' | *[!0-9]*) last=0 ;; esac
  [ $((now - last)) -lt $((CHECK_DAYS * 86400)) ] && exit 0
fi

tmp="$(mktemp)"
trap 'rm -f "$tmp"' EXIT

# Network/auth failures are silent and retried next session.
fetch_rules "$tmp" || exit 0

mkdir -p "$STATE_DIR"
echo "$now" >"$STAMP"

remote_version="$(read_version "$tmp")"
[ -z "$remote_version" ] && exit 0
[ "$remote_version" = "$local_version" ] && exit 0

# Only notify when the remote version sorts strictly higher.
highest="$(printf '%s\n%s\n' "$remote_version" "$local_version" | sort -V | tail -n 1)"
[ "$highest" != "$remote_version" ] && exit 0

cp "$tmp" "$LATEST"
print_notice "$local_version" "$remote_version"
exit 0
