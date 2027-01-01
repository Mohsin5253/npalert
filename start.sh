#!/bin/bash
# Starts NPAlert. The first run needs internet to install free Python packages.
# Every run after that works offline.
set -e
cd "$(dirname "$0")"

if [ -f .env ]; then set -a; . ./.env; set +a; fi

PY=""
for c in python3.13 python3.12 python3.11 python3.10 python3 python; do
  if command -v "$c" >/dev/null 2>&1 && "$c" -c 'import sys; sys.exit(sys.version_info < (3, 9))' 2>/dev/null; then PY="$c"; break; fi
done
if [ -z "$PY" ]; then
  echo "NPAlert needs Python 3.9 or newer. Get it free from https://www.python.org/downloads/ and run this again."
  exit 1
fi

# The virtual environment lives outside the project, so the folder stays small and can be moved or synced.
VENV="${NPALERT_VENV:-$HOME/.npalert-venv}"
if [ ! -x "$VENV/bin/python" ]; then
  echo "First run: creating a Python environment..."
  "$PY" -m venv "$VENV"
fi
if ! cmp -s backend/requirements.txt "$VENV/installed.txt"; then
  echo "Installing packages. This takes a minute or two, once."
  "$VENV/bin/python" -m pip install --quiet --disable-pip-version-check -r backend/requirements.txt
  cp backend/requirements.txt "$VENV/installed.txt"
fi

PORT="${NPALERT_PORT:-8000}"
PORT=$("$VENV/bin/python" - "$PORT" <<'PYEOF'
import socket, sys
port = int(sys.argv[1])
while True:
    with socket.socket() as s:
        if s.connect_ex(("127.0.0.1", port)) != 0:
            print(port)
            break
    port += 1
PYEOF
)
URL="http://localhost:$PORT"
echo
echo "NPAlert is starting at $URL"
echo "Keep this window open. Press Ctrl+C to stop."
echo
if [ -z "$NPALERT_NO_BROWSER" ]; then
  (sleep 2; command -v open >/dev/null && open "$URL" || { command -v xdg-open >/dev/null && xdg-open "$URL" >/dev/null 2>&1; }) &
fi
cd backend
export NPALERT_LOG_LEVEL="${NPALERT_LOG_LEVEL:-WARNING}"
exec "$VENV/bin/python" -m uvicorn npalert.api:app --host 127.0.0.1 --port "$PORT" --log-level warning
