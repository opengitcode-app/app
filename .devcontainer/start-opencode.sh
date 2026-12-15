#!/usr/bin/env bash
set -eu

PORT=4096
SECRET_NAME="${OPENCODE_SECRET_NAME:-OPENCODE_PASSWORD}"
PASSWORD="${!SECRET_NAME:-}"

export PATH="$HOME/.opencode/bin:$HOME/.local/bin:$PATH"
export XDG_DATA_HOME=/workspaces/.opencode-persistent

# The dashboard drives plugins over RPC on the public port.
# The port is public; the OpenCode password remains the auth gate.
# CORS is set with the CLI flag because `server.cors` in config is not applied
# (observed on 2.2.7); the flag is verified working through 2.4.5.
CORS_ORIGIN="https://opengitcode-app.github.io"

if [ -z "$PASSWORD" ]; then
  echo "ERROR: secret $SECRET_NAME is empty"
  exit 1
fi

export OPENCODE_PASSWORD="$PASSWORD"

# ---------------------------------------------------------------------------
# WhatsApp channel (slice 6)
#
# Four independent pieces, all repaired here at every boot:
#   1. config  — { relayUrl, token } fetched from wa-config with this
#                workspace's own password (binding enforced server-side).
#   2. client  — the Agent-Platform plugin, pinned to a commit and installed
#                into a persistent directory (a local plugin package, the shape
#                proven live; no registry, no git clone at boot).
#   3. watcher — re-fetches every WA_WATCH_INTERVAL and restarts the server when
#                the relay/token changed or the server died. This is what makes
#                bind / rebind / revoke apply without a manual restart, and what
#                disables the client when this workspace stops being bound.
#   4. warm-up — OpenCode initializes plugins lazily (first plugin RPC or tool
#                run); a workspace used only through WhatsApp never triggers
#                either, so start_serve fires the dashboard's keepalive RPC.
#
# Nothing here may block boot: a failed fetch or download is logged and the
# workspace still starts.
# ---------------------------------------------------------------------------
WA_DIR="$XDG_DATA_HOME/wa"
WA_CONFIG="$WA_DIR/config.json"
WA_APPLIED="$WA_DIR/applied"          # sha256 of the relay list
WA_RELAYS="$WA_DIR/relays.json"        # [{baseUrl,token,provider,linkId}] handed to the client
WA_KEY="$HOME/.config/opencode/whatsapp-agent.key"
WA_OPENCODE_JSON="$HOME/.config/opencode/opencode.json"
WA_CLIENT_DIR="$XDG_DATA_HOME/wa-client"
WA_CLIENT_STATE="$XDG_DATA_HOME/wa-client-state"
WA_FUNCTIONS_URL="${WA_FUNCTIONS_URL:-https://jflpqcngrardxkffpwgm.supabase.co/functions/v1}"
WA_CLIENT_SHA="f70b16d41055fece5f90b0ff8713f7a59aa1a598"
WA_CLIENT_RAW="https://raw.githubusercontent.com/DanManN/opencode-whatsapp/${WA_CLIENT_SHA}"
WA_CLIENT_REV="${WA_CLIENT_SHA}+multirelay.6"
WA_WATCH_INTERVAL="${WA_WATCH_INTERVAL:-60}"
KEEPALIVE_PLUGIN_RAW="https://raw.githubusercontent.com/opengitcode-app/opencode-github-codespace-keepalive/main/plugins/keepalive.js"
KEEPALIVE_PLUGIN="$HOME/.config/opencode/plugins/keepalive.js"
SELF="$(cd "$(dirname "$0")" && pwd)/$(basename "$0")"
WA_CLIENT_PATCH="$(dirname "$SELF")/whatsapp-client.patch"

WA_RELAY_URL=""
WA_TOKEN=""

mkdir -p "$WA_DIR" "$HOME/.config/opencode"
chmod 700 "$WA_DIR" "$HOME/.config/opencode"

# Fetches the binding for this codespace.
# 0 = config written, 2 = unbound (404), 1 = transient error (keep current state)
wa_fetch() {
  local tmp="$WA_CONFIG.new" code
  code=$(curl -sS -m 10 -H "Authorization: Bearer $PASSWORD" \
    -o "$tmp" -w '%{http_code}' "$WA_FUNCTIONS_URL/wa-config" 2>/dev/null) || code=000
  case "$code" in
    200) chmod 600 "$tmp"; mv "$tmp" "$WA_CONFIG"; return 0 ;;
    404) rm -f "$tmp"; rm -f "$WA_CONFIG"; return 2 ;;
    *) rm -f "$tmp"; return 1 ;;
  esac
}

