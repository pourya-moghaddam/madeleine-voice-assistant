#!/usr/bin/env bash
set -euo pipefail

DESKTOP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SYSTEMD_USER_DIR="${HOME}/.config/systemd/user"

systemctl --user stop madeleine-assistant.service 2>/dev/null || true
systemctl --user reset-failed madeleine-assistant.service 2>/dev/null || true

echo "[1/4] Setting up Python virtual environment for wake-word listener..."
python3 -m venv "${DESKTOP_DIR}/.venv"
"${DESKTOP_DIR}/.venv/bin/pip" install -q --upgrade pip
"${DESKTOP_DIR}/.venv/bin/pip" install -q -r "${DESKTOP_DIR}/../client/requirements.txt"

echo "[2/4] Installing Electron & building React renderer..."
cd "${DESKTOP_DIR}"
npm install --include=dev --foreground-scripts

ELECTRON_BIN=""
if command -v electron >/dev/null 2>&1; then
  ELECTRON_BIN="$(command -v electron)"
  echo "Using system Electron: ${ELECTRON_BIN}"
else
  if [ ! -f "${DESKTOP_DIR}/node_modules/electron/path.txt" ]; then
    echo "Downloading Electron binary..."
    node "${DESKTOP_DIR}/node_modules/electron/install.js"
  fi
  ELECTRON_BIN="${DESKTOP_DIR}/node_modules/.bin/electron"
fi

npm run build:renderer

echo "[3/4] Installing systemd user service..."
mkdir -p "${SYSTEMD_USER_DIR}"
sed -e "s|__DESKTOP_DIR__|${DESKTOP_DIR}|g" \
    -e "s|__ELECTRON_BIN__|${ELECTRON_BIN}|g" \
    "${DESKTOP_DIR}/madeleine-assistant.service" \
  > "${SYSTEMD_USER_DIR}/madeleine-assistant.service"

echo "[4/4] Importing graphical environment and enabling service..."
systemctl --user import-environment DISPLAY WAYLAND_DISPLAY XDG_RUNTIME_DIR DBUS_SESSION_BUS_ADDRESS || true
systemctl --user daemon-reload
systemctl --user enable --now madeleine-assistant.service

echo ""
echo "Done! Madeleine is now running in the background (system tray)."
echo "Say 'yo madeleine' (or press Ctrl+Shift+Space) to summon the window."
echo "Check status with: systemctl --user status madeleine-assistant.service"
