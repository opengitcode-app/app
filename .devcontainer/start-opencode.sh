#!/usr/bin/env bash
set -eu

PORT=4096
SECRET_NAME="${OPENCODE_SECRET_NAME:-OPENCODE_PASSWORD}"
PASSWORD="${!SECRET_NAME:-}"

export PATH="$HOME/.opencode/bin:$HOME/.local/bin:$PATH"
export XDG_DATA_HOME=/workspaces/.opencode-persistent

# The dashboard drives the keepalive plugin over RPC on the public port.
# The port is public; the OpenCode password remains the auth gate.
# CORS is set with the CLI flag because `server.cors` in config is not applied
# by OpenCode 2.2.7 (verified against a live server).
CORS_ORIGIN="https://opengitcode-app.github.io"

if [ -z "$PASSWORD" ]; then
  echo "ERROR: secret $SECRET_NAME is empty"
  exit 1
fi

export OPENCODE_PASSWORD="$PASSWORD"

# WhatsApp channel (slice 6): converge with wa_links at every boot. The fetched
# config is { relayUrl, token } for the bound workspace — or nothing when
# unbound. Non-fatal and bounded: boot never waits on the channel. The token
# also lands in the Agent-Platform key-file location so any contract-standard
# client (DanManN-shaped or ours) wires itself up without manual steps.
WA_DIR="$XDG_DATA_HOME/wa"
WA_FUNCTIONS_URL="https://jflpqcngrardxkffpwgm.supabase.co/functions/v1"
mkdir -p "$WA_DIR" && chmod 700 "$WA_DIR"
WA_RELAY_URL=""
WA_TOKEN=""
if curl -fsS -m 10 -H "Authorization: Bearer $PASSWORD" \
    "$WA_FUNCTIONS_URL/wa-config" -o "$WA_DIR/config.json.new"; then
  chmod 600 "$WA_DIR/config.json.new"
  mv "$WA_DIR/config.json.new" "$WA_DIR/config.json"
  python3 - "$WA_DIR/config.json" > "$WA_DIR/env" <<'PY' || true
import json, sys
cfg = json.load(open(sys.argv[1]))
print("WA_RELAY_URL=" + str(cfg.get("relayUrl") or ""))
print("WA_TOKEN=" + str(cfg.get("token") or ""))
PY
  [ -f "$WA_DIR/env" ] && . "$WA_DIR/env"
  rm -f "$WA_DIR/env"
else
  rm -f "$WA_DIR/config.json.new"
fi
if [ -n "${WA_TOKEN:-}" ]; then
  mkdir -p "$HOME/.config/opencode" && chmod 700 "$HOME/.config/opencode"
  printf '%s' "$WA_TOKEN" > "$HOME/.config/opencode/whatsapp-agent.key"
  chmod 600 "$HOME/.config/opencode/whatsapp-agent.key"
fi

# A tmux session survives stop/start inside the same container and keeps the
# password it was started with, so always replace it. The WhatsApp env rides in
# the command string (a surviving tmux server would not import new env).
tmux kill-session -t opencode-server 2>/dev/null || true
pkill -f "opencode serve.*--port $PORT" 2>/dev/null || true

for i in $(seq 1 15); do
  ss -ltn "( sport = :$PORT )" | grep -q LISTEN || break
  sleep 1
done

if ss -ltn "( sport = :$PORT )" | grep -q LISTEN; then
  echo "ERROR: port $PORT is still in use"
  exit 1
fi

WA_ENV_PREFIX=""
if [ -n "${WA_RELAY_URL:-}" ]; then
  WA_ENV_PREFIX="WHATSAPP_AGENT_BASE_URL=$WA_RELAY_URL "
fi

tmux new-session -d -s opencode-server \
  "${WA_ENV_PREFIX}opencode serve --hostname 0.0.0.0 --port $PORT --cors $CORS_ORIGIN >> /tmp/opencode-serve.log 2>&1"

for i in $(seq 1 30); do
  # /api/info answers 200 only when the server accepts the password.
  if curl -fsS -u "opencode:$PASSWORD" \
    "http://127.0.0.1:$PORT/api/info" \
    >/dev/null 2>&1; then
    break
  fi

  if [ "$i" -eq 30 ]; then
    echo "ERROR: OpenCode failed to start; see /tmp/opencode-serve.log"
    exit 1
  fi

  sleep 1
done

# Port visibility resets to private on every restart, and the tunnels API can
# reject the update while the codespace is still Starting. Retry in the
# background: postStartCommand must return before the codespace is Available.
if [ -n "${CODESPACE_NAME:-}" ]; then
  nohup bash -c "
    for i in \$(seq 1 60); do
      if gh codespace ports visibility '${PORT}:public' -c '${CODESPACE_NAME}' >/dev/null 2>&1; then
        echo \"published port ${PORT} public on attempt \$i\"
        exit 0
      fi
      sleep 5
    done
    echo 'could not publish port ${PORT} public'
  " >/tmp/opencode-port.log 2>&1 &
fi

echo "OpenCode ready on port $PORT"
