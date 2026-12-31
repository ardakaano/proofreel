#!/bin/sh
# Install the proofreel skill into a site repo.
# Usage:
#   sh install.sh
#   curl -fsSL https://raw.githubusercontent.com/ardakaano/proofreel/main/install.sh | sh
set -eu

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
TARGET=${PROOFREEL_TARGET:-$(pwd)}
SRC=""

if [ -f "$ROOT/skill/proofreel/scripts/main.mjs" ]; then
  SRC="$ROOT"
elif [ -n "${PROOFREEL_SRC:-}" ] && [ -f "$PROOFREEL_SRC/skill/proofreel/scripts/main.mjs" ]; then
  SRC="$PROOFREEL_SRC"
else
  TMP=$(mktemp -d)
  trap 'rm -rf "$TMP"' EXIT
  if command -v git >/dev/null 2>&1; then
    git clone --depth 1 https://github.com/ardakaano/proofreel.git "$TMP/proofreel"
  else
    echo "proofreel: git is required to download the skill" >&2
    exit 1
  fi
  SRC="$TMP/proofreel"
fi

cd "$TARGET"
node "$SRC/skill/proofreel/scripts/main.mjs" init "$@"
