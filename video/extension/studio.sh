#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
# Only start recording after our own server has bound its loopback port.
work=$(mktemp -d)
initdb -D "$work/db" -A trust -U studio >/dev/null
pg_ctl -D "$work/db" -l "$work/log" -o "-k $work -h 127.0.0.1 -p 55486" start
cleanup() {
  if [[ -n "${server:-}" ]]; then
    kill "$server" 2>/dev/null || true
    wait "$server" || true
  fi
  pg_ctl -D "$work/db" stop
  echo "Stopped temporary cluster in $work"
}
trap cleanup EXIT
export DATABASE_URL=postgres://studio@127.0.0.1:55486/postgres
export MEDIA_ROOT="$work/media" SERVER_BIND_ADDRESS=127.0.0.1 PORT=4178
export PUBLIC_BASE_URL=http://127.0.0.1:4178
psql -v ON_ERROR_STOP=1 "$DATABASE_URL" -c 'create extension ulid'
bun --no-env-file apps/portal/server/index.ts >"$work/portal.log" 2>&1 &
server=$!
for i in {1..60}; do
  if ! kill -0 "$server" 2>/dev/null; then cat "$work/portal.log"; exit 1; fi
  if grep -q 'Ossie Bun server listening' "$work/portal.log"; then break; fi
  sleep 0.5
done
grep -q 'Ossie Bun server listening' "$work/portal.log"
curl -fsS "$PUBLIC_BASE_URL/api/ready" >/dev/null
cd video/extension
mkdir -p takes
export XDG_RUNTIME_DIR="$work/run" WLR_BACKENDS=headless WLR_LIBINPUT_NO_DEVICES=1 WLR_RENDERER=pixman
mkdir -m 700 "$XDG_RUNTIME_DIR"
unset DISPLAY SWAYSOCK WAYLAND_DISPLAY
printf 'output * mode 2720x1600 scale 2\ndefault_border none\nseat * hide_cursor 1000\nxwayland disable\n' >"$work/sway.conf"
sway -c "$work/sway.conf" >"$work/sway.log" 2>&1 &
desk=$!
trap 'kill "$desk" || true; cleanup' EXIT
sleep 1
export WAYLAND_DISPLAY=$(basename "$(find "$XDG_RUNTIME_DIR" -name 'wayland-*' -type s|head -1)")
export SWAYSOCK=$(find "$XDG_RUNTIME_DIR" -name 'sway-ipc*' -type s|head -1)
test -S "$SWAYSOCK" || { tail "$work/sway.log";exit 1; }
cc seat.c -lwayland-client -o "$work/seat"
"$work/seat" &
wtype -s 3600000 &
sleep .4
node "${1:-capture.mjs}"
