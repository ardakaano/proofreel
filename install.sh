#!/bin/sh
# Install the proofreel skill into a site repo.
# Usage:
#   sh install.sh
#   curl -fsSL https://raw.githubusercontent.com/ardakaano/proofreel/main/install.sh | sh
#   PROOFREEL_REF=v0.2.0 sh install.sh
set -eu

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
TARGET=${PROOFREEL_TARGET:-$(pwd)}
REF=${PROOFREEL_REF:-main}
SRC=""

if [ -f "$ROOT/skill/proofreel/scripts/main.mjs" ]; then
  SRC="$ROOT"
  echo "proofreel: using the checkout at $ROOT"
elif [ -n "${PROOFREEL_SRC:-}" ] && [ -f "$PROOFREEL_SRC/skill/proofreel/scripts/main.mjs" ]; then
  SRC="$PROOFREEL_SRC"
  echo "proofreel: using PROOFREEL_SRC=$SRC"
else
  TMP=$(mktemp -d)
  trap 'rm -rf "$TMP"' EXIT
  if command -v git >/dev/null 2>&1; then
    echo "proofreel: fetching $REF from github.com/ardakaano/proofreel"
    git clone --quiet --depth 1 --branch "$REF" https://github.com/ardakaano/proofreel.git "$TMP/proofreel"
  else
    echo "proofreel: git is required to download the skill" >&2
    exit 1
  fi
  SRC="$TMP/proofreel"
fi

if ! command -v node >/dev/null 2>&1; then
  echo "proofreel: node 18 or newer is required" >&2
  exit 1
fi

echo "proofreel: installing into $TARGET"
cd "$TARGET"
node "$SRC/skill/proofreel/scripts/main.mjs" init "$@"
