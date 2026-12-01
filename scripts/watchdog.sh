#!/data/data/com.termux/files/usr/bin/bash
cd "$HOME/projects/vortex-mart" || exit 1
if command -v termux-wake-lock >/dev/null 2>&1; then
  termux-wake-lock >/dev/null 2>&1 || true
fi

while true; do
  if ! pgrep -f "[n]ode server.js" >/dev/null 2>&1; then
    echo "[$(date)] Starting Vortex Mart server..." >> .logs/watchdog.log
    nohup node server.js >> .logs/server.log 2>&1 &
  fi
  sleep 4
done