# Writes a file only when its content changed; the watcher's re-fetch runs
# every 15-60 s and rewriting identical bytes would churn mtime for nothing.
write_if_changed() { # $1 = path, stdin = content
  local path="$1" tmp="$1.new.$$"
  cat >"$tmp"
  if [ -f "$path" ] && cmp -s "$tmp" "$path"; then
    rm -f "$tmp"
  else
    mv "$tmp" "$path"
  fi
}

# Applies config.json to the files OpenCode and the plugin actually read.
# One entry per active link: the client polls every relay so either chat can
# drive the workspace, and replies go back to the chat they came from.
wa_apply() {
  local relays="[]" relay="" token=""
  if [ -f "$WA_CONFIG" ]; then
    relays=$(python3 - "$WA_CONFIG" <<'PY' 2>/dev/null || echo '[]'
import json, sys

cfg = json.load(open(sys.argv[1]))
rows = cfg.get("relays")
if not rows and cfg.get("relayUrl") and cfg.get("token"):
    # Old config shape: one relay, exposed under the legacy pair.
    rows = [{"relayUrl": cfg["relayUrl"], "token": cfg["token"]}]
out = [
    {
        "baseUrl": row.get("relayUrl") or row.get("baseUrl"),
        "token": row.get("token"),
        "provider": row.get("provider"),
        "linkId": row.get("linkId"),
    }
    for row in rows or []
    if (row.get("relayUrl") or row.get("baseUrl")) and row.get("token")
]
print(json.dumps(out, separators=(",", ":")))
PY
)
    [ -n "$relays" ] || relays="[]"
    relay=$(printf '%s' "$relays" | python3 -c 'import json,sys; r=json.load(sys.stdin); print(r[0]["baseUrl"] if r else "")' 2>/dev/null || true)
    token=$(printf '%s' "$relays" | python3 -c 'import json,sys; r=json.load(sys.stdin); print(r[0]["token"] if r else "")' 2>/dev/null || true)
  fi

  printf '%s' "$relays" | write_if_changed "$WA_RELAYS"
  chmod 600 "$WA_RELAYS"

  if [ -n "$token" ]; then
    printf '%s' "$token" | write_if_changed "$WA_KEY"
    chmod 600 "$WA_KEY"
  else
    # Unbound/revoked: no key means the plugin starts but opens no bridge.
    rm -f "$WA_KEY"
  fi

  printf '%s' "$relays" | sha256sum | cut -d' ' -f1 | write_if_changed "$WA_APPLIED"
  chmod 600 "$WA_APPLIED"

  WA_RELAY_URL="$relay"
  WA_TOKEN="$token"

  # Keep the fetched copy around for inspection; nothing reads it at runtime.
  if [ -z "$token" ] && [ -f "$WA_CONFIG" ]; then
    rm -f "$WA_CONFIG"
  fi
}

wa_client_patch() {
  git -C "$1" apply "$WA_CLIENT_PATCH"
}

# Installs the pinned client into a persistent local plugin package directory.
wa_client_install() {
  if [ -f "$WA_CLIENT_DIR/.sha" ] &&
    [ "$(cat "$WA_CLIENT_DIR/.sha" 2>/dev/null || true)" = "$WA_CLIENT_REV" ] &&
    [ -f "$WA_CLIENT_DIR/src/index.ts" ]; then
    return 0
  fi

  local tmp="$WA_CLIENT_DIR.new.$$"
  rm -rf "$tmp"
  mkdir -p "$tmp/src"

  if curl -fsSL -m 20 "$WA_CLIENT_RAW/package.json" -o "$tmp/package.json" 2>/dev/null &&
    curl -fsSL -m 40 "$WA_CLIENT_RAW/src/index.ts" -o "$tmp/src/index.ts" 2>/dev/null &&
    wa_client_patch "$tmp"; then
    # The upstream package.json lists devDependencies for typechecking. The
    # source has no runtime imports, so keep the package metadata minimal: no
    # dependency install on first load.
    python3 - "$tmp/package.json" <<'PY' || true
import json, sys
path = sys.argv[1]
with open(path) as f:
    pkg = json.load(f)
keep = {k: pkg[k] for k in ("name", "version", "type", "exports", "main", "files") if k in pkg}
keep.setdefault("type", "module")
with open(path, "w") as f:
    json.dump(keep, f, indent=2)
    f.write("\n")
PY
    printf '%s' "$WA_CLIENT_REV" >"$tmp/.sha"
    rm -rf "$WA_CLIENT_DIR"
    mv "$tmp" "$WA_CLIENT_DIR"
    echo "wa-client: installed ${WA_CLIENT_REV}"
  else
    rm -rf "$tmp"
    echo "wa-client: download or patch failed (non-fatal)"
  fi
}

