#!/bin/bash
# Runs Claude Code through Fireworks Nexus for this repo only.
# Clean environment + own config dir, so no other Claude login or session is used or changed.
# Usage: scripts/nexus-claude.sh            (interactive)
#        scripts/nexus-claude.sh -p "task"  (headless; add --permission-mode / --allowedTools)
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
val() { awk -v k="$1" 'index($0, k "=") == 1 { print substr($0, length(k) + 2) }' "$root/.env"; }
base="$(val FIREWORKS_BASE_URL)"; model="$(val NEXUS_MODEL)"
[ -n "$base" ] && [ -n "$model" ] || { echo "Set FIREWORKS_BASE_URL and NEXUS_MODEL in .env" >&2; exit 1; }
# The key is read from .env on demand and never written to settings or argv.
settings="$(BASE="${base%/v1}" MODEL="$model" ENVFILE="$root/.env" node -e '
const { BASE, MODEL, ENVFILE } = process.env;
const q = "\x27" + ENVFILE.replace(/\x27/g, "\x27\\\x27\x27") + "\x27";
console.log(JSON.stringify({
  apiKeyHelper: `sed -n "s/^FIREWORKS_API_KEY=//p" ${q}`,
  env: { ANTHROPIC_BASE_URL: BASE, ENABLE_TOOL_SEARCH: "true" },
  model: MODEL,
}));')"
cd "$root"
exec env -i HOME="$HOME" USER="${USER:-}" PATH="$PATH" TERM="${TERM:-xterm-256color}" LANG="${LANG:-en_US.UTF-8}" \
  CLAUDE_CONFIG_DIR="$root/.claude-nexus" claude --settings "$settings" "$@"
