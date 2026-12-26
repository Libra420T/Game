#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SRC_DIR="$ROOT_DIR/game"
DEST_DIR="$ROOT_DIR/android/app/src/main/assets/game"

if [[ "${1:-}" == "--check" ]]; then
  if [[ ! -d "$DEST_DIR" ]]; then
    echo "ERROR: $DEST_DIR does not exist. Run ./scripts/sync-web-assets.sh"
    exit 1
  fi
  diff -ru "$SRC_DIR" "$DEST_DIR"
  echo "OK: Android bundled game assets match game/"
  exit 0
fi

rm -rf "$DEST_DIR"
mkdir -p "$DEST_DIR"
cp -R "$SRC_DIR"/. "$DEST_DIR"/
echo "Synced game/ -> android/app/src/main/assets/game/"