# Ensures the plugin entry exists and idle projects are not unloaded.
# Never writes baseUrl or apiKey: the relay URL and token are per-workspace and
# must come from the environment, or the file would shadow the fetched value.
wa_config_merge() {
  # Pointing at a missing package can make OpenCode fail to load the plugin (or
  # worse, the location), so only advertise the client once it is on disk.
  if [ ! -f "$WA_CLIENT_DIR/package.json" ] || [ ! -f "$WA_CLIENT_DIR/src/index.ts" ]; then
    echo "wa-client: not installed; leaving opencode.json unchanged"
    return 0
  fi

  python3 - "$WA_OPENCODE_JSON" "$WA_CLIENT_DIR" "$WA_CLIENT_STATE" <<'PY'
import json, os, sys

path, pkg, state = sys.argv[1], sys.argv[2], sys.argv[3]
raw = ""
try:
    with open(path) as f:
        raw = f.read()
except FileNotFoundError:
    pass

cfg = {}
if raw.strip():
    try:
        cfg = json.loads(raw)
    except Exception:
        # Never rewrite a file we do not understand (JSONC/comments, partial
        # edit): losing the user's config is worse than missing the client.
        print("wa-client: opencode.json is not plain JSON; leaving it unchanged", file=sys.stderr)
        sys.exit(0)
if not isinstance(cfg, dict):
    cfg = {}

cfg.setdefault("$schema", "https://opencode.ai/config.json")

def owned(entry):
    """True for this client and for hand-wired copies from before the template.

    Old workspaces were configured by hand with the repo checkout path (or a
    single-file drop). Keeping both would start two pollers for one key, so the
    boot merge replaces any of them with the pinned, persistent copy.
    """
    name = entry.get("package") if isinstance(entry, dict) else entry
    if not isinstance(name, str):
        return False
    # A git/npm spec carries a ref after "#"; compare only the repo name.
    base = os.path.basename(name.split("#", 1)[0].rstrip("/"))
    return name == pkg or base in ("opencode-whatsapp", "opencode-whatsapp-agent")

plugins = cfg.get("plugins")
if not isinstance(plugins, list):
    plugins = []
kept = [entry for entry in plugins if not owned(entry)]
kept.append({"package": pkg, "options": {"stateDir": state}})
cfg["plugins"] = kept

experimental = cfg.get("experimental")
if not isinstance(experimental, dict):
    experimental = {}
experimental["location_idle_timeout"] = False
cfg["experimental"] = experimental

tmp = path + ".tmp"
with open(tmp, "w") as f:
    json.dump(cfg, f, indent=2)
    f.write("\n")
os.replace(tmp, path)
PY
}

server_healthy() {
  curl -fsS -m 3 -u "opencode:$PASSWORD" \
    "http://127.0.0.1:$PORT/api/info" >/dev/null 2>&1
}

# OpenCode 2.4+ initializes plugins lazily — on the first plugin RPC or tool
# run, not at startup. A workspace used only through the WhatsApp panel never
# triggers either, so the bridge (which reads the key once) never starts and
# messages go unanswered. Fire the same RPC the dashboard sends when Chat
# opens; the dispatch itself forces the registry to load, and the response is
# irrelevant.
wa_warm_plugins() {
  curl -s -m 5 -u "opencode:$PASSWORD" -X POST -H "content-type: application/json" \
    -d "{}" "http://127.0.0.1:$PORT/api/rpc/keepalive/ping" >/dev/null 2>&1 || true
}

# The plugin normally arrives from postCreateCommand. An upgraded workspace
# never re-runs postCreate, and a workspace created from an existing repo can
# keep that repo's root devcontainer (no keepalive install), so repair it on
# every start instead of assuming it is there.
keepalive_install() {
  [ -s "$KEEPALIVE_PLUGIN" ] && return 0

  mkdir -p "$(dirname "$KEEPALIVE_PLUGIN")"
  if curl -fsSL "$KEEPALIVE_PLUGIN_RAW" -o "$KEEPALIVE_PLUGIN.new" 2>/dev/null; then
    mv "$KEEPALIVE_PLUGIN.new" "$KEEPALIVE_PLUGIN"
    echo "keepalive: installed $KEEPALIVE_PLUGIN"
  else
    rm -f "$KEEPALIVE_PLUGIN.new"
    echo "keepalive: install failed (non-fatal)"
  fi
}

