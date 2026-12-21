// ../shared/src/schema.ts
var QUEUE_COLUMNS = `seq, connection_id, link_id, account, wa_message_id, chat_jid,
  sender_id, thread_ts, text, message_ts, event_type, notified, context_id,
  media_mime, media_name, media_voice, media_meta`;
var QUEUE_DEFINITION = `(
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  connection_id TEXT NOT NULL,
  link_id TEXT NOT NULL,
  account TEXT NOT NULL,
  wa_message_id TEXT NOT NULL,
  chat_jid TEXT NOT NULL,
  sender_id TEXT,
  thread_ts TEXT,
  text TEXT NOT NULL DEFAULT '',
  message_ts INTEGER NOT NULL,
  event_type TEXT NOT NULL DEFAULT 'notify',
  notified INTEGER NOT NULL DEFAULT 0,
  context_id TEXT,
  media_mime TEXT,
  media_name TEXT,
  media_voice INTEGER NOT NULL DEFAULT 0,
  media_meta TEXT,
  UNIQUE (connection_id, link_id, chat_jid, wa_message_id)
)`;
var QUEUE_INDEXES = [
  `CREATE INDEX IF NOT EXISTS relay_queue_link_seq
    ON relay_queue (connection_id, link_id, seq)`,
  `CREATE INDEX IF NOT EXISTS relay_queue_unnotified
    ON relay_queue (connection_id, link_id, seq) WHERE notified = 0`,
  `CREATE INDEX IF NOT EXISTS relay_queue_age
    ON relay_queue (connection_id, message_ts)`,
  `CREATE INDEX IF NOT EXISTS relay_queue_pending
    ON relay_queue (connection_id, notified, message_ts, link_id)
    WHERE notified IN (0, 2)`
];
var QUEUE_SCOPE_MIGRATION = [
  `CREATE TABLE relay_queue_scoped ${QUEUE_DEFINITION}`,
  `INSERT OR IGNORE INTO relay_queue_scoped (${QUEUE_COLUMNS}) SELECT ${QUEUE_COLUMNS} FROM relay_queue ORDER BY seq`,
  // Deleted rows may have advanced the cursor past the highest surviving seq.
  `DELETE FROM sqlite_sequence WHERE name = 'relay_queue_scoped'`,
  `UPDATE sqlite_sequence SET name = 'relay_queue_scoped' WHERE name = 'relay_queue'`,
  `DROP TABLE relay_queue`,
  `ALTER TABLE relay_queue_scoped RENAME TO relay_queue`,
  ...QUEUE_INDEXES
];
var SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS relay_meta (
    connection_id TEXT NOT NULL,
    key TEXT NOT NULL,
    value TEXT NOT NULL,
    PRIMARY KEY (connection_id, key)
  ) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS relay_link (
    connection_id TEXT NOT NULL,
    link_id TEXT NOT NULL,
    feed_id TEXT NOT NULL DEFAULT '',
    bearer_hash TEXT NOT NULL,
    chat_jid TEXT,
    auto_wake INTEGER NOT NULL DEFAULT 1,
    workspace_id TEXT,
    owner_user_id TEXT,
    bind_pending INTEGER NOT NULL DEFAULT 0,
    bind_expires_at INTEGER,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (connection_id, link_id)
  ) WITHOUT ROWID`,
  `CREATE INDEX IF NOT EXISTS relay_link_bearer
    ON relay_link (connection_id, bearer_hash, link_id)`,
  `CREATE TABLE IF NOT EXISTS relay_bind (
    connection_id TEXT NOT NULL,
    link_id TEXT NOT NULL,
    bound_at INTEGER NOT NULL DEFAULT 0,
    bind_cursor INTEGER,
    operation_id TEXT,
    PRIMARY KEY (connection_id, link_id)
  ) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS relay_queue ${QUEUE_DEFINITION}`,
  ...QUEUE_INDEXES,
  `CREATE TABLE IF NOT EXISTS relay_seen (
    connection_id TEXT NOT NULL,
    seen_key TEXT NOT NULL,
    seen_at INTEGER NOT NULL,
    PRIMARY KEY (connection_id, seen_key)
  ) WITHOUT ROWID`,
  `CREATE INDEX IF NOT EXISTS relay_seen_at
    ON relay_seen (connection_id, seen_at)`,
  `CREATE TABLE IF NOT EXISTS relay_placeholder (
    connection_id TEXT NOT NULL,
    link_id TEXT NOT NULL,
    prompt_ts TEXT NOT NULL DEFAULT '',
    message_id TEXT,
    chat_jid TEXT NOT NULL,
    thread_ts TEXT,
    created_at INTEGER NOT NULL,
    last_seen_at INTEGER NOT NULL,
    last_edit_at INTEGER NOT NULL,
    last_text TEXT NOT NULL DEFAULT '',
    gen INTEGER NOT NULL DEFAULT 0,
    closed_at INTEGER,
    PRIMARY KEY (connection_id, link_id, prompt_ts)
  ) WITHOUT ROWID`,
  `CREATE INDEX IF NOT EXISTS relay_placeholder_age
    ON relay_placeholder (connection_id, last_seen_at)`,
  `CREATE TABLE IF NOT EXISTS relay_perm (
    connection_id TEXT NOT NULL,
    link_id TEXT NOT NULL,
    perm_key TEXT NOT NULL,
    request_id TEXT NOT NULL,
    chat_jid TEXT NOT NULL,
    message_id TEXT,
    wamid TEXT,
    thread_ts TEXT,
    expires_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (connection_id, perm_key)
  ) WITHOUT ROWID`,
  `CREATE INDEX IF NOT EXISTS relay_perm_request
    ON relay_perm (connection_id, link_id, request_id)`,
  `CREATE INDEX IF NOT EXISTS relay_perm_expires
    ON relay_perm (connection_id, expires_at)`,
  `CREATE TABLE IF NOT EXISTS relay_rate (
    connection_id TEXT NOT NULL,
    scope_key TEXT NOT NULL,
    window_start INTEGER NOT NULL,
    count INTEGER NOT NULL,
    PRIMARY KEY (connection_id, scope_key)
  ) WITHOUT ROWID`,
  `CREATE INDEX IF NOT EXISTS relay_rate_window
    ON relay_rate (connection_id, window_start)`,
  `CREATE TABLE IF NOT EXISTS relay_metrics (
    connection_id TEXT PRIMARY KEY,
    signature_failures INTEGER NOT NULL DEFAULT 0,
    url_verifications INTEGER NOT NULL DEFAULT 0,
    last_event_at TEXT,
    last_verification_at TEXT,
    last_interaction_at TEXT,
    last_signature_failure_at TEXT,
    updated_at INTEGER NOT NULL
  ) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS relay_wake (
    connection_id TEXT NOT NULL,
    link_id TEXT NOT NULL,
    last_wake_at INTEGER NOT NULL DEFAULT 0,
    wake_attempts INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (connection_id, link_id)
  ) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS relay_lock (
    connection_id TEXT NOT NULL,
    lock_key TEXT NOT NULL,
    owner TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    acquired_at INTEGER NOT NULL,
    PRIMARY KEY (connection_id, lock_key)
  ) WITHOUT ROWID`,
  `CREATE INDEX IF NOT EXISTS relay_lock_expires
    ON relay_lock (connection_id, expires_at)`,
  `CREATE TABLE IF NOT EXISTS relay_poll (
    connection_id TEXT NOT NULL,
    link_id TEXT NOT NULL,
    poll_gen INTEGER NOT NULL DEFAULT 0,
    last_poll_at INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (connection_id, link_id)
  ) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS relay_identity (
    connection_id TEXT NOT NULL,
    identity_key TEXT NOT NULL,
    value_json TEXT NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (connection_id, identity_key)
  ) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS relay_target (
    connection_id TEXT PRIMARY KEY,
    script_name TEXT NOT NULL,
    relay_url TEXT NOT NULL,
    sweep_url TEXT NOT NULL,
    provider TEXT,
    updated_at INTEGER NOT NULL
  ) WITHOUT ROWID`
];
var SCHEMA_SQL = SCHEMA_STATEMENTS.join(";\n") + ";";
var CLEANUP_TABLES = [
  "relay_meta",
  "relay_link",
  "relay_bind",
  "relay_queue",
  "relay_seen",
  "relay_placeholder",
  "relay_perm",
  "relay_rate",
  "relay_metrics",
  "relay_wake",
  "relay_lock",
  "relay_poll",
  "relay_identity",
  "relay_target"
];
var CLEANUP_STATEMENTS = CLEANUP_TABLES.map(
  (table) => `DELETE FROM ${table} WHERE connection_id = ?`
);
var CLEANUP_SQL = CLEANUP_STATEMENTS.join(";\n") + ";";
var QUEUE_RETENTION_SEC = 7 * 24 * 3600;
var SEEN_RETENTION_MS = 7 * 24 * 3600 * 1e3;
var BIND_CURSOR_GRACE_MS = 5 * 6e4;
var BIND_WINDOW_MS = 10 * 6e4;
var PLACEHOLDER_TTL_MS = 10 * 6e4;
var PERM_TTL_MS = 10 * 6e4;
var COORDINATOR_MAX_TARGETS = 45;

// ../shared/src/store.ts
function resultRows(result) {
  return result?.results ?? [];
}
var TARGET_COLUMNS = `connection_id, script_name, relay_url, sweep_url, provider, updated_at`;
function listRelayTargets(db, limit = COORDINATOR_MAX_TARGETS) {
  const capped = Math.max(0, Math.min(Math.floor(limit), COORDINATOR_MAX_TARGETS));
  if (!capped) return Promise.resolve([]);
  return db.prepare(
    `SELECT ${TARGET_COLUMNS} FROM relay_target
       ORDER BY updated_at ASC, connection_id ASC LIMIT ?`
  ).bind(capped).all().then(resultRows);
}

// ../shared/src/coordinator.ts
async function callSweep(target, secret, fetchImpl, timeoutMs) {
  try {
    const response = await fetchImpl(target.sweep_url, {
      method: "POST",
      headers: {
        authorization: `Bearer ${secret}`,
        "content-type": "application/json"
      },
      body: "{}",
      signal: AbortSignal.timeout(timeoutMs)
    });
    return { connection_id: target.connection_id, status: response.status, ok: response.ok };
  } catch {
    return { connection_id: target.connection_id, status: 0, ok: false };
  }
}
async function sweepTargets(env, options = {}) {
  const secret = env.SWEEP_SECRET?.trim();
  if (!secret) {
    return {
      ok: false,
      error: "missing_sweep_secret",
      total: 0,
      ok_count: 0,
      failed: 0,
      skipped: 0,
      results: []
    };
  }
  const maxTargets = Math.max(
    0,
    Math.min(
      Math.floor(options.maxTargets ?? COORDINATOR_MAX_TARGETS),
      COORDINATOR_MAX_TARGETS
    )
  );
  const targets = await listRelayTargets(env.RELAY_DB, maxTargets);
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = Math.max(1, options.timeoutMs ?? 1e4);
  const results = [];
  let okCount = 0;
  let failed = 0;
  let skipped = 0;
  for (const target of targets) {
    if (!target.sweep_url) {
      skipped++;
      continue;
    }
    const result = await callSweep(target, secret, fetchImpl, timeoutMs);
    results.push(result);
    if (result.ok) okCount++;
    else failed++;
  }
  return {
    ok: failed === 0,
    total: targets.length,
    ok_count: okCount,
    failed,
    skipped,
    results
  };
}
var coordinator_default = {
  async scheduled(_event, env, _ctx) {
    await sweepTargets(env);
  },
  async fetch(req) {
    const url = new URL(req.url);
    if (req.method === "GET" && url.pathname === "/health") {
      return Response.json({ ok: true, worker: "relay-coordinator" });
    }
    return Response.json({ ok: false, error: "not_found" }, { status: 404 });
  }
};
export {
  coordinator_default as default,
  sweepTargets
};
