#!/usr/bin/env bash
# One-click launcher for macOS / Linux.
# macOS: you can rename a copy to "Start Camera Viewer.command" to double-click it.
set -e

# Run from the folder this script lives in.
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo
  echo "  Node.js is not installed."
  echo "  Install it from https://nodejs.org (LTS), then run this again."
  echo
  exit 1
fi

if [ ! -d node_modules ]; then
  echo
  echo "  First-time setup: installing dependencies..."
  echo
  npm install
fi

if ! command -v ffmpeg >/dev/null 2>&1; then
  echo
  echo "  NOTE: ffmpeg was not found on your PATH. Live video will not play"
  echo "  until it is installed:"
  echo "    macOS:  brew install ffmpeg"
  echo "    Linux:  sudo apt install ffmpeg"
  echo
fi

echo
echo "  Starting Security Camera Viewer..."
echo "  A browser tab will open. Press Ctrl+C to stop."
echo
OPEN_BROWSER=1 node server/index.js