start_serve() {
  # A tmux session survives stop/start inside the same container and keeps the
  # password it was started with, so always replace it. The WhatsApp env rides
  # in the command string (a surviving tmux server would not import new env).
  keepalive_install
  tmux kill-session -t opencode-server 2>/dev/null || true

  # Match only a real opencode process: the tmux server keeps the command
  # string in its own argv, so the old loose pattern killed the tmux server —
  # and the watcher living in it — every time the binding changed.
  pkill -f "^opencode serve .*--port $PORT" 2>/dev/null || true

  for _ in $(seq 1 15); do
    ss -ltn "( sport = :$PORT )" | grep -q LISTEN || break
    sleep 1
  done

  if ss -ltn "( sport = :$PORT )" | grep -q LISTEN; then
    echo "ERROR: port $PORT is still in use"
    return 1
  fi

  local prefix=""
  if [ -n "${WA_RELAY_URL:-}" ] && [ -f "$WA_RELAYS" ]; then
    # The file carries every active relay; BASE_URL stays for one-relay clients.
    prefix="WHATSAPP_AGENT_RELAYS='$WA_RELAYS' WHATSAPP_AGENT_BASE_URL=$WA_RELAY_URL "
  fi

  # exec: the pane process becomes opencode itself, so nothing is left behind
  # by a wrapper shell and the `^opencode serve` cleanup can match it.
  tmux new-session -d -s opencode-server \
    "${prefix}exec opencode serve --hostname 0.0.0.0 --port $PORT --cors $CORS_ORIGIN >> /tmp/opencode-serve.log 2>&1"

  local i
  # A cold first start can take longer than 30 s; the watcher retries anyway.
  for i in $(seq 1 45); do
    # /api/info answers 200 only when the server accepts the password.
    if server_healthy; then
      wa_warm_plugins
      return 0
    fi
    if [ "$i" -eq 45 ]; then
      echo "ERROR: OpenCode failed to start; see /tmp/opencode-serve.log"
      return 1
    fi
    sleep 1
  done
}

# ---- watcher mode ---------------------------------------------------------
# Runs detached from the server so it can replace it when the binding changes.
if [ "${1:-}" = "--watch" ]; then
  exec >>/tmp/wa-watch.log 2>&1
  echo "[$(date -Is)] watcher up (interval ${WA_WATCH_INTERVAL}s)"
  WA_FAST_INTERVAL=15
  WA_FAST_WINDOW=300 # 15 s for five minutes after boot or a binding change
  fast_until=$((SECONDS + WA_FAST_WINDOW))
  while :; do
    # Poll fast after boot and after every bind/rebind (a connect usually
    # happens within minutes), then settle to the cheap steady interval.
    if [ "$SECONDS" -lt "$fast_until" ]; then
      sleep "$WA_FAST_INTERVAL"
    else
      sleep "$WA_WATCH_INTERVAL"
    fi

    prev="$(cat "$WA_APPLIED" 2>/dev/null || true)"
    rc=0
    wa_fetch || rc=$?
    wa_apply

    cur="$(cat "$WA_APPLIED" 2>/dev/null || true)"
    if [ "$cur" != "$prev" ]; then
      if [ "$rc" = 1 ]; then
        echo "[$(date -Is)] fetch error; state unchanged"
      else
        echo "[$(date -Is)] binding changed (bound=$([ -n "$WA_TOKEN" ] && echo yes || echo no)); restarting"
        fast_until=$((SECONDS + WA_FAST_WINDOW))
        start_serve || echo "[$(date -Is)] restart failed"
      fi
    elif ! server_healthy; then
      # A cold boot can lose the first start; the watcher is the only process
      # that can notice and repair it without waiting for a binding change.
      echo "[$(date -Is)] server not answering; restarting"
      start_serve || echo "[$(date -Is)] restart failed"
    fi
  done
fi

# ---- boot -----------------------------------------------------------------
rc=0
wa_fetch || rc=$?
wa_apply
if [ "$rc" = 1 ]; then
  rm -f "$WA_CONFIG"
  echo "wa-config: fetch failed (non-fatal)"
fi

wa_client_install || echo "wa-client: install failed (non-fatal)"
wa_config_merge || echo "wa-client: config merge failed (non-fatal)"

start_serve || echo "OpenCode: start failed; the watcher will retry"

# The watcher has to outlive postStartCommand. The Codespaces agent reaps the
# command's process group when it returns, which silently killed the old
# `nohup ... &` watcher before its first log line. setsid gives it its own
# session; tmux would refuse to nest the server it later restarts.
setsid -f bash "$SELF" --watch </dev/null >>/tmp/wa-watch.log 2>&1
echo "wa-watch: started (interval ${WA_WATCH_INTERVAL}s)"

# Port visibility resets to private on every restart, and the tunnels API can
# reject the update while the codespace is still Starting. Retry detached:
# postStartCommand must return before the codespace is Available.
if [ -n "${CODESPACE_NAME:-}" ]; then
  setsid -f bash -c "
    for i in \$(seq 1 60); do
      if gh codespace ports visibility '${PORT}:public' -c '${CODESPACE_NAME}' >/dev/null 2>&1; then
        echo \"published port ${PORT} public on attempt \$i\"
        exit 0
      fi
      sleep 5
    done
    echo 'could not publish port ${PORT} public'
  " </dev/null >>/tmp/opencode-port.log 2>&1
fi

echo "OpenCode ready on port $PORT (whatsapp: $([ -n "$WA_TOKEN" ] && echo bound || echo unbound))"
