var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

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
var D1_BUNDLE_MARKER = "opengitcode-relay-d1-v1";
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
var SEEN_MAX_ROWS = 1e5;
var BIND_CURSOR_GRACE_MS = 5 * 6e4;
var BIND_WINDOW_MS = 10 * 6e4;
var PLACEHOLDER_TTL_MS = 10 * 6e4;
var PLACEHOLDER_QUIET_MS = 2e3;
var PERM_TTL_MS = 10 * 6e4;
var RATE_LIMIT_PER_MIN = 60;
var TEAM_RATE_LIMIT_PER_MIN = 240;
var EDIT_COALESCE_MS = 1200;
var WAKE_THROTTLE_MS = 9e4;
var WAKE_MAX_ATTEMPTS = 3;
var STALE_QUEUE_SEC = 120;
var POLL_HOLD_MS = 15e3;
var POLL_TICK_MS = 2e3;
var POLL_TIMEOUT_CAP_MS = 25e3;
var LEASE_TTL_MS = 3e4;

// ../shared/src/store.ts
function resultRows(result) {
  return result?.results ?? [];
}
__name(resultRows, "resultRows");
function firstRow(result) {
  return resultRows(result)[0] ?? null;
}
__name(firstRow, "firstRow");
function changes(result) {
  return Number(result?.meta?.changes ?? 0);
}
__name(changes, "changes");
var LINK_COLUMNS = `connection_id, link_id, feed_id, bearer_hash, chat_jid,
  auto_wake, workspace_id, owner_user_id, bind_pending, bind_expires_at, updated_at`;
var QUEUE_COLUMNS2 = `seq, connection_id, link_id, account, wa_message_id, chat_jid,
  sender_id, thread_ts, text, message_ts, event_type, notified, context_id,
  media_mime, media_name, media_voice, media_meta`;
var PLACEHOLDER_COLUMNS = `connection_id, link_id, prompt_ts, message_id, chat_jid,
  thread_ts, created_at, last_seen_at, last_edit_at, last_text, gen, closed_at`;
var PERM_COLUMNS = `connection_id, link_id, perm_key, request_id, chat_jid,
  message_id, wamid, thread_ts, expires_at, created_at`;
var TARGET_COLUMNS = `connection_id, script_name, relay_url, sweep_url, provider, updated_at`;
var RelayStore = class {
  constructor(db, connectionId, clock = Date.now) {
    this.db = db;
    this.connectionId = connectionId;
    this.clock = clock;
  }
  db;
  connectionId;
  clock;
  static {
    __name(this, "RelayStore");
  }
  all(sql, ...params) {
    return this.db.prepare(sql).bind(...params).all();
  }
  run(sql, ...params) {
    return this.db.prepare(sql).bind(...params).run();
  }
  statement(sql, ...params) {
    return this.db.prepare(sql).bind(this.connectionId, ...params);
  }
  async getMeta(key) {
    const row = firstRow(
      await this.all(
        "SELECT value FROM relay_meta WHERE connection_id = ? AND key = ?",
        this.connectionId,
        key
      )
    );
    return row?.value ?? null;
  }
  async putMeta(key, value) {
    await this.all(
      `INSERT INTO relay_meta (connection_id, key, value) VALUES (?, ?, ?)
       ON CONFLICT(connection_id, key) DO UPDATE SET value = excluded.value`,
      this.connectionId,
      key,
      value
    );
  }
  async deleteMeta(key) {
    return changes(
      await this.run(
        "DELETE FROM relay_meta WHERE connection_id = ? AND key = ?",
        this.connectionId,
        key
      )
    );
  }
  linkStatement(input, nowMs) {
    const updatedAt = input.updatedAt ?? nowMs;
    return this.db.prepare(
      `INSERT INTO relay_link (${LINK_COLUMNS})
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(connection_id, link_id) DO UPDATE SET
           feed_id = excluded.feed_id,
           bearer_hash = excluded.bearer_hash,
           chat_jid = excluded.chat_jid,
           auto_wake = excluded.auto_wake,
           workspace_id = excluded.workspace_id,
           owner_user_id = excluded.owner_user_id,
           bind_pending = excluded.bind_pending,
           bind_expires_at = excluded.bind_expires_at,
           updated_at = excluded.updated_at
         RETURNING ${LINK_COLUMNS}`
    ).bind(
      this.connectionId,
      input.linkId,
      input.feedId ?? "",
      input.bearerHash,
      input.chatJid ?? null,
      input.autoWake === false ? 0 : 1,
      input.workspaceId ?? null,
      input.ownerUserId ?? null,
      input.bindPending ? 1 : 0,
      input.bindExpiresAt ?? null,
      updatedAt
    );
  }
  async upsertLink(input) {
    const row = firstRow(await this.linkStatement(input, this.clock()).all());
    if (!row) throw new Error("link upsert returned no row");
    return row;
  }
  async getLink(linkId) {
    return firstRow(
      await this.all(
        `SELECT ${LINK_COLUMNS} FROM relay_link WHERE connection_id = ? AND link_id = ?`,
        this.connectionId,
        linkId
      )
    );
  }
  async listLinks() {
    return resultRows(
      await this.all(
        `SELECT ${LINK_COLUMNS} FROM relay_link WHERE connection_id = ? ORDER BY link_id ASC`,
        this.connectionId
      )
    );
  }
  async findLinkByBearerHash(bearerHash) {
    return firstRow(
      await this.all(
        `SELECT ${LINK_COLUMNS} FROM relay_link
         WHERE connection_id = ? AND bearer_hash = ? ORDER BY link_id ASC LIMIT 1`,
        this.connectionId,
        bearerHash
      )
    );
  }
  async findLinkByChat(chatJid) {
    return firstRow(
      await this.all(
        `SELECT ${LINK_COLUMNS} FROM relay_link
         WHERE connection_id = ? AND chat_jid = ? ORDER BY link_id ASC LIMIT 1`,
        this.connectionId,
        chatJid
      )
    );
  }
  async deleteLink(linkId) {
    return changes(
      await this.run(
        "DELETE FROM relay_link WHERE connection_id = ? AND link_id = ?",
        this.connectionId,
        linkId
      )
    );
  }
  async replaceLinks(links, version) {
    const nowMs = this.clock();
    const statements = [
      this.db.prepare("DELETE FROM relay_link WHERE connection_id = ?").bind(this.connectionId),
      ...links.map((link) => this.linkStatement(link, nowMs))
    ];
    if (version !== void 0) {
      statements.push(
        this.db.prepare(
          `INSERT INTO relay_meta (connection_id, key, value) VALUES (?, 'links_version', ?)
             ON CONFLICT(connection_id, key) DO UPDATE SET value = excluded.value`
        ).bind(this.connectionId, String(version))
      );
    }
    await this.db.batch(statements);
  }
  async expirePendingLinks(nowMs = this.clock()) {
    return changes(
      await this.run(
        `UPDATE relay_link SET bind_pending = 0, bind_expires_at = NULL, updated_at = ?
         WHERE connection_id = ? AND bind_pending = 1 AND chat_jid IS NULL
           AND bind_expires_at IS NOT NULL AND bind_expires_at <= ?`,
        nowMs,
        this.connectionId,
        nowMs
      )
    );
  }
  async getBind(linkId) {
    return firstRow(
      await this.all(
        `SELECT connection_id, link_id, bound_at, bind_cursor, operation_id
         FROM relay_bind WHERE connection_id = ? AND link_id = ?`,
        this.connectionId,
        linkId
      )
    );
  }
  async putBind(linkId, input) {
    const row = firstRow(
      await this.all(
        `INSERT INTO relay_bind (connection_id, link_id, bound_at, bind_cursor, operation_id)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(connection_id, link_id) DO UPDATE SET
           bound_at = excluded.bound_at,
           bind_cursor = excluded.bind_cursor,
           operation_id = excluded.operation_id
         RETURNING connection_id, link_id, bound_at, bind_cursor, operation_id`,
        this.connectionId,
        linkId,
        input.boundAt,
        input.bindCursor ?? null,
        input.operationId ?? null
      )
    );
    if (!row) throw new Error("bind upsert returned no row");
    return row;
  }
  async clearBindCursor(linkId) {
    return changes(
      await this.run(
        `UPDATE relay_bind SET bind_cursor = NULL
         WHERE connection_id = ? AND link_id = ? AND bind_cursor IS NOT NULL`,
        this.connectionId,
        linkId
      )
    );
  }
  async clearBinds() {
    return changes(
      await this.run(
        "DELETE FROM relay_bind WHERE connection_id = ?",
        this.connectionId
      )
    );
  }
  async enqueue(input) {
    const row = firstRow(await this.enqueueStatement(input).all());
    return { inserted: Boolean(row), seq: row?.seq ?? null };
  }
  enqueueStatement(input, afterClaim = false) {
    return this.statement(
      `INSERT OR IGNORE INTO relay_queue
         (connection_id, link_id, account, wa_message_id, chat_jid, sender_id,
          thread_ts, text, message_ts, event_type, notified, context_id,
          media_mime, media_name, media_voice, media_meta)
       SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?
       WHERE ${afterClaim ? "changes() > 0" : "1"}
       RETURNING seq`,
      input.linkId,
      input.account,
      input.id,
      input.chatJid,
      input.senderId ?? null,
      input.threadTs ?? null,
      input.text,
      input.messageTs,
      input.eventType ?? "notify",
      input.contextId ?? null,
      input.mediaMime ?? null,
      input.mediaName ?? null,
      input.mediaVoice ? 1 : 0,
      input.mediaMeta ?? null
    );
  }
  async queueAfter(linkId, cursor, limit) {
    const cap = Math.max(1, Math.min(Math.floor(limit), 100));
    return resultRows(
      await this.all(
        `SELECT ${QUEUE_COLUMNS2} FROM relay_queue
         WHERE connection_id = ? AND link_id = ? AND seq > ?
         ORDER BY seq ASC LIMIT ?`,
        this.connectionId,
        linkId,
        cursor,
        cap
      )
    );
  }
  async maxSeq(linkId) {
    const row = firstRow(
      await this.all(
        `SELECT MAX(seq) AS m FROM relay_queue
         WHERE connection_id = ? AND link_id = ?`,
        this.connectionId,
        linkId
      )
    );
    return Number(row?.m ?? 0);
  }
  async queueByMessageId(linkId, messageId) {
    return firstRow(
      await this.all(
        `SELECT ${QUEUE_COLUMNS2} FROM relay_queue
         WHERE connection_id = ? AND link_id = ? AND wa_message_id = ?
         ORDER BY seq DESC LIMIT 1`,
        this.connectionId,
        linkId,
        messageId
      )
    );
  }
  async queueMedia(linkId, messageId) {
    return firstRow(
      await this.all(
        `SELECT media_mime, media_meta FROM relay_queue
         WHERE connection_id = ? AND link_id = ? AND wa_message_id = ?
           AND media_meta IS NOT NULL
         ORDER BY seq DESC LIMIT 1`,
        this.connectionId,
        linkId,
        messageId
      )
    );
  }
  async unnotified(linkId, limit = 50) {
    const cap = Math.max(1, Math.min(Math.floor(limit), 100));
    return resultRows(
      await this.all(
        `SELECT ${QUEUE_COLUMNS2} FROM relay_queue
         WHERE connection_id = ? AND link_id = ? AND notified = 0
         ORDER BY seq ASC LIMIT ?`,
        this.connectionId,
        linkId,
        cap
      )
    );
  }
  async pendingCount(linkId) {
    const row = firstRow(
      await this.all(
        `SELECT COUNT(*) AS c FROM relay_queue
         WHERE connection_id = ? AND link_id = ? AND notified = 0`,
        this.connectionId,
        linkId
      )
    );
    return Number(row?.c ?? 0);
  }
  async markNotified(seqs) {
    if (!seqs.length) return 0;
    const clean = seqs.filter((seq) => Number.isSafeInteger(seq));
    if (!clean.length) return 0;
    const placeholders = clean.map(() => "?").join(", ");
    return changes(
      await this.run(
        `UPDATE relay_queue SET notified = 1
         WHERE connection_id = ? AND notified = 0 AND seq IN (${placeholders})`,
        this.connectionId,
        ...clean
      )
    );
  }
  async staleUnnotified(linkId, nowMs = this.clock(), limit = 50) {
    const cutoffSec = Math.floor(nowMs / 1e3) - 120;
    const cap = Math.max(1, Math.min(Math.floor(limit), 100));
    return resultRows(
      await this.all(
        `SELECT ${QUEUE_COLUMNS2} FROM relay_queue
         WHERE connection_id = ? AND link_id = ? AND notified = 0 AND message_ts < ?
         ORDER BY seq ASC LIMIT ?`,
        this.connectionId,
        linkId,
        cutoffSec,
        cap
      )
    );
  }
  async trimQueue(nowMs = this.clock(), maxAgeSec = QUEUE_RETENTION_SEC) {
    const cutoffSec = Math.floor(nowMs / 1e3) - maxAgeSec;
    return changes(
      await this.run(
        `DELETE FROM relay_queue WHERE connection_id = ? AND message_ts < ?`,
        this.connectionId,
        cutoffSec
      )
    );
  }
  async clearQueue(linkId) {
    if (linkId) {
      return changes(
        await this.run(
          "DELETE FROM relay_queue WHERE connection_id = ? AND link_id = ?",
          this.connectionId,
          linkId
        )
      );
    }
    return changes(
      await this.run("DELETE FROM relay_queue WHERE connection_id = ?", this.connectionId)
    );
  }
  async claimSeen(key, nowMs = this.clock()) {
    return changes(
      await this.run(
        `INSERT OR IGNORE INTO relay_seen (connection_id, seen_key, seen_at)
           VALUES (?, ?, ?)`,
        this.connectionId,
        key,
        nowMs
      )
    ) > 0;
  }
  async hasSeen(key) {
    const row = firstRow(
      await this.all(
        "SELECT seen_key FROM relay_seen WHERE connection_id = ? AND seen_key = ?",
        this.connectionId,
        key
      )
    );
    return Boolean(row);
  }
  /** Claim an update id for an album append without spending the chat rate limit. */
  async claimUpdate(eventKey, linkId, chatJid) {
    if (chatJid === null) return false;
    return changes(await this.run(
      `INSERT OR IGNORE INTO relay_seen (connection_id, seen_key, seen_at)
       SELECT ?1, ?2, ?3 WHERE EXISTS (
         SELECT 1 FROM relay_link WHERE connection_id = ?1 AND link_id = ?4 AND chat_jid = ?5
       )`,
      this.connectionId,
      eventKey,
      this.clock(),
      linkId,
      chatJid
    )) > 0;
  }
  async trimSeen(nowMs = this.clock(), maxRows = SEEN_MAX_ROWS, retentionMs = SEEN_RETENTION_MS) {
    let removed = changes(
      await this.run(
        "DELETE FROM relay_seen WHERE connection_id = ? AND seen_at < ?",
        this.connectionId,
        nowMs - retentionMs
      )
    );
    if (maxRows > 0) {
      const count = firstRow(
        await this.all(
          "SELECT COUNT(*) AS c FROM relay_seen WHERE connection_id = ?",
          this.connectionId
        )
      );
      const excess = Number(count?.c ?? 0) - maxRows;
      if (excess > 0) {
        removed += changes(
          await this.run(
            `DELETE FROM relay_seen
             WHERE connection_id = ? AND seen_key IN (
               SELECT seen_key FROM relay_seen
               WHERE connection_id = ? ORDER BY seen_at ASC, seen_key ASC LIMIT ?
             )`,
            this.connectionId,
            this.connectionId,
            excess
          )
        );
      }
    }
    return removed;
  }
  async clearSeen() {
    return changes(
      await this.run("DELETE FROM relay_seen WHERE connection_id = ?", this.connectionId)
    );
  }
  async getPlaceholder(linkId, promptTs) {
    return firstRow(
      await this.all(
        `SELECT ${PLACEHOLDER_COLUMNS} FROM relay_placeholder
         WHERE connection_id = ? AND link_id = ? AND prompt_ts = ?`,
        this.connectionId,
        linkId,
        promptTs
      )
    );
  }
  async putPlaceholder(input) {
    const nowMs = this.clock();
    const row = firstRow(
      await this.all(
        `INSERT INTO relay_placeholder (${PLACEHOLDER_COLUMNS})
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(connection_id, link_id, prompt_ts) DO UPDATE SET
           message_id = excluded.message_id,
           chat_jid = excluded.chat_jid,
           thread_ts = excluded.thread_ts,
           last_seen_at = excluded.last_seen_at,
           last_edit_at = excluded.last_edit_at,
           last_text = excluded.last_text,
           gen = excluded.gen,
           closed_at = excluded.closed_at
         RETURNING ${PLACEHOLDER_COLUMNS}`,
        this.connectionId,
        input.linkId,
        input.promptTs ?? "",
        input.messageId ?? null,
        input.chatJid,
        input.threadTs ?? null,
        input.createdAt ?? nowMs,
        input.lastSeenAt ?? nowMs,
        input.lastEditAt ?? nowMs,
        input.lastText ?? "",
        input.gen ?? 0,
        input.closedAt ?? null
      )
    );
    if (!row) throw new Error("placeholder upsert returned no row");
    return row;
  }
  async deletePlaceholder(linkId, promptTs) {
    return changes(
      await this.run(
        `DELETE FROM relay_placeholder
         WHERE connection_id = ? AND link_id = ? AND prompt_ts = ?`,
        this.connectionId,
        linkId,
        promptTs
      )
    );
  }
  async deleteExpiredPlaceholders(nowMs = this.clock(), ttlMs = PLACEHOLDER_TTL_MS, limit = 10) {
    const cap = Math.max(0, Math.floor(limit));
    if (!cap) return [];
    const expired = resultRows(
      await this.all(
        `SELECT ${PLACEHOLDER_COLUMNS} FROM relay_placeholder
         WHERE connection_id = ? AND last_seen_at <= ?
         ORDER BY last_seen_at ASC LIMIT ?`,
        this.connectionId,
        nowMs - ttlMs,
        cap
      )
    );
    if (!expired.length) return [];
    const results = await this.db.batch(
      expired.map(
        (row) => this.db.prepare(
          `DELETE FROM relay_placeholder
             WHERE connection_id = ? AND link_id = ? AND prompt_ts = ? AND last_seen_at <= ?
             RETURNING ${PLACEHOLDER_COLUMNS}`
        ).bind(
          this.connectionId,
          row.link_id,
          row.prompt_ts,
          nowMs - ttlMs
        )
      )
    );
    return results.flatMap((result) => resultRows(result));
  }
  async listPlaceholders(linkId) {
    if (linkId) {
      return resultRows(
        await this.all(
          `SELECT ${PLACEHOLDER_COLUMNS} FROM relay_placeholder
           WHERE connection_id = ? AND link_id = ? ORDER BY prompt_ts`,
          this.connectionId,
          linkId
        )
      );
    }
    return resultRows(
      await this.all(
        `SELECT ${PLACEHOLDER_COLUMNS} FROM relay_placeholder
         WHERE connection_id = ? ORDER BY link_id, prompt_ts`,
        this.connectionId
      )
    );
  }
  async clearPlaceholders() {
    return changes(
      await this.run(
        "DELETE FROM relay_placeholder WHERE connection_id = ?",
        this.connectionId
      )
    );
  }
  async putPermission(input) {
    const row = firstRow(
      await this.all(
        `INSERT INTO relay_perm (${PERM_COLUMNS})
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(connection_id, perm_key) DO UPDATE SET
           link_id = excluded.link_id,
           request_id = excluded.request_id,
           chat_jid = excluded.chat_jid,
           message_id = excluded.message_id,
           wamid = excluded.wamid,
           thread_ts = excluded.thread_ts,
           expires_at = excluded.expires_at,
           created_at = excluded.created_at
         RETURNING ${PERM_COLUMNS}`,
        this.connectionId,
        input.linkId,
        input.permKey,
        input.requestId,
        input.chatJid,
        input.messageId ?? null,
        input.wamid ?? null,
        input.threadTs ?? null,
        input.expiresAt,
        input.createdAt ?? this.clock()
      )
    );
    if (!row) throw new Error("permission upsert returned no row");
    return row;
  }
  async getPermission(permKey) {
    return firstRow(
      await this.all(
        `SELECT ${PERM_COLUMNS} FROM relay_perm
         WHERE connection_id = ? AND perm_key = ?`,
        this.connectionId,
        permKey
      )
    );
  }
  async findPermission(linkId, requestId) {
    return firstRow(
      await this.all(
        `SELECT ${PERM_COLUMNS} FROM relay_perm
         WHERE connection_id = ? AND link_id = ? AND request_id = ?
         ORDER BY created_at DESC LIMIT 1`,
        this.connectionId,
        linkId,
        requestId
      )
    );
  }
  async claimPermission(permKey, nowMs = this.clock()) {
    const row = firstRow(
      await this.all(
        `DELETE FROM relay_perm
         WHERE connection_id = ? AND perm_key = ?
         RETURNING ${PERM_COLUMNS}`,
        this.connectionId,
        permKey
      )
    );
    if (!row) return { kind: "missing" };
    if (row.expires_at <= nowMs) return { kind: "expired", row };
    return { kind: "ok", row };
  }
  async deletePermission(permKey) {
    return changes(
      await this.run(
        "DELETE FROM relay_perm WHERE connection_id = ? AND perm_key = ?",
        this.connectionId,
        permKey
      )
    );
  }
  async deleteExpiredPermissions(nowMs = this.clock(), limit = 10) {
    const cap = Math.max(0, Math.floor(limit));
    if (!cap) return [];
    const keys = resultRows(
      await this.all(
        `SELECT perm_key FROM relay_perm
         WHERE connection_id = ? AND expires_at <= ?
         ORDER BY expires_at ASC LIMIT ?`,
        this.connectionId,
        nowMs,
        cap
      )
    );
    if (!keys.length) return [];
    const results = await this.db.batch(
      keys.map(
        ({ perm_key }) => this.db.prepare(
          `DELETE FROM relay_perm
             WHERE connection_id = ? AND perm_key = ? AND expires_at <= ?
             RETURNING ${PERM_COLUMNS}`
        ).bind(this.connectionId, perm_key, nowMs)
      )
    );
    return results.flatMap((result) => resultRows(result));
  }
  async listPermissions() {
    return resultRows(
      await this.all(
        `SELECT ${PERM_COLUMNS} FROM relay_perm
         WHERE connection_id = ? ORDER BY created_at ASC`,
        this.connectionId
      )
    );
  }
  async clearPermissions() {
    return changes(
      await this.run(
        "DELETE FROM relay_perm WHERE connection_id = ?",
        this.connectionId
      )
    );
  }
  async bumpRate(scopeKey, nowMs = this.clock(), limit = Number.POSITIVE_INFINITY) {
    const windowStart = Math.floor(nowMs / 6e4);
    const row = firstRow(await this.rateStatement(scopeKey, nowMs).all());
    const count = Number(row?.count ?? 0);
    return {
      limited: count > limit,
      count,
      windowStart: Number(row?.window_start ?? windowStart)
    };
  }
  rateStatement(scopeKey, nowMs, cap) {
    return this.statement(
      `INSERT INTO relay_rate (connection_id, scope_key, window_start, count)
         SELECT ?, ?, ?, 1 WHERE ${cap === void 0 ? "1" : "changes() > 0 AND ? > 0"}
         ON CONFLICT(connection_id, scope_key) DO UPDATE SET
           count = CASE WHEN relay_rate.window_start = excluded.window_start
             THEN relay_rate.count + 1 ELSE 1 END,
           window_start = excluded.window_start
         ${cap === void 0 ? "" : "WHERE relay_rate.window_start <> excluded.window_start OR relay_rate.count < ?"}
         RETURNING *`,
      scopeKey,
      Math.floor(nowMs / 6e4),
      ...cap === void 0 ? [] : [cap, cap]
    );
  }
  async getRate(scopeKey) {
    return firstRow(
      await this.all(
        `SELECT connection_id, scope_key, window_start, count
         FROM relay_rate WHERE connection_id = ? AND scope_key = ?`,
        this.connectionId,
        scopeKey
      )
    );
  }
  async trimRates(nowMs = this.clock(), keepMinutes = 2) {
    const cutoff = Math.floor(nowMs / 6e4) - Math.max(1, keepMinutes);
    return changes(
      await this.run(
        "DELETE FROM relay_rate WHERE connection_id = ? AND window_start < ?",
        this.connectionId,
        cutoff
      )
    );
  }
  async getMetrics() {
    const row = firstRow(
      await this.all(
        `SELECT connection_id, signature_failures, url_verifications,
                last_event_at, last_verification_at, last_interaction_at,
                last_signature_failure_at, updated_at
         FROM relay_metrics WHERE connection_id = ?`,
        this.connectionId
      )
    );
    return {
      signatureFailures: Number(row?.signature_failures ?? 0),
      urlVerifications: Number(row?.url_verifications ?? 0),
      lastEventAt: row?.last_event_at ?? null,
      lastVerificationAt: row?.last_verification_at ?? null,
      lastInteractionAt: row?.last_interaction_at ?? null,
      lastSignatureFailureAt: row?.last_signature_failure_at ?? null
    };
  }
  async recordMetric(kind, nowMs = this.clock()) {
    const iso = new Date(nowMs).toISOString();
    if (kind === "signature_failure") {
      await this.run(
        `INSERT INTO relay_metrics
           (connection_id, signature_failures, url_verifications, last_signature_failure_at, updated_at)
         VALUES (?, 1, 0, ?, ?)
         ON CONFLICT(connection_id) DO UPDATE SET
           signature_failures = relay_metrics.signature_failures + 1,
           last_signature_failure_at = excluded.last_signature_failure_at,
           updated_at = excluded.updated_at`,
        this.connectionId,
        iso,
        nowMs
      );
    } else if (kind === "url_verification") {
      await this.run(
        `INSERT INTO relay_metrics
           (connection_id, signature_failures, url_verifications, last_verification_at, updated_at)
         VALUES (?, 0, 1, ?, ?)
         ON CONFLICT(connection_id) DO UPDATE SET
           url_verifications = relay_metrics.url_verifications + 1,
           last_verification_at = excluded.last_verification_at,
           updated_at = excluded.updated_at`,
        this.connectionId,
        iso,
        nowMs
      );
    } else if (kind === "event") {
      await this.run(
        `INSERT INTO relay_metrics
           (connection_id, signature_failures, url_verifications, last_event_at, updated_at)
         VALUES (?, 0, 0, ?, ?)
         ON CONFLICT(connection_id) DO UPDATE SET
           last_event_at = excluded.last_event_at,
           updated_at = excluded.updated_at`,
        this.connectionId,
        iso,
        nowMs
      );
    } else {
      await this.run(
        `INSERT INTO relay_metrics
           (connection_id, signature_failures, url_verifications, last_interaction_at, updated_at)
         VALUES (?, 0, 0, ?, ?)
         ON CONFLICT(connection_id) DO UPDATE SET
           last_interaction_at = excluded.last_interaction_at,
           updated_at = excluded.updated_at`,
        this.connectionId,
        iso,
        nowMs
      );
    }
  }
  async getWake(linkId) {
    return firstRow(
      await this.all(
        `SELECT connection_id, link_id, last_wake_at, wake_attempts, updated_at
         FROM relay_wake WHERE connection_id = ? AND link_id = ?`,
        this.connectionId,
        linkId
      )
    );
  }
  async claimWake(linkId, nowMs = this.clock(), throttleMs = WAKE_THROTTLE_MS) {
    const row = firstRow(
      await this.all(
        `INSERT INTO relay_wake (connection_id, link_id, last_wake_at, wake_attempts, updated_at)
         VALUES (?, ?, ?, 0, ?)
         ON CONFLICT(connection_id, link_id) DO UPDATE SET
           last_wake_at = excluded.last_wake_at,
           updated_at = excluded.updated_at
         WHERE relay_wake.last_wake_at <= ?
         RETURNING last_wake_at`,
        this.connectionId,
        linkId,
        nowMs,
        nowMs,
        nowMs - throttleMs
      )
    );
    return Boolean(row);
  }
  async incrementWakeAttempts(linkId, nowMs = this.clock()) {
    const row = firstRow(
      await this.all(
        `INSERT INTO relay_wake (connection_id, link_id, last_wake_at, wake_attempts, updated_at)
         VALUES (?, ?, 0, 1, ?)
         ON CONFLICT(connection_id, link_id) DO UPDATE SET
           wake_attempts = relay_wake.wake_attempts + 1,
           updated_at = excluded.updated_at
         RETURNING wake_attempts`,
        this.connectionId,
        linkId,
        nowMs
      )
    );
    return Number(row?.wake_attempts ?? 0);
  }
  async resetWakeAttempts(linkId) {
    return changes(
      await this.run(
        `UPDATE relay_wake SET wake_attempts = 0
         WHERE connection_id = ? AND link_id = ? AND wake_attempts > 0`,
        this.connectionId,
        linkId
      )
    );
  }
  async getIdentity(identityKey) {
    const row = firstRow(
      await this.all(
        `SELECT value_json FROM relay_identity
         WHERE connection_id = ? AND identity_key = ?`,
        this.connectionId,
        identityKey
      )
    );
    if (!row) return null;
    try {
      return JSON.parse(row.value_json);
    } catch {
      return null;
    }
  }
  async putIdentity(identityKey, value, nowMs = this.clock()) {
    await this.run(
      `INSERT INTO relay_identity (connection_id, identity_key, value_json, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(connection_id, identity_key) DO UPDATE SET
         value_json = excluded.value_json,
          updated_at = excluded.updated_at
        WHERE relay_identity.value_json IS NOT excluded.value_json`,
      this.connectionId,
      identityKey,
      JSON.stringify(value),
      nowMs
    );
  }
  async deleteIdentity(identityKey) {
    return changes(
      await this.run(
        "DELETE FROM relay_identity WHERE connection_id = ? AND identity_key = ?",
        this.connectionId,
        identityKey
      )
    );
  }
  async acquireLease(lockKey, owner, ttlMs = LEASE_TTL_MS, nowMs = this.clock()) {
    const expiresAt = nowMs + Math.max(1, ttlMs);
    const row = firstRow(
      await this.all(
        `INSERT INTO relay_lock (connection_id, lock_key, owner, expires_at, acquired_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(connection_id, lock_key) DO UPDATE SET
           owner = excluded.owner,
           expires_at = excluded.expires_at,
           acquired_at = CASE WHEN relay_lock.owner = excluded.owner
             THEN relay_lock.acquired_at ELSE excluded.acquired_at END
         WHERE relay_lock.expires_at <= ? OR relay_lock.owner = excluded.owner
         RETURNING owner`,
        this.connectionId,
        lockKey,
        owner,
        expiresAt,
        nowMs,
        nowMs
      )
    );
    return row?.owner === owner;
  }
  async releaseLease(lockKey, owner) {
    return changes(
      await this.run(
        `DELETE FROM relay_lock
         WHERE connection_id = ? AND lock_key = ? AND owner = ?`,
        this.connectionId,
        lockKey,
        owner
      )
    );
  }
  async getLease(lockKey) {
    return firstRow(
      await this.all(
        `SELECT owner, expires_at, acquired_at FROM relay_lock
         WHERE connection_id = ? AND lock_key = ?`,
        this.connectionId,
        lockKey
      )
    );
  }
  async pruneLocks(nowMs = this.clock()) {
    return changes(
      await this.run(
        "DELETE FROM relay_lock WHERE connection_id = ? AND expires_at <= ?",
        this.connectionId,
        nowMs
      )
    );
  }
  async startPoll(linkId, nowMs = this.clock()) {
    const row = firstRow(
      await this.all(
        `INSERT INTO relay_poll (connection_id, link_id, poll_gen, last_poll_at)
         VALUES (?, ?, 1, ?)
         ON CONFLICT(connection_id, link_id) DO UPDATE SET
           poll_gen = relay_poll.poll_gen + 1,
           last_poll_at = excluded.last_poll_at
         RETURNING poll_gen`,
        this.connectionId,
        linkId,
        nowMs
      )
    );
    if (!row) throw new Error("poll start returned no row");
    return Number(row.poll_gen);
  }
  async getPoll(linkId) {
    const row = firstRow(
      await this.all(
        `SELECT poll_gen, last_poll_at FROM relay_poll
         WHERE connection_id = ? AND link_id = ?`,
        this.connectionId,
        linkId
      )
    );
    return row ? { poll_gen: Number(row.poll_gen), last_poll_at: Number(row.last_poll_at) } : null;
  }
  async invalidatePoll(linkId) {
    return changes(
      await this.run(
        `UPDATE relay_poll SET poll_gen = poll_gen + 1
         WHERE connection_id = ? AND link_id = ?`,
        this.connectionId,
        linkId
      )
    );
  }
  async pollQueue(linkId, options) {
    const clock = options.clock ?? this.clock;
    const startedAt = clock();
    const pollGen = await this.startPoll(linkId, startedAt);
    const [bindResult, headResult] = await this.db.batch([
      this.db.prepare(
        `SELECT connection_id, link_id, bound_at, bind_cursor, operation_id
           FROM relay_bind WHERE connection_id = ? AND link_id = ?`
      ).bind(this.connectionId, linkId),
      this.db.prepare(
        `SELECT COALESCE(MAX(seq), 0) AS m FROM relay_queue
           WHERE connection_id = ? AND link_id = ?`
      ).bind(this.connectionId, linkId)
    ]);
    const bind = resultRows(bindResult)[0] ?? null;
    const head = Number(resultRows(headResult)[0]?.m ?? 0);
    const bindActive = Boolean(
      bind && bind.bind_cursor !== null && bind.bound_at > 0 && startedAt - bind.bound_at < BIND_CURSOR_GRACE_MS
    );
    const cursor = bindActive ? Number(bind?.bind_cursor ?? 0) : options.offset === null || options.offset > head ? head : Math.max(options.offset, 0);
    const requestedLimit = Number.isFinite(options.limit) ? options.limit : 50;
    const cap = requestedLimit <= 0 ? 50 : Math.min(Math.floor(requestedLimit), 100);
    const timeoutCap = Math.min(Math.max(options.timeoutSec, 0) * 1e3, POLL_TIMEOUT_CAP_MS);
    const holdMs = Math.min(timeoutCap, options.maxHoldMs ?? POLL_HOLD_MS);
    const deadline = startedAt + holdMs;
    const tickMs = Math.max(1, options.pollTickMs ?? POLL_TICK_MS);
    const sleep2 = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    for (; ; ) {
      const [rowsResult, pollResult] = await this.db.batch([
        this.db.prepare(
          `SELECT ${QUEUE_COLUMNS2} FROM relay_queue
             WHERE connection_id = ? AND link_id = ? AND seq > ?
             ORDER BY seq ASC LIMIT ?`
        ).bind(this.connectionId, linkId, cursor, cap),
        this.db.prepare(
          `SELECT poll_gen FROM relay_poll WHERE connection_id = ? AND link_id = ?`
        ).bind(this.connectionId, linkId)
      ]);
      const currentGen = Number(
        resultRows(pollResult)[0]?.poll_gen ?? 0
      );
      if (currentGen !== pollGen) {
        return { kind: "replaced", pollGen: currentGen };
      }
      const rows = resultRows(rowsResult);
      if (rows.length) {
        const finish = [];
        if (bindActive) {
          finish.push(
            this.db.prepare(
              `UPDATE relay_bind SET bind_cursor = NULL
                 WHERE connection_id = ? AND link_id = ? AND bind_cursor IS NOT NULL`
            ).bind(this.connectionId, linkId)
          );
        }
        const seqs = rows.map((row) => Number(row.seq)).filter((seq) => Number.isSafeInteger(seq));
        if (seqs.length) {
          finish.push(
            this.db.prepare(
              `UPDATE relay_queue SET notified = 1
                 WHERE connection_id = ? AND link_id = ? AND notified = 0
                   AND seq IN (${seqs.map(() => "?").join(", ")})`
            ).bind(this.connectionId, linkId, ...seqs)
          );
        }
        finish.push(
          this.db.prepare(
            `UPDATE relay_wake SET wake_attempts = 0
               WHERE connection_id = ? AND link_id = ? AND wake_attempts > 0`
          ).bind(this.connectionId, linkId)
        );
        await this.db.batch(finish);
        return {
          kind: "rows",
          rows,
          cursor,
          nextOffset: Number(rows[rows.length - 1].seq),
          pollGen,
          bindCleared: bindActive
        };
      }
      const nowMs = clock();
      if (nowMs >= deadline) {
        return { kind: "empty", cursor, pollGen };
      }
      await sleep2(Math.min(tickMs, deadline - nowMs));
    }
  }
  async putTarget(target) {
    await this.run(
      `INSERT INTO relay_target (${TARGET_COLUMNS})
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(connection_id) DO UPDATE SET
         script_name = excluded.script_name,
         relay_url = excluded.relay_url,
         sweep_url = excluded.sweep_url,
         provider = excluded.provider,
         updated_at = excluded.updated_at`,
      this.connectionId,
      target.script_name,
      target.relay_url,
      target.sweep_url,
      target.provider ?? null,
      target.updated_at ?? this.clock()
    );
  }
  async removeTarget() {
    return changes(
      await this.run(
        "DELETE FROM relay_target WHERE connection_id = ?",
        this.connectionId
      )
    );
  }
  async reset() {
    await this.db.batch([
      ...["relay_bind", "relay_queue", "relay_seen", "relay_placeholder", "relay_perm", "relay_wake"].map((table) => this.statement(`DELETE FROM ${table} WHERE connection_id = ?`)),
      this.statement("UPDATE relay_poll SET poll_gen = poll_gen + 1 WHERE connection_id = ?")
    ]);
  }
  async sweepRetention(nowMs = this.clock()) {
    return {
      queueTrimmed: await this.trimQueue(nowMs),
      seenTrimmed: await this.trimSeen(nowMs),
      bindsExpired: await this.expirePendingLinks(nowMs),
      placeholdersExpired: await this.deleteExpiredPlaceholders(nowMs, PLACEHOLDER_TTL_MS, 10),
      permsExpired: await this.deleteExpiredPermissions(nowMs, 10),
      ratesTrimmed: await this.trimRates(nowMs),
      locksTrimmed: await this.pruneLocks(nowMs)
    };
  }
  async cleanup() {
    const statements = CLEANUP_STATEMENTS.map(
      (sql) => this.db.prepare(sql).bind(this.connectionId)
    );
    await this.db.batch(statements);
  }
};

// ../shared/src/album.ts
function parseAlbumMediaMeta(raw) {
  if (!raw) return null;
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const record = parsed;
  const album = record.album && typeof record.album === "object" ? record.album : record;
  if (!album || typeof album !== "object" || typeof album.group_id !== "string") return null;
  return album;
}
__name(parseAlbumMediaMeta, "parseAlbumMediaMeta");

// ../shared/src/provider-store.ts
var CURRENT_POLL = `SELECT 1 FROM relay_poll p JOIN relay_link l USING (connection_id, link_id)
  WHERE p.connection_id = ?1 AND p.link_id = ?2 AND p.poll_gen = ?3 AND l.bearer_hash = ?4`;
var CURRENT_SWEEP = `EXISTS (SELECT 1 FROM relay_lock
  WHERE connection_id = ?1 AND lock_key = 'sweep' AND owner = ?2 AND expires_at > ?3)`;
function wait(ms, signal) {
  if (signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const done = /* @__PURE__ */ __name(() => {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    }, "done");
    const timer = setTimeout(done, ms);
    signal.addEventListener("abort", done, { once: true });
  });
}
__name(wait, "wait");
var ProviderStore = class extends RelayStore {
  static {
    __name(this, "ProviderStore");
  }
  async initializeLink(linkId, hash) {
    return changes(await this.statement(
      `INSERT INTO relay_link (connection_id, link_id, bearer_hash, updated_at)
       SELECT ?1, ?2, ?3, ?4 FROM relay_target WHERE connection_id = ?1
       AND NOT EXISTS (SELECT 1 FROM relay_meta WHERE connection_id = ?1 AND key = 'links_version' AND value <> '0')
       AND NOT EXISTS (SELECT 1 FROM relay_link WHERE connection_id = ?1)
       ON CONFLICT DO NOTHING`,
      linkId,
      hash,
      this.clock()
    ).run()) > 0;
  }
  async findFeed(hash, primary) {
    return firstRow(await this.statement(
      `SELECT * FROM relay_link WHERE connection_id = ? AND bearer_hash = ?
       ORDER BY link_id = ? DESC, link_id LIMIT 1`,
      hash,
      primary
    ).all());
  }
  async findFeedLinks(hash, primary) {
    return resultRows(await this.statement(
      `SELECT * FROM relay_link WHERE connection_id = ? AND bearer_hash = ?
       ORDER BY link_id = ? DESC, link_id`,
      hash,
      primary
    ).all());
  }
  async syncLinks(version, links) {
    const rows = JSON.stringify(links);
    const versionGuard = `EXISTS (SELECT 1 FROM relay_target WHERE connection_id = ?1)
      AND NOT EXISTS (SELECT 1 FROM relay_meta WHERE connection_id = ?1
        AND key = 'links_version' AND CAST(value AS INTEGER) > ?2)`;
    const sameBind = /* @__PURE__ */ __name((incoming, current) => `${incoming}.bind_pending = 1 AND ${incoming}.chat_jid IS NULL
       AND (${incoming}.bind_expires_at IS ${current}.bind_expires_at
         OR COALESCE(${incoming}.bind_expires_at <= ${current}.bind_expires_at, 0)
         OR ${current}.chat_jid IS NOT NULL)`, "sameBind");
    const chat = `CASE WHEN ${sameBind("excluded", "relay_link")}
      THEN relay_link.chat_jid ELSE excluded.chat_jid END`;
    const pending = `CASE WHEN ${sameBind("excluded", "relay_link")}
      THEN relay_link.bind_pending ELSE excluded.bind_pending END`;
    const owner = `CASE WHEN ${sameBind("excluded", "relay_link")}
      THEN relay_link.owner_user_id ELSE excluded.owner_user_id END`;
    const expires = `CASE WHEN ${sameBind("excluded", "relay_link")}
      THEN relay_link.bind_expires_at ELSE excluded.bind_expires_at END`;
    const changedLinks = /* @__PURE__ */ __name((filter) => `SELECT l.link_id FROM relay_link l
      LEFT JOIN (
        SELECT value ->> 'link_id' AS link_id, value ->> 'chat_jid' AS chat_jid,
          value ->> 'bind_pending' AS bind_pending, value ->> 'bind_expires_at' AS bind_expires_at,
          value ->> 'bearer_hash' AS bearer_hash, value ->> 'feed_id' AS feed_id
        FROM json_each(?3)
      ) incoming USING (link_id)
      WHERE l.connection_id = ?1 AND (incoming.link_id IS NULL OR (${filter}))`, "changedLinks");
    const changedChat = `NOT (${sameBind("incoming", "l")}) AND incoming.chat_jid IS NOT l.chat_jid`;
    const statements = [
      this.statement(
        `UPDATE relay_poll SET poll_gen = poll_gen + 1 WHERE connection_id = ?1 AND ${versionGuard}
         AND EXISTS (${changedLinks(`${changedChat} OR incoming.bearer_hash IS NOT l.bearer_hash
           OR incoming.feed_id IS NOT l.feed_id`)})`,
        version,
        rows
      ),
      this.statement(
        `DELETE FROM relay_bind WHERE connection_id = ?1 AND ${versionGuard}
         AND link_id IN (${changedLinks(changedChat)})`,
        version,
        rows
      ),
      this.statement(
        `INSERT INTO relay_link (connection_id, link_id, feed_id, bearer_hash, chat_jid, workspace_id,
           auto_wake, bind_pending, bind_expires_at, owner_user_id, updated_at)
         SELECT ?1, value ->> 'link_id', value ->> 'feed_id', value ->> 'bearer_hash', value ->> 'chat_jid',
           value ->> 'workspace_id', value ->> 'auto_wake', value ->> 'bind_pending',
           value ->> 'bind_expires_at', value ->> 'owner_user_id', ?4
         FROM json_each(?3) WHERE ${versionGuard}
         ON CONFLICT (connection_id, link_id) DO UPDATE SET
           feed_id = excluded.feed_id, bearer_hash = excluded.bearer_hash, chat_jid = ${chat},
           workspace_id = excluded.workspace_id, auto_wake = excluded.auto_wake,
           bind_pending = ${pending}, bind_expires_at = ${expires},
           owner_user_id = ${owner}, updated_at = excluded.updated_at
         WHERE relay_link.feed_id IS NOT excluded.feed_id OR relay_link.bearer_hash IS NOT excluded.bearer_hash
           OR relay_link.chat_jid IS NOT (${chat}) OR relay_link.workspace_id IS NOT excluded.workspace_id
           OR relay_link.auto_wake IS NOT excluded.auto_wake OR relay_link.bind_pending IS NOT (${pending})
           OR relay_link.bind_expires_at IS NOT (${expires}) OR relay_link.owner_user_id IS NOT (${owner})`,
        version,
        rows,
        this.clock()
      ),
      this.statement(
        `DELETE FROM relay_link WHERE connection_id = ?1 AND ${versionGuard}
         AND link_id NOT IN (SELECT value ->> 'link_id' FROM json_each(?3))`,
        version,
        rows
      ),
      this.statement(
        `INSERT INTO relay_meta (connection_id, key, value)
         SELECT ?1, 'links_version', CAST(?2 AS TEXT) WHERE ${versionGuard}
         ON CONFLICT (connection_id, key) DO UPDATE SET value = excluded.value
         WHERE relay_meta.value IS NOT excluded.value`,
        version
      ),
      this.statement(
        `SELECT COALESCE(CAST(m.value AS INTEGER), 0) AS version FROM relay_target t
         LEFT JOIN relay_meta m ON m.connection_id = t.connection_id AND m.key = 'links_version'
         WHERE t.connection_id = ?`
      )
    ];
    const result = firstRow((await this.db.batch(statements)).at(-1));
    if (!result) throw new Error("Relay target is missing");
    return result.version;
  }
  async captureChat(chat, now = this.clock(), ownerUserId = null, keepPending = false) {
    const [captured] = await this.db.batch([
      this.statement(
        `UPDATE relay_link SET chat_jid = ?2, bind_pending = ?5, updated_at = ?3, owner_user_id = ?4
         WHERE connection_id = ?1 AND link_id = (
           SELECT link_id FROM relay_link WHERE connection_id = ?1 AND bind_pending = 1
             AND chat_jid IS NULL AND bind_expires_at > ?3 ORDER BY link_id LIMIT 1
         ) AND NOT EXISTS (SELECT 1 FROM relay_link WHERE connection_id = ?1 AND chat_jid = ?2)
         RETURNING *`,
        chat,
        now,
        ownerUserId,
        keepPending ? 1 : 0
      ),
      this.statement(
        `INSERT INTO relay_bind (connection_id, link_id, bound_at, bind_cursor)
         SELECT ?1, l.link_id, ?3, COALESCE((SELECT MAX(seq) FROM relay_queue q
           WHERE q.connection_id = ?1 AND q.link_id = l.link_id AND q.chat_jid = ?2), 0)
         FROM relay_link l WHERE l.connection_id = ?1 AND l.chat_jid = ?2 AND changes() > 0
         ON CONFLICT (connection_id, link_id) DO UPDATE SET bound_at = excluded.bound_at,
           bind_cursor = excluded.bind_cursor, operation_id = NULL`,
        chat,
        now
      ),
      this.statement(
        `UPDATE relay_poll SET poll_gen = poll_gen + 1 WHERE connection_id = ?1 AND changes() > 0
         AND link_id = (SELECT link_id FROM relay_link WHERE connection_id = ?1 AND chat_jid = ?2)`,
        chat
      )
    ]);
    return firstRow(captured);
  }
  async bind(linkId, operationId, now = this.clock()) {
    const [bound] = await this.db.batch([
      this.statement(
        `INSERT INTO relay_bind (connection_id, link_id, bound_at, bind_cursor, operation_id)
         SELECT ?1, ?2, ?3, COALESCE((SELECT MAX(seq) FROM relay_queue q
           WHERE q.connection_id = ?1 AND q.link_id = ?2 AND q.chat_jid = l.chat_jid), 0), ?4
         FROM relay_link l WHERE l.connection_id = ?1 AND l.link_id = ?2
         ON CONFLICT (connection_id, link_id) DO UPDATE SET bound_at = excluded.bound_at,
           bind_cursor = excluded.bind_cursor, operation_id = excluded.operation_id
         WHERE ?4 IS NULL OR relay_bind.operation_id IS NOT ?4
         RETURNING *`,
        linkId,
        now,
        operationId
      ),
      this.statement("UPDATE relay_poll SET poll_gen = poll_gen + 1 WHERE connection_id = ? AND link_id = ? AND changes() > 0", linkId)
    ]);
    return firstRow(bound);
  }
  botIdentity() {
    return this.getIdentity("bot");
  }
  saveBot(bot, tokenHash) {
    return this.putIdentity("bot", { ...bot, tokenHash });
  }
  async accept(eventKey, link, cap, row, team) {
    const chat = link.chat_jid;
    if (chat === null) return { duplicate: false, limited: null, queued: 0 };
    const now = this.clock();
    const statements = [
      this.statement(
        `INSERT OR IGNORE INTO relay_seen (connection_id, seen_key, seen_at)
         SELECT ?1, ?2, ?3 WHERE EXISTS (
           SELECT 1 FROM relay_link WHERE connection_id = ?1 AND link_id = ?4 AND chat_jid = ?5
         ) RETURNING seen_key`,
        eventKey,
        now,
        link.link_id,
        chat
      ),
      this.rateStatement(`chat:${chat}`, now, cap)
    ];
    if (team) statements.push(this.rateStatement(`team:${team.key}`, now, team.cap));
    if (row) statements.push(this.enqueueStatement({ ...row, linkId: link.link_id, chatJid: chat }, true));
    const results = await this.db.batch(statements);
    const duplicate = !resultRows(results[0]).length;
    const limited = duplicate ? null : !resultRows(results[1]).length ? "chat" : team && !resultRows(results[2]).length ? "team" : null;
    return { duplicate, limited, queued: row ? resultRows(results.at(-1)).length : 0 };
  }
  async permission(key, linkId) {
    const entry = await this.getPermission(key);
    return entry && (linkId === void 0 || entry.link_id === linkId) ? entry : null;
  }
  async expiredPermissions(now, limit) {
    return resultRows(await this.statement(
      `SELECT * FROM relay_perm WHERE connection_id = ? AND expires_at <= ?
       ORDER BY expires_at, perm_key LIMIT ?`,
      now,
      limit
    ).all());
  }
  async resolvePermission(entry, rowId, reaction, expired, sender = null, contextId = entry.wamid) {
    if (entry.connection_id !== this.connectionId) return { claimed: false, queued: false };
    const now = this.clock();
    const match = `connection_id = ?1 AND link_id = ?2 AND perm_key = ?3 AND chat_jid = ?4
      AND expires_at ${expired ? "<=" : ">"} ?5 AND wamid IS ?6 AND message_id IS ?7 AND created_at = ?8`;
    const args = [entry.link_id, entry.perm_key, entry.chat_jid, now, entry.wamid, entry.message_id, entry.created_at];
    const [queued, claimed] = await this.db.batch([
      this.statement(
        `INSERT OR IGNORE INTO relay_queue (connection_id, link_id, account, wa_message_id, chat_jid,
           text, message_ts, context_id, sender_id, thread_ts)
         SELECT p.connection_id, p.link_id, COALESCE(i.value_json ->> 'id', i.value_json ->> 'botId', ''),
           ?9, p.chat_jid, ?10, ?11, ?12, ?13, p.thread_ts
         FROM (SELECT * FROM relay_perm WHERE ${match}) p
         JOIN relay_link l ON l.connection_id = p.connection_id AND l.link_id = p.link_id AND l.chat_jid = p.chat_jid
         LEFT JOIN relay_identity i ON i.connection_id = p.connection_id AND i.identity_key = 'bot'
         RETURNING seq`,
        ...args,
        rowId,
        reaction,
        Math.floor(now / 1e3),
        contextId,
        sender
      ),
      this.statement(`DELETE FROM relay_perm WHERE ${match} RETURNING perm_key`, ...args)
    ]);
    return { claimed: resultRows(claimed).length > 0, queued: resultRows(queued).length > 0 };
  }
  async setProgress(linkId, owner, chat, messageId, frame, now = this.clock(), promptTs = "") {
    return changes(await this.statement(
      `INSERT INTO relay_placeholder (connection_id, link_id, prompt_ts, chat_jid, message_id,
         created_at, last_seen_at, last_edit_at, last_text, closed_at)
       SELECT ?1, ?2, ?9, ?4, ?5, ?7, ?7, ?7, ?6, CASE WHEN ?5 IS NULL THEN ?7 END
       WHERE EXISTS (SELECT 1 FROM relay_lock
         WHERE connection_id = ?1 AND lock_key = ?8 AND owner = ?3 AND expires_at > ?7)
       ON CONFLICT (connection_id, link_id, prompt_ts) DO UPDATE SET chat_jid = excluded.chat_jid,
         message_id = excluded.message_id, last_seen_at = excluded.last_seen_at, last_edit_at = excluded.last_edit_at,
         last_text = excluded.last_text, closed_at = excluded.closed_at`,
      linkId,
      owner,
      chat,
      messageId,
      frame,
      now,
      `progress:${linkId}`,
      promptTs
    ).run()) > 0;
  }
  async expiredProgress(now, limit, ttl = PLACEHOLDER_TTL_MS) {
    return resultRows(await this.statement(
      `SELECT * FROM relay_placeholder WHERE connection_id = ? AND last_seen_at <= ? AND message_id IS NOT NULL
       ORDER BY last_seen_at, link_id, prompt_ts LIMIT ?`,
      now - ttl,
      limit
    ).all());
  }
  async prune(now = this.clock()) {
    const trimmed = await this.trimQueue(now);
    await this.trimSeen(now);
    await this.trimRates(now);
    await this.pruneLocks(now);
    return trimmed;
  }
  async maintenance(owner, now = this.clock()) {
    const [binds, , , pending] = await this.db.batch([
      this.statement(
        `UPDATE relay_link SET bind_pending = 0, updated_at = ?3 WHERE connection_id = ?1
         AND bind_pending = 1 AND chat_jid IS NULL AND bind_expires_at <= ?3 AND ${CURRENT_SWEEP}`,
        owner,
        now
      ),
      this.statement(
        `DELETE FROM relay_placeholder WHERE connection_id = ?1 AND message_id IS NULL AND closed_at <= ?4
         AND ${CURRENT_SWEEP}`,
        owner,
        now,
        now - PLACEHOLDER_QUIET_MS
      ),
      this.statement(
        `UPDATE relay_queue SET notified = 0 WHERE connection_id = ?1 AND notified IN (0, 2)
         AND notified = 2 AND ${CURRENT_SWEEP}`,
        owner,
        now
      ),
      this.statement(
        `SELECT link_id, chat_jid, auto_wake, attempts FROM (
           SELECT l.link_id, l.chat_jid, l.auto_wake, COALESCE(w.wake_attempts, 0) AS attempts, q.message_ts
           FROM relay_queue q JOIN relay_link l USING (connection_id, link_id)
           LEFT JOIN relay_wake w USING (connection_id, link_id)
           WHERE q.connection_id = ?1 AND q.chat_jid = l.chat_jid AND q.notified IN (0, 2)
             AND q.notified = 0 AND q.message_ts < ?4
             AND (l.auto_wake = 0 OR w.last_wake_at IS NULL OR w.last_wake_at <= ?5) AND ${CURRENT_SWEEP}
           ORDER BY q.message_ts LIMIT 100
         ) GROUP BY link_id ORDER BY MIN(message_ts), link_id LIMIT 3`,
        owner,
        now,
        Math.floor(now / 1e3) - STALE_QUEUE_SEC,
        now - WAKE_THROTTLE_MS
      )
    ]);
    return { bindsExpired: changes(binds), pending: resultRows(pending) };
  }
  async attemptRetry(linkId, chat, now = this.clock()) {
    const result = firstRow(await this.statement(
      `INSERT INTO relay_wake (connection_id, link_id, last_wake_at, wake_attempts, updated_at)
       SELECT ?1, ?2, ?5, 1, ?5 FROM relay_link l
       WHERE l.connection_id = ?1 AND l.link_id = ?2 AND l.chat_jid = ?3 AND l.auto_wake = 1
       AND EXISTS (SELECT 1 FROM relay_queue WHERE connection_id = ?1 AND link_id = ?2
         AND chat_jid = ?3 AND notified = 0 AND message_ts < ?4)
       ON CONFLICT (connection_id, link_id) DO UPDATE SET last_wake_at = excluded.last_wake_at,
         wake_attempts = relay_wake.wake_attempts + 1, updated_at = excluded.updated_at
       WHERE relay_wake.wake_attempts < ?7 AND relay_wake.last_wake_at <= ?6 RETURNING wake_attempts`,
      linkId,
      chat,
      Math.floor(now / 1e3) - STALE_QUEUE_SEC,
      now,
      now - WAKE_THROTTLE_MS,
      WAKE_MAX_ATTEMPTS
    ).all());
    return result?.wake_attempts ?? null;
  }
  async claimNotice(linkId, chat, owner, now = this.clock()) {
    const rows = await this.statement(
      `UPDATE relay_queue SET notified = 2 WHERE connection_id = ?1 AND link_id = ?4 AND ${CURRENT_SWEEP}
       AND seq IN (SELECT q.seq FROM relay_queue q JOIN relay_link l USING (connection_id, link_id)
         WHERE q.connection_id = ?1 AND q.link_id = ?4 AND q.chat_jid = ?5 AND l.chat_jid = ?5
           AND q.notified = 0 AND q.message_ts < ?6 ORDER BY q.seq LIMIT 50)
       RETURNING seq`,
      owner,
      now,
      linkId,
      chat,
      Math.floor(now / 1e3) - STALE_QUEUE_SEC
    ).all();
    return resultRows(rows).map(({ seq }) => seq);
  }
  async finishNotice(linkId, seqs, sent, owner) {
    if (!seqs.length) return;
    await this.db.batch([
      this.statement(
        `UPDATE relay_queue SET notified = ?6 WHERE connection_id = ?1 AND link_id = ?4 AND notified = 2
         AND ${CURRENT_SWEEP} AND seq IN (SELECT value FROM json_each(?5))`,
        owner,
        this.clock(),
        linkId,
        JSON.stringify(seqs),
        sent ? 1 : 0
      ),
      this.statement(
        `UPDATE relay_wake SET wake_attempts = 0 WHERE connection_id = ?1 AND link_id = ?2
         AND wake_attempts > 0 AND ?3 = 1 AND changes() > 0
         AND NOT EXISTS (SELECT 1 FROM relay_queue q JOIN relay_link l USING (connection_id, link_id)
           WHERE q.connection_id = ?1 AND q.link_id = ?2 AND q.chat_jid = l.chat_jid AND q.notified <> 1)`,
        linkId,
        sent ? 1 : 0
      )
    ]);
  }
  async albumMetas(linkId, chatJid) {
    const found = await this.statement(
      `SELECT seq, media_meta FROM relay_queue
       WHERE connection_id = ? AND link_id = ? AND chat_jid = ? AND media_meta IS NOT NULL
       ORDER BY seq ASC`,
      linkId,
      chatJid
    ).all();
    const metas = [];
    for (const row of resultRows(found)) {
      const meta = parseAlbumMediaMeta(row.media_meta);
      if (meta) metas.push({ seq: row.seq, meta });
    }
    return metas;
  }
  async findAlbumByGroupId(linkId, chatJid, groupId) {
    for (const { seq, meta } of await this.albumMetas(linkId, chatJid)) {
      if (meta.group_id === groupId) return { seq, meta };
    }
    return null;
  }
  async firstOpenAlbumSeq(linkId, chatJid, now = this.clock()) {
    for (const { seq, meta } of await this.albumMetas(linkId, chatJid)) {
      if (now < meta.ready_at_ms) return seq;
    }
    return null;
  }
  async appendAlbumItem(linkId, chatJid, groupId, item, nowMs = this.clock()) {
    return changes(await this.statement(
      `UPDATE relay_queue
       SET media_meta = json_set(
         media_meta,
         '$.album.items',
         json_insert(
           json_extract(media_meta, '$.album.items'),
           '$[' || json_array_length(json_extract(media_meta, '$.album.items')) || ']',
           json(?2)
         )
       )
       WHERE connection_id = ?1 AND link_id = ?3 AND chat_jid = ?4
         AND json_extract(media_meta, '$.album.group_id') = ?5
         AND json_extract(media_meta, '$.album.ready_at_ms') > ?6`,
      JSON.stringify(item),
      linkId,
      chatJid,
      groupId,
      nowMs
    ).run()) > 0;
  }
  async setQueueMediaMeta(seq, meta) {
    await this.statement(
      `UPDATE relay_queue SET media_meta = ?2 WHERE connection_id = ?1 AND seq = ?3`,
      meta,
      seq
    ).run();
  }
  async byMessageId(id, linkId) {
    return firstRow(await this.statement(
      `SELECT q.* FROM relay_queue q JOIN relay_link l USING (connection_id, link_id)
       WHERE q.connection_id = ? AND q.link_id = ? AND q.wa_message_id = ? AND q.chat_jid = l.chat_jid
       ORDER BY q.seq DESC LIMIT 1`,
      linkId,
      id
    ).all());
  }
  async byMessageIdIn(id, linkIds) {
    if (!linkIds.length) return null;
    return firstRow(await this.statement(
      `SELECT q.* FROM relay_queue q JOIN relay_link l USING (connection_id, link_id)
       WHERE q.connection_id = ?1 AND q.link_id IN (SELECT value FROM json_each(?3))
         AND q.wa_message_id = ?2 AND q.chat_jid = l.chat_jid
       ORDER BY q.seq DESC LIMIT 1`,
      id,
      JSON.stringify(linkIds)
    ).all());
  }
  async queueMediaIn(id, linkIds) {
    if (!linkIds.length) return null;
    return firstRow(await this.statement(
      `SELECT q.media_mime, q.media_meta FROM relay_queue q JOIN relay_link l USING (connection_id, link_id)
       WHERE q.connection_id = ?1 AND q.link_id IN (SELECT value FROM json_each(?3))
         AND q.wa_message_id = ?2 AND q.chat_jid = l.chat_jid AND q.media_meta IS NOT NULL
       ORDER BY q.seq DESC LIMIT 1`,
      id,
      JSON.stringify(linkIds)
    ).all());
  }
  async feedBindCursors(hash, now = this.clock()) {
    const rows = resultRows(await this.statement(
      `SELECT b.link_id, b.bind_cursor FROM relay_bind b
       JOIN relay_link l ON l.connection_id = b.connection_id AND l.link_id = b.link_id
       WHERE b.connection_id = ?1 AND l.bearer_hash = ?2 AND b.bound_at > ?3`,
      hash,
      now - BIND_CURSOR_GRACE_MS
    ).all());
    return new Map(rows.map((row) => [row.link_id, row.bind_cursor]));
  }
  async beginFeedPoll(hash, primary, now = this.clock()) {
    return firstRow(await this.statement(
      `INSERT INTO relay_poll (connection_id, link_id, poll_gen, last_poll_at)
       SELECT ?1, link_id, 1, ?4 FROM (
         SELECT link_id FROM relay_link WHERE connection_id = ?1 AND bearer_hash = ?2
         ORDER BY link_id = ?3 DESC, link_id LIMIT 1
       ) WHERE 1
       ON CONFLICT (connection_id, link_id) DO UPDATE SET poll_gen = relay_poll.poll_gen + 1, last_poll_at = ?4
       RETURNING link_id, poll_gen,
         (SELECT bind_cursor FROM relay_bind b WHERE b.connection_id = ?1
           AND b.link_id = relay_poll.link_id AND b.bound_at > ?5) AS bind_cursor,
         COALESCE((SELECT MAX(q.seq) FROM relay_queue q JOIN relay_link l USING (connection_id, link_id)
           WHERE q.connection_id = ?1 AND l.bearer_hash = ?2 AND q.chat_jid = l.chat_jid), 0) AS head`,
      hash,
      primary,
      now,
      now - BIND_CURSOR_GRACE_MS
    ).all());
  }
  async finishFeedPoll(linkId, generation, hash, bindCursor, seqs) {
    const args = [linkId, generation, hash];
    const current = this.statement(CURRENT_POLL, ...args);
    if (!seqs.length) return Boolean(firstRow(await current.all()));
    const [confirmed] = await this.db.batch([
      current,
      this.statement(
        `UPDATE relay_queue SET notified = 1 WHERE connection_id = ?1 AND link_id = ?2 AND notified <> 1
         AND EXISTS (${CURRENT_POLL}) AND seq IN (SELECT value FROM json_each(?5))
         AND chat_jid = (SELECT chat_jid FROM relay_link WHERE connection_id = ?1 AND link_id = ?2)`,
        ...args,
        JSON.stringify(seqs)
      ),
      this.statement(
        `UPDATE relay_bind SET bind_cursor = NULL WHERE connection_id = ?1 AND link_id = ?2
         AND bind_cursor = ?5 AND EXISTS (${CURRENT_POLL})`,
        ...args,
        bindCursor
      ),
      this.statement(
        `UPDATE relay_wake SET wake_attempts = 0 WHERE connection_id = ?1 AND link_id = ?2
         AND wake_attempts > 0 AND EXISTS (${CURRENT_POLL})`,
        ...args
      )
    ]);
    return resultRows(confirmed).length > 0;
  }
  async finishFeedPollFeed(linkId, generation, hash, rows, bindCursors) {
    const current = this.statement(CURRENT_POLL, linkId, generation, hash);
    if (!rows.length) return Boolean(firstRow(await current.all()));
    const seqs = rows.map(({ seq }) => seq);
    const lastSeq = seqs[seqs.length - 1];
    const clearLinks = [...bindCursors.entries()].filter(([, cursor]) => cursor !== null && lastSeq >= cursor).map(([id]) => id);
    const [confirmed] = await this.db.batch([
      current,
      this.statement(
        `UPDATE relay_queue SET notified = 1 WHERE connection_id = ?1 AND notified <> 1
         AND EXISTS (${CURRENT_POLL}) AND seq IN (SELECT value FROM json_each(?5))
         AND chat_jid = (SELECT chat_jid FROM relay_link l2
           WHERE l2.connection_id = ?1 AND l2.link_id = relay_queue.link_id)`,
        linkId,
        generation,
        hash,
        JSON.stringify(seqs)
      ),
      this.statement(
        `UPDATE relay_bind SET bind_cursor = NULL WHERE connection_id = ?1
         AND bind_cursor IS NOT NULL AND EXISTS (${CURRENT_POLL})
         AND link_id IN (SELECT value FROM json_each(?5))`,
        linkId,
        generation,
        hash,
        JSON.stringify(clearLinks)
      ),
      this.statement(
        `UPDATE relay_wake SET wake_attempts = 0 WHERE connection_id = ?1
         AND wake_attempts > 0 AND EXISTS (${CURRENT_POLL})
         AND link_id IN (SELECT DISTINCT link_id FROM relay_queue
           WHERE connection_id = ?1 AND seq IN (SELECT value FROM json_each(?5)))`,
        linkId,
        generation,
        hash,
        JSON.stringify(seqs)
      )
    ]);
    return resultRows(confirmed).length > 0;
  }
  async readFeed(hash, primary, limit, timeout, offset, signal, albumGate = false) {
    if (signal.aborted) return { kind: "aborted" };
    if (albumGate) return this.readAlbumFeed(hash, primary, limit, timeout, offset, signal);
    const now = this.clock();
    const poll = await this.beginFeedPoll(hash, primary, now);
    if (!poll) return { kind: "unauthorized" };
    const links = await this.findFeedLinks(hash, primary);
    if (!links.length) return { kind: "replaced" };
    const binds = await this.feedBindCursors(hash, now);
    const fallback = offset === null || offset > poll.head ? poll.head : Math.max(0, offset);
    const cursors = /* @__PURE__ */ new Map();
    const bindCursors = /* @__PURE__ */ new Map();
    for (const link of links) {
      const bindCursor = binds.get(link.link_id) ?? null;
      bindCursors.set(link.link_id, bindCursor);
      cursors.set(link.link_id, bindCursor ?? fallback);
    }
    const cap = Number.isFinite(limit) && limit >= 1 ? Math.min(100, Math.floor(limit)) : 50;
    const deadline = this.clock() + Math.min(Math.max(timeout || 0, 0) * 1e3, POLL_HOLD_MS);
    const starts = JSON.stringify(links.map((link) => ({
      linkId: link.link_id,
      after: cursors.get(link.link_id)
    })));
    const tick = /* @__PURE__ */ __name(() => this.statement(
      `SELECT q.* FROM relay_poll p
       JOIN relay_link l ON l.connection_id = p.connection_id AND l.link_id = p.link_id
       JOIN json_each(?5) s
       LEFT JOIN relay_link fl ON fl.connection_id = p.connection_id
         AND fl.link_id = json_extract(s.value, '$.linkId') AND fl.bearer_hash = ?4
       LEFT JOIN relay_queue q ON q.connection_id = fl.connection_id AND q.link_id = fl.link_id
         AND q.chat_jid = fl.chat_jid AND q.seq > json_extract(s.value, '$.after')
       WHERE p.connection_id = ?1 AND p.link_id = ?2 AND p.poll_gen = ?3 AND l.bearer_hash = ?4
       ORDER BY q.seq IS NULL, q.seq LIMIT ?6`,
      poll.link_id,
      poll.poll_gen,
      hash,
      starts,
      cap
    ), "tick");
    const emptyNext = links.length === 1 ? cursors.get(links[0].link_id) ?? fallback : fallback;
    while (!signal.aborted) {
      const rows = resultRows(await tick().all());
      if (signal.aborted) break;
      if (!rows.length) return { kind: "replaced" };
      const messages = rows.filter((row) => row.seq !== null);
      if (messages.length) {
        const delivered = await this.finishFeedPollFeed(poll.link_id, poll.poll_gen, hash, messages, bindCursors);
        if (!delivered) return { kind: "replaced" };
        return { kind: "ok", rows: messages, nextOffset: messages[messages.length - 1].seq };
      }
      const remaining = deadline - this.clock();
      if (remaining <= 0) return { kind: "ok", rows: [], nextOffset: emptyNext };
      await wait(Math.min(remaining, POLL_TICK_MS), signal);
    }
    return { kind: "aborted" };
  }
  async readAlbumFeed(hash, primary, limit, timeout, offset, signal) {
    const poll = await this.beginFeedPoll(hash, primary);
    if (!poll) return { kind: "unauthorized" };
    let cursor = poll.bind_cursor ?? (offset === null || offset > poll.head ? poll.head : Math.max(0, offset));
    const cap = Number.isFinite(limit) && limit >= 1 ? Math.min(100, Math.floor(limit)) : 50;
    const deadline = this.clock() + Math.min(Math.max(timeout || 0, 0) * 1e3, POLL_HOLD_MS);
    let barrier = null;
    const buildTick = /* @__PURE__ */ __name((cursorParam, barrierParam) => this.statement(
      `SELECT q.* FROM relay_poll p JOIN relay_link l USING (connection_id, link_id)
       LEFT JOIN relay_queue q ON q.connection_id = l.connection_id AND q.link_id = l.link_id
         AND q.chat_jid = l.chat_jid AND q.seq > ?5 ${barrierParam === null ? "" : "AND q.seq < ?7"}
       WHERE p.connection_id = ?1 AND p.link_id = ?2 AND p.poll_gen = ?3 AND l.bearer_hash = ?4
       ORDER BY q.seq LIMIT ?6`,
      poll.link_id,
      poll.poll_gen,
      hash,
      cursorParam,
      cap,
      ...barrierParam === null ? [] : [barrierParam]
    ), "buildTick");
    while (!signal.aborted) {
      const link = await this.findFeed(hash, primary);
      barrier = null;
      if (link?.chat_jid) {
        barrier = await this.firstOpenAlbumSeq(link.link_id, link.chat_jid, this.clock());
        if (barrier !== null && cursor >= barrier) cursor = barrier - 1;
      }
      const rows = resultRows(await buildTick(cursor, barrier).all());
      if (signal.aborted) break;
      if (!rows.length && barrier === null) return { kind: "replaced" };
      const messages = rows.filter((row) => row.seq !== null);
      if (messages.length) {
        const delivered = await this.finishFeedPoll(poll.link_id, poll.poll_gen, hash, poll.bind_cursor, messages.map(({ seq }) => seq));
        if (!delivered) return { kind: "replaced" };
        return { kind: "ok", rows: messages, nextOffset: messages[messages.length - 1].seq };
      }
      const remaining = deadline - this.clock();
      if (remaining <= 0) return { kind: "ok", rows: [], nextOffset: cursor };
      await wait(Math.min(remaining, POLL_TICK_MS), signal);
    }
    return { kind: "aborted" };
  }
};

// ../shared/src/auth.ts
function secretEquals(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
__name(secretEquals, "secretEquals");
function authorizeSweep(req, env) {
  const secret = env.SWEEP_SECRET?.trim();
  if (!secret) return false;
  const header = req.headers.get("authorization");
  if (!header?.startsWith("Bearer ")) return false;
  return secretEquals(header.slice("Bearer ".length).trim(), secret);
}
__name(authorizeSweep, "authorizeSweep");
async function sha256Hex(value) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
}
__name(sha256Hex, "sha256Hex");
function randomHex(bytes) {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return Array.from(buf, (b) => b.toString(16).padStart(2, "0")).join("");
}
__name(randomHex, "randomHex");

// src/inbound-queue.ts
function parseSlackCommand(text) {
  const trimmed = text.trim();
  if (!trimmed.startsWith("!") || /^!\s/.test(trimmed)) return null;
  const lower = trimmed.toLowerCase();
  if (lower === "!wake") return { action: "wake" };
  if (lower === "!sleep") return { action: "sleep" };
  if (lower === "!link") return { action: "link" };
  if (lower === "!autowake" || lower === "!auto-wake") return { action: "auto_wake" };
  if (lower === "!autowake on" || lower === "!auto-wake on") return { action: "auto_wake", enabled: true };
  if (lower === "!autowake off" || lower === "!auto-wake off") return { action: "auto_wake", enabled: false };
  if (trimmed === "!") return { action: "unknown", text: trimmed };
  return { action: "passthrough", text: `/${trimmed.slice(1)}` };
}
__name(parseSlackCommand, "parseSlackCommand");

// src/slack.ts
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
__name(sleep, "sleep");
var TEXT_LIMIT = 39e3;
function truncateSlackText(text) {
  return text.length <= TEXT_LIMIT ? text : text.slice(0, TEXT_LIMIT - 3) + "...";
}
__name(truncateSlackText, "truncateSlackText");
async function callSlack(token, method, body, maxRetries = 2) {
  for (let attempt = 0; ; attempt++) {
    let res;
    try {
      res = await fetch(`https://slack.com/api/${method}`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": "application/json; charset=utf-8"
        },
        body: JSON.stringify(body)
      });
    } catch {
      if (attempt >= maxRetries) return { ok: false, status: 0, error: "network_error" };
      await sleep(1e3 * (attempt + 1));
      continue;
    }
    const header = res.headers.get("retry-after");
    const retryAfter = header === null || header === "" || Number.isNaN(Number(header)) ? void 0 : Number(header);
    const data = await res.json().catch(() => ({}));
    if (res.status === 429 && attempt < maxRetries) {
      await sleep(Math.min(Math.max(retryAfter ?? 1, 0), 30) * 1e3);
      continue;
    }
    return {
      ok: res.ok && data.ok === true,
      status: res.status,
      data,
      error: typeof data.error === "string" ? data.error : void 0,
      retryAfter: retryAfter ?? (res.status === 429 ? 1 : void 0)
    };
  }
}
__name(callSlack, "callSlack");
async function callSlackForm(token, method, body) {
  const response = await fetch(`https://slack.com/api/${method}`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/x-www-form-urlencoded"
    },
    body: new URLSearchParams(body),
    signal: AbortSignal.timeout(15e3)
  }).catch(() => null);
  if (!response) return { ok: false, status: 0, error: "network_error" };
  const data = await response.json().catch(() => ({}));
  return {
    ok: response.ok && data.ok === true,
    status: response.status,
    data,
    error: typeof data.error === "string" ? data.error : void 0
  };
}
__name(callSlackForm, "callSlackForm");
async function authTest(token) {
  const r = await callSlack(token, "auth.test", {});
  if (!r.ok) return null;
  const d = r.data ?? {};
  const botId = typeof d.bot_id === "string" ? d.bot_id : "";
  if (!botId) return null;
  return {
    botId,
    userId: typeof d.user_id === "string" ? d.user_id : "",
    username: typeof d.user === "string" ? d.user : "",
    teamId: typeof d.team_id === "string" ? d.team_id : "",
    teamName: typeof d.team === "string" ? d.team : "",
    teamUrl: typeof d.url === "string" ? d.url : ""
  };
}
__name(authTest, "authTest");
async function postMessage(token, channel, text, options = {}) {
  const body = {
    channel,
    text: truncateSlackText(text)
  };
  if (options.threadTs) body.thread_ts = options.threadTs;
  if (options.blocks?.length) body.blocks = options.blocks;
  return callSlack(token, "chat.postMessage", body);
}
__name(postMessage, "postMessage");
async function updateMessage(token, channel, ts, text, options = {}) {
  const body = {
    channel,
    ts,
    text: truncateSlackText(text)
  };
  if (options.blocks?.length) body.blocks = options.blocks;
  return callSlack(token, "chat.update", body);
}
__name(updateMessage, "updateMessage");
async function deleteMessage(token, channel, ts) {
  return callSlack(token, "chat.delete", { channel, ts });
}
__name(deleteMessage, "deleteMessage");

// src/media.ts
var MAX_BYTES = 20 * 1024 * 1024;
function asFiles(value) {
  if (Array.isArray(value)) return value.filter((f) => Boolean(f) && typeof f === "object");
  if (value && typeof value === "object") return [value];
  return [];
}
__name(asFiles, "asFiles");
function slackMedia(files, maxBytes = MAX_BYTES) {
  const list = asFiles(files);
  const lines = [];
  let primary;
  const attachments = [];
  for (const file of list) {
    const name = file.name ?? file.title ?? null;
    const mime = file.mimetype ?? "application/octet-stream";
    const label = list.length > 1 && name ? `${name}: ` : "";
    if (file.mode === "external") lines.push(`${label}attachment unavailable: external file`);
    else if (typeof file.size === "number" && file.size > maxBytes) lines.push(`${label}attachment too large`);
    else if (!file.id) lines.push(`${label}attachment unavailable: missing file id`);
    else if (!primary) {
      primary = { name, mime, meta: { file_id: file.id, mode: file.mode ?? null, file_access: file.file_access ?? null } };
    } else {
      attachments.push({ file_id: file.id, mime, name });
      lines.push(`[${name ?? "file"} ${mime}]`);
    }
  }
  if (primary && attachments.length) primary.meta.attachments = attachments;
  return {
    mediaMime: primary?.mime ?? null,
    mediaName: primary?.name ?? null,
    mediaMeta: primary ? JSON.stringify(primary.meta) : null,
    mediaVoice: false,
    lines
  };
}
__name(slackMedia, "slackMedia");
function readSlackMediaMeta(raw) {
  try {
    const meta = JSON.parse(raw ?? "null");
    return typeof meta?.file_id === "string" ? meta : null;
  } catch {
    return null;
  }
}
__name(readSlackMediaMeta, "readSlackMediaMeta");

// src/render.ts
var escapeSlack = /* @__PURE__ */ __name((s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"), "escapeSlack");
function waToSlackMrkdwn(md) {
  return escapeSlack(md).replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, "<$2|$1>").replace(/^#{1,6}\s+(.+)$/gm, "*$1*").replace(/^&gt;\s?/gm, "> ");
}
__name(waToSlackMrkdwn, "waToSlackMrkdwn");
function withAgentMark(text) {
  if (text.includes("\u2728")) return text;
  const first = [...text][0] ?? "";
  if (first !== "`" && /[\u{2190}-\u{2BFF}\u{1F000}-\u{1FAFF}]/u.test(first)) return text;
  return text.startsWith("`") ? "`\u2728 " + text.slice(1) : "\u2728 " + text;
}
__name(withAgentMark, "withAgentMark");

// src/slack-session.ts
var PROGRESS_LEASE_MS = 45e3;
var SWEEP_BUDGET_MS = 16e3;
var SECTION_LIMIT = 3e3;
var HELP_LINE = "Commands: !wake, !sleep, !autowake on|off, !link, plus any OpenCode command with ! (e.g. !new, !sessions, !use <id>, !models, !model <args>, !stop, !status); other !cmd queues as /cmd.";
var PERM_EMOJI = { allow: "\u{1F44D}", deny: "\u{1F44E}" };
var EMPTY_METRICS = {
  signature_failures: 0,
  url_verifications: 0,
  last_event_at: null,
  last_verification_at: null,
  last_interaction_at: null,
  last_signature_failure_at: null
};
function json(data, status = 200) {
  const init = typeof status === "number" ? { status } : { status: status.status ?? 200, headers: status.headers };
  return Response.json(data, init);
}
__name(json, "json");
function agentError(status, code, message, details, headers) {
  return Response.json(
    {
      error: {
        message: `(#${code}) ${message}`,
        type: "OAuthException",
        code,
        ...details ? { error_data: { messaging_product: "whatsapp", details } } : {},
        fbtrace_id: "sl-relay"
      }
    },
    { status, headers }
  );
}
__name(agentError, "agentError");
function parseUserParticipant(value) {
  if (typeof value !== "string") return null;
  const match = /^user:([A-Za-z0-9_-]+)$/.exec(value);
  return match ? match[1] : null;
}
__name(parseUserParticipant, "parseUserParticipant");
function isDmChannel(channel) {
  return channel.startsWith("D");
}
__name(isDmChannel, "isDmChannel");
function eventThreadKey(channel, threadTs, ts) {
  const root = typeof threadTs === "string" && threadTs ? threadTs : null;
  return isDmChannel(channel) ? root : root ?? ts;
}
__name(eventThreadKey, "eventThreadKey");
function interactionThreadKey(channel, messageTs, messageThreadTs) {
  const root = typeof messageThreadTs === "string" && messageThreadTs ? messageThreadTs : null;
  if (isDmChannel(channel)) return root;
  return root ?? (messageTs || null);
}
__name(interactionThreadKey, "interactionThreadKey");
function powerFailureText(result) {
  const err = result.body.edge?.error ?? result.body.error;
  switch (err) {
    case "wake_throttled":
      return "A start was requested recently \u2014 hold on a moment.";
    case "github_not_connected":
    case "token_revoked":
      return "Connect GitHub in the dashboard, then try again.";
    case "billing_or_permission":
      return "GitHub denied the request. Check Codespaces access and billing.";
    case "codespace_deleted":
      return "This Codespace was deleted. Recreate it from the dashboard.";
    case "github_start_conflict":
      return "The Codespace is already starting \u2014 give it a moment.";
    case "link_not_active":
      return "The Slack link is still being confirmed. Try again in a moment.";
    case "power_not_configured":
      return "Power commands aren't configured for this relay.";
    default:
      return "Couldn't start the workspace. Check the dashboard.";
  }
}
__name(powerFailureText, "powerFailureText");
async function edgePower(env, action, requestId, linkId, enabled, timeout = 15e3) {
  const url = env.WA_POWER_URL;
  const target = linkId ?? env.LINK_ID;
  if (!url || !target) return { status: 501, body: { ok: false, action, error: "power_not_configured" } };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        authorization: `Bearer ${env.BEARER_TOKEN}`,
        "content-type": "application/json",
        "x-power-request-id": requestId
      },
      body: JSON.stringify({
        action,
        connection_id: env.CONNECTION_ID || void 0,
        link_id: target,
        ...enabled === void 0 ? {} : { enabled }
      }),
      signal: controller.signal
    });
    const edge = await response.json().catch(() => ({}));
    return { status: response.status, body: { ok: response.ok, action, edge } };
  } catch {
    return {
      status: 502,
      body: { ok: false, action, error: controller.signal.aborted ? "edge_timeout" : "edge_unavailable" }
    };
  } finally {
    clearTimeout(timer);
  }
}
__name(edgePower, "edgePower");
function wait2(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
__name(wait2, "wait");
function truncateSection(text) {
  return text.length <= SECTION_LIMIT ? text : text.slice(0, SECTION_LIMIT - 3) + "...";
}
__name(truncateSection, "truncateSection");
function progressBlocks(text) {
  return [
    { type: "section", text: { type: "mrkdwn", text: truncateSection(text) } },
    {
      type: "actions",
      elements: [{
        type: "button",
        text: { type: "plain_text", text: "Stop" },
        style: "danger",
        action_id: "oc_ctl_stop",
        value: "stop"
      }]
    }
  ];
}
__name(progressBlocks, "progressBlocks");
function controlBlocks(text) {
  const btn = /* @__PURE__ */ __name((label, value, style) => ({
    type: "button",
    text: { type: "plain_text", text: label },
    ...style ? { style } : {},
    action_id: `oc_ctl_${value}`,
    value
  }), "btn");
  return [
    { type: "section", text: { type: "mrkdwn", text: truncateSection(text) } },
    {
      type: "actions",
      elements: [
        btn("Stop", "stop", "danger"),
        btn("New session", "new"),
        btn("Workspaces", "workspaces"),
        btn("Status", "status"),
        btn("Wake", "wake")
      ]
    }
  ];
}
__name(controlBlocks, "controlBlocks");
function permissionBlocks(text, requestId) {
  return [
    { type: "section", text: { type: "mrkdwn", text: truncateSection(text) } },
    {
      type: "actions",
      elements: [
        {
          type: "button",
          text: { type: "plain_text", text: "Allow" },
          style: "primary",
          action_id: "oc_perm_allow",
          value: `${requestId}:allow`
        },
        {
          type: "button",
          text: { type: "plain_text", text: "Deny" },
          style: "danger",
          action_id: "oc_perm_deny",
          value: `${requestId}:deny`
        }
      ]
    }
  ];
}
__name(permissionBlocks, "permissionBlocks");
function cardTextBlocks(text) {
  return [{ type: "section", text: { type: "mrkdwn", text: truncateSection(text) } }];
}
__name(cardTextBlocks, "cardTextBlocks");
async function metricsGet(store) {
  const rows = await store.db.prepare("SELECT value FROM relay_meta WHERE connection_id = ? AND key = 'metrics'").bind(store.connectionId).all();
  try {
    return { ...EMPTY_METRICS, ...JSON.parse(rows.results?.[0]?.value ?? "{}") };
  } catch {
    return { ...EMPTY_METRICS };
  }
}
__name(metricsGet, "metricsGet");
async function metricsSet(store, next) {
  await store.db.prepare(
    "INSERT INTO relay_meta (connection_id, key, value) VALUES (?, 'metrics', ?) ON CONFLICT(connection_id, key) DO UPDATE SET value = excluded.value"
  ).bind(store.connectionId, JSON.stringify(next)).run();
}
__name(metricsSet, "metricsSet");
async function metricsTouch(store, field, increment = false) {
  const m = await metricsGet(store);
  if (increment) {
    m[field] = Number(m[field] ?? 0) + 1;
  } else {
    m[field] = (/* @__PURE__ */ new Date()).toISOString();
  }
  await metricsSet(store, m);
}
__name(metricsTouch, "metricsTouch");
async function eventIdentityGet(store) {
  const rows = await store.db.prepare("SELECT value FROM relay_meta WHERE connection_id = ? AND key = 'event_identity'").bind(store.connectionId).all();
  try {
    return JSON.parse(rows.results?.[0]?.value ?? "{}");
  } catch {
    return {};
  }
}
__name(eventIdentityGet, "eventIdentityGet");
async function eventIdentitySet(store, next) {
  await store.db.prepare(
    "INSERT INTO relay_meta (connection_id, key, value) VALUES (?, 'event_identity', ?) ON CONFLICT(connection_id, key) DO UPDATE SET value = excluded.value"
  ).bind(store.connectionId, JSON.stringify(next)).run();
}
__name(eventIdentitySet, "eventIdentitySet");
function slackQueueRow(account, chat, row) {
  return {
    account,
    id: row.id,
    text: row.text,
    messageTs: row.ts,
    senderId: row.senderId ?? null,
    threadTs: row.threadTs ?? null,
    contextId: row.contextId ?? null,
    mediaMime: row.mediaMime ?? null,
    mediaName: row.mediaName ?? null,
    mediaMeta: row.mediaMeta ?? null,
    mediaVoice: row.mediaVoice ? 1 : 0
  };
}
__name(slackQueueRow, "slackQueueRow");
var SlackRelay = class {
  constructor(env, ctx) {
    this.env = env;
    this.ctx = ctx;
    this.store = new ProviderStore(env.RELAY_DB, env.CONNECTION_ID || env.LINK_ID || "default");
  }
  env;
  ctx;
  static {
    __name(this, "SlackRelay");
  }
  store;
  links() {
    return this.store.listLinks();
  }
  async primaryLink() {
    let links = await this.links();
    if (!links.length) {
      await this.initialLink();
      links = await this.links();
    }
    return links.find((link) => link.link_id === this.env.LINK_ID) ?? links[0] ?? null;
  }
  async initialLink() {
    const id = this.env.LINK_ID?.trim();
    if (id && this.env.BEARER_TOKEN) {
      await this.store.initializeLink(id, await sha256Hex(this.env.BEARER_TOKEN));
    }
  }
  async feedLinks(presented) {
    if (!presented) return null;
    const hash = await sha256Hex(presented);
    const primary = this.env.LINK_ID ?? "";
    let links = await this.store.findFeedLinks(hash, primary);
    if (!links.length && secretEquals(presented, this.env.BEARER_TOKEN)) {
      await this.initialLink();
      links = await this.store.findFeedLinks(hash, primary);
    }
    return links.length ? links : null;
  }
  async ensureBot() {
    const tokenHash = await sha256Hex(this.env.SLACK_BOT_TOKEN);
    const cached = await this.store.botIdentity();
    if (cached?.tokenHash === tokenHash) return cached;
    const fresh = await authTest(this.env.SLACK_BOT_TOKEN);
    if (fresh) await this.store.saveBot({ ...fresh, tokenHash }, tokenHash);
    return fresh;
  }
  permTtlMs() {
    const parsed = Number(this.env.PERM_TTL_MS);
    return parsed > 0 ? parsed : PERM_TTL_MS;
  }
  coalesceMs() {
    const parsed = Number(this.env.EDIT_COALESCE_MS);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : EDIT_COALESCE_MS;
  }
  placeholderTtlMs() {
    const parsed = Number(this.env.PLACEHOLDER_TTL_MS);
    return parsed > 0 ? parsed : PLACEHOLDER_TTL_MS;
  }
  /** POST /webhook — Slack event. Verify (front) → dedupe → allowlist → queue. */
  async ingest(body) {
    if (!body || typeof body !== "object" || body.type !== "event_callback") {
      return json({ ok: true });
    }
    const eventId = typeof body.event_id === "string" ? body.event_id : "";
    if (!eventId) return json({ ok: true, ignored: "missing_event_id" });
    const duplicate = /* @__PURE__ */ __name(() => json({ ok: true, duplicate: true }), "duplicate");
    const ev = body.event;
    if (!ev || typeof ev !== "object") {
      if (!await this.store.claimSeen(eventId)) return duplicate();
      return json({ ok: true, ignored: "missing_event" });
    }
    const type = typeof ev.type === "string" ? ev.type : "";
    if (type !== "app_mention" && type !== "message") {
      if (!await this.store.claimSeen(eventId)) return duplicate();
      return json({ ok: true, ignored: "event_type" });
    }
    const subtype = typeof ev.subtype === "string" ? ev.subtype : "";
    if (subtype && subtype !== "thread_broadcast" && subtype !== "file_share") {
      if (!await this.store.claimSeen(eventId)) return duplicate();
      return json({ ok: true, ignored: "subtype" });
    }
    if (ev.bot_id || ev.app_id) {
      if (!await this.store.claimSeen(eventId)) return duplicate();
      return json({ ok: true, ignored: "bot" });
    }
    const userId = typeof ev.user === "string" ? ev.user : "";
    const bot = await this.ensureBot();
    if (!bot) {
      console.log(JSON.stringify({ event: "ingest.auth_failed" }));
      return json({ ok: false, error: "auth_failed" }, 503);
    }
    if (!userId || userId === bot.userId) {
      if (!await this.store.claimSeen(eventId)) return duplicate();
      return json({ ok: true, ignored: "self" });
    }
    const channel = typeof ev.channel === "string" ? ev.channel : "";
    const ts = typeof ev.ts === "string" ? ev.ts : "";
    const rawText = typeof ev.text === "string" ? ev.text : "";
    const files = Array.isArray(ev.files) ? ev.files : ev.files ? [ev.files] : [];
    if (!channel || !ts || !rawText && !files.length) {
      if (!await this.store.claimSeen(eventId)) return duplicate();
      return json({ ok: true, ignored: "missing_fields" });
    }
    const isDm = ev.channel_type === "im" || isDmChannel(channel);
    if (type === "message" && !isDm && subtype !== "thread_broadcast" && !(subtype === "file_share" && ev.thread_ts)) {
      if (!await this.store.claimSeen(eventId)) return duplicate();
      return json({ ok: true, ignored: "channel_message" });
    }
    let text = rawText;
    if (type === "app_mention" && bot.userId) {
      text = text.replace(new RegExp(`<@${bot.userId}(?:\\|[^>]+)?>`, "g"), " ");
    }
    text = text.trim();
    if (!text && !files.length) {
      if (!await this.store.claimSeen(eventId)) return duplicate();
      return json({ ok: true, ignored: "empty_text" });
    }
    await metricsTouch(this.store, "last_event_at");
    const teamId = typeof body.team_id === "string" ? body.team_id : "";
    const appId = typeof body.api_app_id === "string" ? body.api_app_id : "";
    if (teamId || appId) {
      const current = await eventIdentityGet(this.store);
      const next = { ...current, ...teamId ? { teamId } : {}, ...appId ? { appId } : {} };
      await eventIdentitySet(this.store, next);
    }
    const threadTs = eventThreadKey(channel, ev.thread_ts, ts);
    let link = (await this.links()).find((entry) => entry.chat_jid === channel) ?? null;
    let captured = false;
    if (!link) {
      const pending = (await this.links()).find(
        (l) => l.bind_pending === 1 && l.chat_jid === null && (l.bind_expires_at ?? 0) > Date.now()
      );
      if (pending) {
        const claimed = await this.store.captureChat(channel, Date.now(), userId, true);
        captured = Boolean(claimed);
        link = claimed ?? (await this.links()).find((entry) => entry.link_id === pending.link_id) ?? null;
        if (!link) {
          if (!await this.store.claimSeen(eventId)) return duplicate();
          console.log(JSON.stringify({ event: "ingest.dropped", chat: channel, event_id: eventId }));
          return json({ ok: true, dropped: "not_allowlisted" });
        }
      } else {
        if (!await this.store.claimSeen(eventId)) return duplicate();
        console.log(JSON.stringify({ event: "ingest.dropped", chat: channel, event_id: eventId }));
        const hasBoundChat = (await this.links()).some((entry) => entry.chat_jid);
        await this.sendControlCard(
          channel,
          hasBoundChat ? "This OpenCode app is linked to another chat. Unlink its workspace in the dashboard to re-link." : "No workspace is linked to this Slack app. Link a workspace in the dashboard, then send a message here.",
          threadTs
        );
        return json({ ok: true, dropped: "not_allowlisted" });
      }
    }
    const media = slackMedia(files);
    const caption = text || (media.mediaMime ? `[${media.mediaName ?? "file"} ${media.mediaMime}]` : "");
    const prompt = [caption, ...media.lines].filter(Boolean).join("\n");
    if (!prompt) {
      if (!await this.store.claimSeen(eventId)) return duplicate();
      return json({ ok: true, ignored: "empty_text" });
    }
    if (media.mediaMime === null && files.length) {
      await this.sendText(channel, "Couldn't attach that file \u2014 please re-upload it.", threadTs);
    }
    const account = bot.botId;
    const command = parseSlackCommand(text);
    const nonQueueable = Boolean(command && command.action !== "passthrough");
    const cap = Number(this.env.RATE_LIMIT_PER_MIN) || RATE_LIMIT_PER_MIN;
    const team = teamId ? { key: `team:${teamId}`, cap: Number(this.env.TEAM_RATE_LIMIT_PER_MIN) || TEAM_RATE_LIMIT_PER_MIN } : void 0;
    const row = nonQueueable ? void 0 : slackQueueRow(account, channel, {
      id: ts,
      senderId: userId,
      threadTs,
      text: command ? command.text : prompt,
      ts: Math.floor(Number(ts) || Date.now() / 1e3),
      contextId: null,
      mediaMime: media.mediaMime,
      mediaName: media.mediaName,
      mediaMeta: media.mediaMeta,
      mediaVoice: false
    });
    const accepted = await this.store.accept(eventId, link, cap, row, team);
    if (captured) {
      console.log(JSON.stringify({ event: "bind.chat_captured", chat: channel, link_id: link.link_id }));
      await this.sendControlCard(
        channel,
        "Slack connected. Send a prompt to begin; !wake / !sleep / !autowake control power.",
        threadTs
      );
    }
    if (accepted.duplicate) return duplicate();
    if (accepted.limited) {
      console.log(JSON.stringify({ event: "ingest.rate_limited", chat: channel, event_id: eventId, scope: accepted.limited }));
      return json({ ok: true, dropped: "rate_limited" });
    }
    if (command) {
      if (command.action !== "passthrough") {
        await this.handleChatCommand(link, command, channel, threadTs);
        return json({ ok: true, handled: "chat_command" });
      }
      if (accepted.queued) this.wakeOnInbound(link);
      return json({ ok: true, queued: accepted.queued, handled: "chat_command" });
    }
    if (accepted.queued) this.wakeOnInbound(link);
    return json({ ok: true, queued: accepted.queued });
  }
  wakeOnInbound(link) {
    if (link.auto_wake !== 1 || !link.chat_jid || link.bind_pending === 1) return;
    const linkId = link.link_id;
    const chat = link.chat_jid;
    const wake = this.store.claimWake(linkId).then((claimed) => {
      if (claimed) return this.autoWake(linkId, chat);
    });
    this.ctx.waitUntil(wake.catch(() => console.warn(JSON.stringify({ event: "wake.failed", link_id: linkId }))));
  }
  async autoWake(linkId, chat, retries) {
    const result = await edgePower(this.env, "wake", crypto.randomUUID(), linkId, void 0, retries === 0 ? 4e3 : 15e3);
    if (result.status >= 200 && result.status < 300) {
      const edge = result.body.edge ?? {};
      if (!edge.already) await this.sendText(chat, "Starting the workspace\u2026");
      return;
    }
    await this.sendText(chat, powerFailureText(result));
  }
  async handleChatCommand(link, command, chat, threadTs) {
    console.log(JSON.stringify({ event: "chat.command", action: command.action, link_id: link.link_id }));
    if (command.action === "unknown") {
      await this.sendText(chat, HELP_LINE, threadTs);
      return;
    }
    if (command.action === "link") {
      await this.sendText(
        chat,
        link.workspace_id ? `Linked workspace: ${link.workspace_id}. Prompts here drive that workspace; manage links in the dashboard.` : "No workspace is linked yet. Link one from the dashboard, then send !link again.",
        threadTs
      );
      return;
    }
    const requestId = crypto.randomUUID();
    const action = command.action === "auto_wake" && command.enabled !== void 0 ? "set_auto_wake" : command.action;
    const powerAction = action === "wake" || action === "sleep" || action === "auto_wake" || action === "set_auto_wake" ? action : "wake";
    const result = await edgePower(this.env, powerAction, requestId, link.link_id, command.action === "auto_wake" ? command.enabled : void 0);
    const ok = result.status >= 200 && result.status < 300;
    let reply;
    if (!ok) {
      reply = powerFailureText(result);
    } else if (action === "wake") {
      const edge = result.body.edge ?? {};
      reply = edge.already ? "The workspace is already running." : "Starting the workspace\u2026";
    } else if (action === "sleep") {
      reply = "Workspace is going to sleep.";
    } else if (action === "set_auto_wake") {
      reply = "Auto-wake updated.";
    } else if (action === "auto_wake") {
      const edge = result.body.edge ?? {};
      reply = `Auto-wake is ${edge.auto_wake ? "on" : "off"}.`;
    } else {
      reply = "Done.";
    }
    await this.sendText(chat, reply, threadTs);
  }
  async handleInteractivity(payload) {
    if (!payload || typeof payload !== "object") return json({ ok: true });
    if (payload.type !== "block_actions") return json({ ok: true, ignored: "type" });
    const actions = Array.isArray(payload.actions) ? payload.actions : [];
    const action = actions[0];
    if (!action) return json({ ok: true, ignored: "no_action" });
    const actionId = typeof action.action_id === "string" ? action.action_id : "";
    const value = typeof action.value === "string" ? action.value : "";
    const triggerId = typeof payload.trigger_id === "string" ? payload.trigger_id : "";
    const actionTs = typeof action.action_ts === "string" ? action.action_ts : typeof payload.action_ts === "string" ? payload.action_ts : "";
    const channelObj = payload.channel ?? {};
    const userObj = payload.user ?? {};
    const messageObj = payload.message ?? {};
    const container = payload.container;
    const channel = (typeof channelObj.id === "string" ? channelObj.id : container?.channel_id ?? "") || "";
    const userId = (typeof userObj.id === "string" ? userObj.id : "") || "";
    const messageTs = (typeof messageObj.ts === "string" ? messageObj.ts : container?.message_ts ?? "") || "";
    const dedupeKey = `int:${triggerId || `${channel}:${messageTs}:${actionId}:${value}`}:${actionTs}`;
    if (!await this.store.claimSeen(dedupeKey)) return json({ ok: true, duplicate: true });
    await metricsTouch(this.store, "last_interaction_at");
    const link = (await this.links()).find((l) => l.chat_jid === channel);
    if (!link) {
      console.log(JSON.stringify({ event: "interactivity.dropped", chat: channel || null }));
      return json({ ok: true, dropped: "not_allowlisted" });
    }
    if (actionId.startsWith("oc_perm")) {
      return this.handlePermissionAction(link, { value, channel, userId });
    }
    if (actionId.startsWith("oc_ctl")) {
      const messageThreadTs = typeof messageObj.thread_ts === "string" ? messageObj.thread_ts : null;
      return this.handleControlAction(link, {
        value,
        channel,
        userId,
        messageTs,
        threadTs: interactionThreadKey(channel, messageTs, messageThreadTs),
        triggerId,
        actionTs
      });
    }
    return json({ ok: true, ignored: "action" });
  }
  async handlePermissionAction(link, ctx) {
    const colon = ctx.value.lastIndexOf(":");
    if (colon <= 0) return json({ ok: true, ignored: "value" });
    const requestId = ctx.value.slice(0, colon);
    const choice = ctx.value.slice(colon + 1).toLowerCase();
    if (requestId.length > 200 || choice !== "allow" && choice !== "deny") {
      return json({ ok: true, ignored: "value" });
    }
    const entry = await this.store.permission(requestId, link.link_id);
    if (!entry || entry.expires_at <= Date.now() || entry.chat_jid !== ctx.channel) {
      if (entry && entry.expires_at <= Date.now()) {
        console.log(JSON.stringify({ event: "perm.expired", link_id: entry.link_id, request_id: entry.request_id }));
      }
      return json({ ok: true, expired: true });
    }
    const result = await this.store.resolvePermission(entry, `int:${requestId}`, PERM_EMOJI[choice], false, ctx.userId || null, entry.message_id);
    if (!result.claimed) return json({ ok: true, duplicate: true });
    const approve = choice === "allow";
    const mentionId = /^[A-Za-z0-9_-]+$/.test(ctx.userId) ? ctx.userId : "someone";
    const verdict = `${approve ? "Approved" : "Denied"} by <@${mentionId}>`;
    await updateMessage(
      this.env.SLACK_BOT_TOKEN,
      entry.chat_jid,
      entry.message_id ?? "",
      verdict,
      { blocks: cardTextBlocks(verdict) }
    );
    console.log(JSON.stringify({ event: "perm.callback", choice, link_id: link.link_id, request_id: requestId }));
    return json({ ok: true, handled: "permission_callback", choice });
  }
  async handleControlAction(link, ctx) {
    const action = ctx.value.trim().toLowerCase();
    if (action === "wake" || action === "sleep") {
      await this.handleChatCommand(link, { action }, ctx.channel, ctx.threadTs);
      await metricsTouch(this.store, "last_interaction_at");
      return json({ ok: true, handled: "control", action });
    }
    const mapped = { stop: "/stop", new: "/new", workspaces: "/workspaces", status: "/status" };
    const text = mapped[action];
    if (!text) return json({ ok: true, ignored: "action" });
    const id = `ctl-${ctx.triggerId || ctx.actionTs || `${ctx.messageTs}-${action}`}`;
    const linkId = link.link_id;
    const cap = Number(this.env.RATE_LIMIT_PER_MIN) || RATE_LIMIT_PER_MIN;
    const accepted = await this.store.accept(id, link, cap, slackQueueRow("slack", ctx.channel, { id, senderId: ctx.userId || null, threadTs: ctx.threadTs, text, ts: Math.floor(Date.now() / 1e3), contextId: null }));
    console.log(JSON.stringify({ event: "chat.command", action, link_id: linkId, via: "button" }));
    await metricsTouch(this.store, "last_interaction_at");
    return json({ ok: true, handled: "control_action", action, queued: accepted.queued });
  }
  async agentUpdates(limit, timeoutSec, offset, presented, signal) {
    if (!presented) return json({ ok: false, error: "unauthorized" }, 401);
    const hash = await sha256Hex(presented);
    const primary = this.env.LINK_ID ?? "";
    const read = await (async () => {
      const first = await this.store.readFeed(hash, primary, limit, timeoutSec, offset, signal);
      if (first.kind !== "unauthorized" || !secretEquals(presented, this.env.BEARER_TOKEN)) return first;
      await this.initialLink();
      return this.store.readFeed(hash, primary, limit, timeoutSec, offset, signal);
    })();
    if (read.kind !== "ok") {
      if (read.kind === "unauthorized") return json({ ok: false, error: "unauthorized" }, 401);
      if (read.kind === "aborted") return new Response(null, { status: 499 });
      return agentError(409, 1752041, "A newer poll replaced this one", "Run one poll at a time for each agent");
    }
    if (!read.rows.length) {
      return json({ object: "whatsapp_agent_platform", entry: [], next_offset: read.nextOffset });
    }
    const rows = read.rows;
    const from = rows[0].sender_id ?? rows[0].chat_jid;
    const feedLinks = await this.store.findFeedLinks(hash, primary);
    const shared = feedLinks.length > 1;
    return json({
      object: "whatsapp_agent_platform",
      entry: [
        {
          id: rows[0].account,
          changes: [
            {
              field: "messages",
              value: {
                messaging_product: "whatsapp",
                contacts: [{ wa_id: `user:${from}` }],
                messages: rows.map((row) => {
                  const attachments = readSlackMediaMeta(row.media_meta)?.attachments;
                  return {
                    from: `user:${row.sender_id ?? row.chat_jid}`,
                    id: row.wa_message_id,
                    timestamp: String(row.message_ts),
                    type: "text",
                    text: { body: row.text },
                    ...shared ? { linkId: row.link_id, chatJid: row.chat_jid } : {},
                    ...row.media_mime ? { media: { mime: row.media_mime, name: row.media_name, voice: row.media_voice === 1 } } : {},
                    ...attachments?.length ? { attachments: attachments.map(({ file_id, mime, name }) => ({ id: file_id, mime, name })) } : {},
                    ...row.context_id ? { context: { id: row.context_id } } : {}
                  };
                }),
                statuses: []
              }
            }
          ]
        }
      ],
      next_offset: rows[rows.length - 1].seq
    });
  }
  async agentMedia(mediaId, presented, attachmentId = null) {
    const links = await this.feedLinks(presented);
    if (!links) return json({ ok: false, error: "unauthorized" }, 401);
    const row = await this.store.queueMediaIn(mediaId, links.map((link) => link.link_id));
    if (!row) return agentError(404, 131009, "Not found", "No media for that message");
    const meta = readSlackMediaMeta(row.media_meta);
    if (!meta) return agentError(503, 131009, "attachment unavailable", "corrupt media metadata");
    const attachment = attachmentId === null ? null : meta.attachments?.find(({ file_id }) => file_id === attachmentId);
    if (attachmentId !== null && !attachment) return agentError(404, 131009, "Not found", "No attachment for that message");
    if (!attachment && meta.mode === "external") return agentError(503, 131009, "attachment unavailable", "external file");
    const info = await callSlackForm(this.env.SLACK_BOT_TOKEN, "files.info", { file: attachment?.file_id ?? meta.file_id });
    if (!info.ok) return agentError(503, 131009, "attachment unavailable", info.error ?? "files.info failed");
    const files = info.data?.files;
    const file = Array.isArray(files) ? files[0] : info.data?.file;
    const url = typeof file?.url_private_download === "string" ? file.url_private_download : typeof file?.url_private === "string" ? file.url_private : "";
    if (!url) return agentError(503, 131009, "attachment unavailable", "no download url");
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      return agentError(503, 131009, "attachment unavailable", "bad download url");
    }
    if (parsed.hostname !== "files.slack.com") return agentError(503, 131009, "attachment unavailable", "unexpected download host");
    const mime = typeof file?.mimetype === "string" ? file.mimetype : attachment?.mime ?? row.media_mime ?? "application/octet-stream";
    let current = url;
    const headers = { authorization: `Bearer ${this.env.SLACK_BOT_TOKEN}` };
    for (let hop = 0; hop < 3; hop++) {
      const res = await fetch(current, { headers, redirect: "manual" });
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get("location");
        if (!loc) return agentError(503, 131009, "attachment unavailable", "missing redirect location");
        let next;
        try {
          next = new URL(loc);
        } catch {
          return agentError(503, 131009, "attachment unavailable", "bad redirect");
        }
        if (next.hostname !== "files.slack.com") return agentError(503, 131009, "attachment unavailable", "redirect left files.slack.com");
        current = next.toString();
        continue;
      }
      if (!res.ok) return agentError(503, 131009, "attachment unavailable", `download ${res.status}`);
      return new Response(res.body, { status: 200, headers: { "Content-Type": mime, "Cache-Control": "private, no-store" } });
    }
    return agentError(503, 131009, "attachment unavailable", "too many redirects");
  }
  async agentSend(body, presented) {
    const links = await this.feedLinks(presented);
    if (!links) return json({ ok: false, error: "unauthorized" }, 401);
    const linkIds = links.map((link2) => link2.link_id);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return agentError(400, 131009, "Missing or malformed required fields", "Request body must be a JSON object");
    }
    if (body.messaging_product !== "whatsapp") {
      return agentError(400, 131009, "Missing or malformed required fields", 'messaging_product must be "whatsapp"');
    }
    if (body.type !== "text") {
      return agentError(400, 131009, "The media type named by type cannot be sent", 'Only type="text" is supported');
    }
    const text = body.text?.body;
    if (typeof text !== "string" || !text) {
      return agentError(400, 131009, "Missing or malformed required fields", 'text.body is required when type="text"');
    }
    if (text.length > 4096) return agentError(400, 100, "text.body");
    const rawLink = body.linkId ?? body.link_id;
    if (rawLink !== void 0 && (typeof rawLink !== "string" || !rawLink.trim())) {
      return agentError(400, 131009, "Missing or malformed required fields", 'Field "linkId" must be a link id string');
    }
    const requestedLink = typeof rawLink === "string" ? rawLink.trim() : void 0;
    if (requestedLink && !linkIds.includes(requestedLink)) {
      return agentError(
        403,
        131005,
        "The link is not authorized for this feed",
        `Field "linkId" must name a link in the bearer's feed`
      );
    }
    const participant = body.to === void 0 ? null : parseUserParticipant(body.to);
    if (body.to !== void 0 && !participant) {
      return agentError(400, 131009, "Missing or malformed required fields", 'Invalid participant format; expected "user:<slack user id>"');
    }
    const replyTo = body.context?.message_id;
    const quoted = typeof replyTo === "string" ? await this.store.byMessageIdIn(replyTo, linkIds) : null;
    if (typeof replyTo === "string" && !quoted) {
      return agentError(400, 131009, "Missing or malformed required fields", 'Field "context.message_id" must be a ts issued to this feed');
    }
    const linkId = requestedLink ?? quoted?.link_id ?? (links.length === 1 ? links[0].link_id : void 0);
    if (!linkId) {
      return agentError(
        403,
        131005,
        "The target link is ambiguous on a shared feed",
        'Send "linkId" or quote a message from the target link'
      );
    }
    if (quoted && quoted.link_id !== linkId) {
      return agentError(
        403,
        131005,
        "The link does not match the quoted message",
        `Field "linkId" must match the quoted message's link`
      );
    }
    const link = links.find((entry) => entry.link_id === linkId);
    const target = quoted?.chat_jid ?? link.chat_jid;
    if (!target) {
      return agentError(400, 131009, "Missing or malformed required fields", "This link has no chat yet; the user must message the app first");
    }
    const threadTs = quoted?.thread_ts ?? null;
    const permRaw = body.opengitcode_permission?.request_id;
    const permRequestId = typeof permRaw === "string" && permRaw.length > 0 && permRaw.length <= 200 ? permRaw : "";
    const rendered = withAgentMark(waToSlackMrkdwn(text));
    const blocks = permRequestId ? permissionBlocks(rendered, permRequestId) : void 0;
    const bot = await this.ensureBot();
    const account = bot?.botId ?? "slack";
    const sent = await postMessage(this.env.SLACK_BOT_TOKEN, target, rendered, { threadTs: threadTs ?? void 0, blocks });
    if (!sent.ok) {
      if (sent.status === 429) {
        return agentError(503, 131016, "Not accepted for delivery", "rate limited", { "Retry-After": String(Math.max(Math.ceil(sent.retryAfter ?? 3), 1)) });
      }
      return agentError(503, 131016, "Not accepted for delivery", sent.error ?? "slack send failed", { "Retry-After": "3" });
    }
    const rawTs = sent.data?.ts;
    const id = typeof rawTs === "string" && rawTs ? rawTs : `ts-${Date.now()}`;
    if (permRequestId) {
      await this.store.putPermission({
        linkId,
        permKey: permRequestId,
        requestId: permRequestId,
        chatJid: target,
        messageId: id,
        wamid: null,
        threadTs: threadTs ?? null,
        expiresAt: Date.now() + this.permTtlMs()
      });
      console.log(JSON.stringify({ event: "perm.sent", link_id: linkId, request_id: permRequestId }));
    }
    if (typeof replyTo === "string") {
      await this.progress(linkId, target, null, replyTo);
    } else {
      await this.progress(linkId, target, null);
    }
    return json({
      messaging_product: "whatsapp",
      contacts: [{ input: body.to, wa_id: participant ? `user:${participant}` : `user:${quoted?.sender_id ?? target}` }],
      messages: [{ id }]
    });
  }
  async agentStatus(body, presented) {
    const links = await this.feedLinks(presented);
    if (!links) return json({ ok: false, error: "unauthorized" }, 401);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return agentError(400, 131009, "Missing or malformed required fields", "Request body must be a JSON object");
    }
    if (body.messaging_product !== "whatsapp") {
      return agentError(400, 131009, "Missing or malformed required fields", 'messaging_product must be "whatsapp"');
    }
    if (body.status !== "read") {
      return agentError(400, 131009, "Missing or malformed required fields", 'Only status="read" is settable by an agent');
    }
    const messageId = body.message_id;
    if (typeof messageId !== "string" || !messageId) {
      return agentError(400, 131009, "Missing or malformed required fields", 'Field "message_id" must be a ts issued by this platform');
    }
    const typing = body.typing_indicator;
    if (typing != null && (typeof typing !== "object" || typing.type !== "text")) {
      return agentError(400, 131009, "Missing or malformed required fields", 'typing_indicator.type must be "text"');
    }
    const row = await this.store.byMessageIdIn(messageId, links.map((link) => link.link_id));
    if (!row) {
      return agentError(400, 131009, "Missing or malformed required fields", 'Field "message_id" must be a ts issued by this platform');
    }
    const linkId = row.link_id;
    const clearing = body.opengitcode_progress === null;
    if (!clearing && !typing) return json({ success: true });
    const progress = typeof body.opengitcode_progress === "string" ? body.opengitcode_progress.trim().slice(0, 2e3) : "";
    const clean = progress.replace(/`([^`\n]*)`/g, (_m, inner) => `\`${inner.replace(/__/g, "_")}\``);
    const frame = clearing ? null : withAgentMark(waToSlackMrkdwn(clean || "Working\u2026"));
    if (clearing) {
      await this.progress(linkId, row.chat_jid, null, messageId);
      return json({ success: true });
    }
    if (!typing) return json({ success: true });
    if (!await this.progress(linkId, row.chat_jid, frame)) {
      return agentError(503, 131016, "Not accepted for delivery", "progress update busy", { "Retry-After": "1" });
    }
    return json({ success: true });
  }
  /**
   * One progress bubble per link, guarded by a D1 lease so parallel frames
   * cannot race into two bubbles. frame=null clears.
   */
  async progress(linkId, chat, frame, messageId) {
    const key = `progress:${linkId}`;
    let owner = "";
    for (let attempt = 0; attempt < 35; attempt++) {
      if (attempt) await wait2(100 * attempt);
      owner = randomHex(6);
      if (await this.store.acquireLease(key, owner, PROGRESS_LEASE_MS)) break;
      owner = "";
    }
    if (!owner) return false;
    try {
      const existing = await this.store.getPlaceholder(linkId, "");
      const now = Date.now();
      if (existing?.closed_at && now - existing.closed_at < PLACEHOLDER_QUIET_MS) return true;
      if (frame === null) {
        if (existing?.message_id) {
          const removed = await deleteMessage(this.env.SLACK_BOT_TOKEN, existing.chat_jid, existing.message_id);
          if (!removed.ok && removed.error !== "message_not_found") return false;
        }
        const closedAt = Date.now();
        return this.store.setProgress(linkId, owner, chat, null, "", closedAt);
      }
      const ttl = Number(this.env.PLACEHOLDER_TTL_MS) || PLACEHOLDER_TTL_MS;
      const nextFrame = frame;
      const save = /* @__PURE__ */ __name((id) => {
        const at = Date.now();
        return this.store.setProgress(linkId, owner, chat, id, nextFrame, at);
      }, "save");
      if (existing?.message_id) {
        if (existing.last_text === frame) {
          if (now - existing.last_edit_at >= Math.min(6e4, ttl / 2)) await save(existing.message_id);
          return true;
        }
        const coalesceWait = existing.last_edit_at + this.coalesceMs() - now;
        if (coalesceWait > 0) await wait2(coalesceWait);
        const current = await this.store.getPlaceholder(linkId, "");
        if (!current || current.message_id !== existing.message_id) return true;
        const edited = await updateMessage(this.env.SLACK_BOT_TOKEN, current.chat_jid, current.message_id, frame, { blocks: progressBlocks(frame) });
        if (edited.ok) {
          return await save(current.message_id);
        }
        if (edited.error !== "message_not_found") {
          console.log(JSON.stringify({ event: "progress.edit_failed", link_id: linkId, error: edited.error ?? null }));
          return false;
        }
        await deleteMessage(this.env.SLACK_BOT_TOKEN, current.chat_jid, current.message_id);
      }
      const posted = await postMessage(this.env.SLACK_BOT_TOKEN, chat, frame, { threadTs: void 0, blocks: progressBlocks(frame) });
      const createdTs = posted.data?.ts;
      if (!posted.ok || typeof createdTs !== "string") return false;
      return await save(createdTs);
    } finally {
      await this.store.releaseLease(key, owner);
    }
  }
  health() {
    return json({
      ok: true,
      relay: "slack",
      commands: ["!wake", "!sleep", "!autowake on|off", "!link"],
      ts: (/* @__PURE__ */ new Date()).toISOString()
    }, { headers: { "x-opengitcode-relay": D1_BUNDLE_MARKER } });
  }
  async status() {
    let links = await this.links();
    if (!links.length) {
      await this.initialLink();
      links = await this.links();
    }
    const identity = await this.ensureBot();
    const m = await metricsGet(this.store);
    const eventIdentity = await eventIdentityGet(this.store);
    const now = Date.now();
    let queueDepth = 0;
    for (const link of links) queueDepth += (await this.store.queueAfter(link.link_id, 0, 1)).length;
    return json({
      ok: true,
      relay: "slack",
      connection: identity ? "open" : "auth_failed",
      bot: identity?.username ? `@${identity.username}` : null,
      bot_id: identity?.botId ?? null,
      bot_user_id: identity?.userId ?? null,
      team_id: identity?.teamId ?? eventIdentity.teamId ?? null,
      team_name: identity?.teamName ?? null,
      team_url: identity?.teamUrl ?? null,
      app_id: eventIdentity.appId ?? null,
      signature_failures: m.signature_failures ?? 0,
      url_verifications: m.url_verifications ?? 0,
      last_event_at: m.last_event_at ?? null,
      last_verification_at: m.last_verification_at ?? null,
      last_interaction_at: m.last_interaction_at ?? null,
      last_signature_failure_at: m.last_signature_failure_at ?? null,
      queue_depth: queueDepth,
      placeholder_count: 0,
      last_poll_at: null,
      links: links.map((link) => ({
        link_id: link.link_id,
        chat_jid: link.chat_jid,
        auto_wake: Boolean(link.auto_wake),
        bind_pending: Boolean(link.bind_pending === 1 && !link.chat_jid && (link.bind_expires_at ?? 0) > Date.now()),
        bind_unconfirmed: Boolean(link.bind_pending === 1 && link.chat_jid),
        bind_expires_at: link.bind_expires_at ?? null,
        workspace_id: link.workspace_id ?? null
      }))
    });
  }
  async send(text, to) {
    const chat = to ?? (await this.primaryLink())?.chat_jid ?? null;
    if (!chat) return json({ ok: false, error: "no linked chat" }, 404);
    const rendered = waToSlackMrkdwn(text);
    const sent = await postMessage(this.env.SLACK_BOT_TOKEN, chat, rendered);
    return sent.ok ? json({ ok: true, jid: chat, messageId: sent.data?.ts, text: rendered }) : json({ ok: false, error: sent.error ?? "send failed" }, sent.status || 503);
  }
  async respond(text) {
    const chat = (await this.primaryLink())?.chat_jid ?? null;
    if (!chat) return json({ ok: false, error: "no inbound message to reply to" }, 404);
    return this.send(text ?? "Received.", chat);
  }
  async messagesList(after = 0) {
    const primary = await this.primaryLink();
    const rows = primary ? await this.store.queueAfter(primary.link_id, after, 100) : [];
    return json({
      ok: true,
      connection: "open",
      messages: rows.map(({ seq, account, wa_message_id, chat_jid, text, message_ts, context_id }) => ({
        seq,
        account,
        wa_message_id,
        chat_jid,
        text,
        message_ts,
        context_id
      }))
    });
  }
  async reset() {
    await this.store.reset();
    return json({ ok: true, note: "queue and binds cleared; links registry kept" });
  }
  async linksSync(body) {
    const version = body?.version;
    if (typeof version !== "number" || !Number.isSafeInteger(version) || version < 0) {
      return json({ ok: false, error: "version (integer) is required" }, 400);
    }
    const list = body?.links;
    if (!Array.isArray(list)) return json({ ok: false, error: "links[] is required" }, 400);
    const next = [];
    for (const raw of list) {
      const row = raw;
      const id = typeof row?.link_id === "string" ? row.link_id.trim().slice(0, 64) : "";
      const hash = typeof row?.bearer_hash === "string" ? row.bearer_hash.trim().toLowerCase() : "";
      if (!id || !/^[0-9a-f]{64}$/.test(hash)) {
        return json({ ok: false, error: "each link needs link_id and a sha-256 bearer_hash" }, 400);
      }
      next.push({
        link_id: id,
        feed_id: typeof row?.feed_id === "string" ? row.feed_id : "",
        bearer_hash: hash,
        chat_jid: typeof row?.chat_jid === "string" && row.chat_jid ? row.chat_jid : null,
        auto_wake: row?.auto_wake === false ? 0 : 1,
        workspace_id: typeof row?.workspace_id === "string" && row.workspace_id ? row.workspace_id : null,
        bind_pending: row?.bind_pending === true ? 1 : 0,
        bind_expires_at: typeof row?.bind_expires_at === "number" ? row.bind_expires_at : null
      });
    }
    const previousLinks = await this.links();
    const current = await this.store.syncLinks(version, next);
    if (version < current) return json({ ok: true, applied: false, stale: true, version: current });
    const prevById = new Map(previousLinks.map((l) => [l.link_id, l]));
    for (const link of next) {
      const prev = prevById.get(link.link_id);
      const confirmed = prev?.bind_pending === 1 && prev.chat_jid !== null && link.bind_pending === 0 && link.chat_jid === prev.chat_jid;
      if (confirmed) {
        const linkRow = await this.store.getLink(link.link_id);
        if (linkRow) this.wakeOnInbound(linkRow);
      }
    }
    return json({ ok: true, applied: true, version, links: next.length });
  }
  async bind(operationId, workspaceName, _repoName, linkId, _connectionId) {
    const primary = await this.primaryLink();
    const target = linkId ?? primary?.link_id;
    if (!target) return json({ ok: false, error: "no link" }, 404);
    const bound = await this.store.bind(target, operationId || null);
    if (!bound) {
      const current = (await this.links()).find((link2) => link2.link_id === target);
      return current ? json({ ok: true, operation_id: operationId }) : json({ ok: false, error: "no link" }, 404);
    }
    const link = await this.store.getLink(target);
    if (link?.chat_jid && workspaceName) {
      await this.sendControlCard(link.chat_jid, `Bound to workspace "${workspaceName.replace(/[\r\n]+/g, " ").slice(0, 80)}". Send a prompt to begin.`);
    }
    return json({ ok: true, operation_id: operationId, boundAt: bound.bound_at, bindCursor: bound.bind_cursor, connection: "open" });
  }
  async groupCreate(body) {
    const linkId = typeof body?.link_id === "string" && body.link_id.trim() ? body.link_id.trim().slice(0, 64) : (await this.primaryLink())?.link_id;
    const link = linkId ? (await this.links()).find((entry) => entry.link_id === linkId) ?? null : await this.primaryLink();
    const chat = link?.chat_jid;
    if (!chat) return json({ ok: false, error: "no chat yet; the user must message the app first" }, 404);
    return json({ ok: true, jid: chat, name: chat, created: false });
  }
  async groupRename(body) {
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    if (!name) return json({ ok: false, error: "name=<new chat name> is required" }, 400);
    return json({ ok: true, name, note: "Slack chats cannot be renamed; display name lives in Edge" });
  }
  async power(action) {
    const primary = await this.primaryLink();
    const result = await edgePower(this.env, action, crypto.randomUUID(), primary?.link_id);
    return json(result.body, result.status);
  }
  /** Cron sweep — one lease across the connection so overlapping sweeps cannot double-send notices. */
  async catchup() {
    const now = Date.now();
    const owner = randomHex(6);
    if (!await this.store.acquireLease("sweep", owner, 9e4, now)) {
      return json({ ok: true, busy: true, trimmed: 0, perm_expired: 0, placeholders_expired: 0, binds_expired: 0 });
    }
    try {
      const trimmed = await this.store.prune(now);
      const { bindsExpired, pending } = await this.store.maintenance(owner, now);
      let permExpired = 0;
      let placeholdersExpired = 0;
      for (const entry of await this.store.expiredPermissions(now, 3)) {
        if (Date.now() - now >= SWEEP_BUDGET_MS) break;
        const result = await this.store.resolvePermission(entry, `perm-timeout-${entry.perm_key}`, "\u{1F44E}", true, null, entry.message_id);
        if (!result.claimed) continue;
        if (result.queued) await this.wakePermission(entry);
        await updateMessage(this.env.SLACK_BOT_TOKEN, entry.chat_jid, entry.message_id, "Expired", { blocks: cardTextBlocks("Expired") });
        permExpired++;
      }
      for (const entry of await this.store.expiredProgress(now, 3, Number(this.env.PLACEHOLDER_TTL_MS) || PLACEHOLDER_TTL_MS)) {
        if (Date.now() - now >= SWEEP_BUDGET_MS) break;
        if (await this.progress(entry.link_id, entry.chat_jid, null, void 0)) placeholdersExpired++;
      }
      for (const { link_id: linkId, chat_jid: chat, auto_wake: autoWake, attempts } of pending) {
        if (Date.now() - now >= SWEEP_BUDGET_MS) break;
        if (autoWake && attempts < WAKE_MAX_ATTEMPTS) {
          if (await this.store.attemptRetry(linkId, chat, now)) await this.autoWake(linkId, chat, 0);
        } else {
          const claimed = await this.store.claimNotice(linkId, chat, owner, now);
          if (!claimed.length) continue;
          const notice = autoWake ? "The workspace didn't come up. Reply !wake or check the dashboard." : "OpenCode isn't running. Reply !wake to start it, or open the dashboard.";
          const sent = await postMessage(this.env.SLACK_BOT_TOKEN, chat, notice);
          await this.store.finishNotice(linkId, claimed, sent.ok, owner);
        }
      }
      return json({ ok: true, trimmed, perm_expired: permExpired, placeholders_expired: placeholdersExpired, binds_expired: bindsExpired });
    } finally {
      await this.store.releaseLease("sweep", owner);
    }
  }
  async wakePermission(entry) {
    const link = await this.store.getLink(entry.link_id);
    if (link && link.chat_jid === entry.chat_jid) this.wakeOnInbound(link);
  }
  async sendText(channel, text, threadTs) {
    await postMessage(this.env.SLACK_BOT_TOKEN, channel, withAgentMark(waToSlackMrkdwn(text)), { threadTs: threadTs ?? void 0 });
  }
  async sendControlCard(channel, text, threadTs) {
    const rendered = withAgentMark(waToSlackMrkdwn(text));
    await postMessage(this.env.SLACK_BOT_TOKEN, channel, rendered, { threadTs: threadTs ?? void 0, blocks: controlBlocks(rendered) });
  }
  async recordSignatureFailure(route) {
    await metricsTouch(this.store, "signature_failures", true);
    await metricsTouch(this.store, "last_signature_failure_at");
  }
  async recordVerification(route) {
    await metricsTouch(this.store, "url_verifications", true);
  }
};
var slack_session_default = SlackRelay;

// src/index.ts
var FEED_ROUTES = /* @__PURE__ */ new Set(["/agent/v1/updates", "/agent/v1/messages", "/agent/v1/statuses"]);
function presentedBearer(url, req) {
  const header = req.headers.get("authorization");
  if (header?.startsWith("Bearer ")) return header.slice("Bearer ".length).trim() || null;
  return url.searchParams.get("s");
}
__name(presentedBearer, "presentedBearer");
function authorized(url, req, env) {
  return secretEquals(presentedBearer(url, req), env.BEARER_TOKEN);
}
__name(authorized, "authorized");
function json2(data, status = 200) {
  return Response.json(data, { status });
}
__name(json2, "json");
function agentError2(status, code, message, details, headers) {
  return Response.json(
    {
      error: {
        message: `(#${code}) ${message}`,
        type: "OAuthException",
        code,
        ...details ? { error_data: { messaging_product: "whatsapp", details } } : {},
        fbtrace_id: "sl-relay"
      }
    },
    { status, headers }
  );
}
__name(agentError2, "agentError");
function hex(buf) {
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}
__name(hex, "hex");
async function verifySlackSignature(req, rawBody, secret) {
  if (!secret) return false;
  const ts = req.headers.get("x-slack-request-timestamp") ?? "";
  const sig = req.headers.get("x-slack-signature") ?? "";
  if (!/^\d+$/.test(ts) || !sig.startsWith("v0=")) return false;
  if (Math.abs(Date.now() / 1e3 - Number(ts)) > 300) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`v0:${ts}:${rawBody}`));
  return secretEquals(`v0=${hex(mac)}`, sig);
}
__name(verifySlackSignature, "verifySlackSignature");
async function jsonBody(req) {
  return await req.json().catch(() => null);
}
__name(jsonBody, "jsonBody");
var index_default = {
  async fetch(req, env, ctx) {
    try {
      const url = new URL(req.url);
      const relay = new slack_session_default(env, ctx);
      if (url.pathname === "/internal/sweep") {
        if (req.method !== "POST") return json2({ ok: false, error: "POST only" }, 405);
        if (!authorizeSweep(req, env)) return json2({ ok: false, error: "unauthorized" }, 401);
        ctx.waitUntil(relay.catchup().catch(() => console.warn(JSON.stringify({ event: "sweep.failed" }))));
        return json2({ ok: true }, 202);
      }
      if (url.pathname === "/webhook" || url.pathname === "/interactivity") {
        const route = url.pathname.slice(1);
        if (req.method !== "POST") return json2({ ok: false, error: "POST only" }, 405);
        const raw = await req.text();
        if (!await verifySlackSignature(req, raw, env.SLACK_SIGNING_SECRET)) {
          await relay.recordSignatureFailure(route);
          return json2({ ok: false, error: "unauthorized" }, 401);
        }
        if (url.pathname === "/webhook") {
          let body;
          try {
            const parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("bad body");
            body = parsed;
          } catch {
            return json2({ ok: false, error: "bad json" }, 400);
          }
          if (body.type === "url_verification") {
            if (typeof body.challenge !== "string") return json2({ ok: false, error: "invalid challenge" }, 400);
            await relay.recordVerification(route);
            return json2({ challenge: body.challenge });
          }
          return await relay.ingest(body);
        }
        let payload;
        try {
          const contentType = (req.headers.get("content-type") ?? "").toLowerCase();
          if (contentType.includes("application/json") || raw.trimStart().startsWith("{")) {
            const parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("bad payload");
            payload = parsed;
          } else {
            const encoded = new URLSearchParams(raw).get("payload");
            if (!encoded) return json2({ ok: false, error: "missing payload" }, 400);
            const parsed = JSON.parse(encoded);
            if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("bad payload");
            payload = parsed;
          }
        } catch {
          return json2({ ok: false, error: "bad payload" }, 400);
        }
        if (payload.type === "url_verification") {
          if (typeof payload.challenge !== "string") return json2({ ok: false, error: "invalid challenge" }, 400);
          await relay.recordVerification(route);
          return json2({ challenge: payload.challenge });
        }
        return await relay.handleInteractivity(payload);
      }
      if (url.pathname.startsWith("/agent/v1/media/")) {
        if (req.method !== "GET") {
          return agentError2(400, 131009, "Missing or malformed required fields", "GET is required for /agent/v1/media/:id");
        }
        return await relay.agentMedia(
          decodeURIComponent(url.pathname.slice("/agent/v1/media/".length)),
          presentedBearer(url, req),
          url.searchParams.get("file")
        );
      }
      if (!FEED_ROUTES.has(url.pathname) && !authorized(url, req, env)) {
        return json2({ ok: false, error: "unauthorized" }, 401);
      }
      switch (url.pathname) {
        case "/health":
          return relay.health();
        case "/status":
          return await relay.status();
        case "/send":
          return await relay.send(url.searchParams.get("text") ?? "", url.searchParams.get("to") ?? void 0);
        case "/respond":
          return await relay.respond(url.searchParams.get("text") ?? void 0);
        case "/messages":
          return await relay.messagesList(Number(url.searchParams.get("after") ?? 0));
        case "/reset":
          return await relay.reset();
        case "/autoreply":
          return json2({ ok: true, autoReply: url.searchParams.get("on") === "1" });
        case "/idle":
          return json2({ ok: true, idle: true });
        case "/catchup":
          return await relay.catchup();
        case "/register-webhook":
          return json2({ ok: false, error: "not implemented" }, 501);
        case "/inject": {
          if (env.ALLOW_INJECT !== "1") return json2({ ok: false, error: "not found" }, 404);
          if (req.method !== "POST") return json2({ ok: false, error: "POST only" }, 405);
          return await relay.ingest(await jsonBody(req));
        }
        case "/wake":
        case "/sleep": {
          if (req.method !== "POST") return json2({ ok: false, error: "POST only" }, 405);
          return await relay.power(url.pathname === "/wake" ? "wake" : "sleep");
        }
        case "/agent/v1/updates": {
          const offsetRaw = url.searchParams.get("offset");
          if (offsetRaw !== null && offsetRaw !== "" && !/^-?\d+$/.test(offsetRaw)) {
            return agentError2(400, 131009, "Missing or malformed required fields", "offset must be an integer");
          }
          const limit = Number(url.searchParams.get("limit") ?? 50);
          const timeout = Number(url.searchParams.get("timeout") ?? 15);
          return await relay.agentUpdates(
            limit,
            timeout,
            offsetRaw === null || offsetRaw === "" ? null : Number(offsetRaw),
            presentedBearer(url, req),
            req.signal
          );
        }
        case "/agent/v1/messages":
          if (req.method !== "POST") {
            return agentError2(400, 131009, "Missing or malformed required fields", "POST /agent/v1/messages requires a JSON body");
          }
          return await relay.agentSend(await jsonBody(req), presentedBearer(url, req));
        case "/agent/v1/statuses":
          if (req.method !== "POST") {
            return agentError2(400, 131009, "Missing or malformed required fields", "POST /agent/v1/statuses requires a JSON body");
          }
          return await relay.agentStatus(await jsonBody(req), presentedBearer(url, req));
        case "/links/sync":
          if (req.method !== "POST") return json2({ ok: false, error: "POST only" }, 405);
          return await relay.linksSync(await jsonBody(req));
        case "/agent/v1/bind": {
          if (req.method !== "POST") return json2({ ok: false, error: "POST only" }, 405);
          const body = await jsonBody(req);
          return await relay.bind(
            typeof body?.operation_id === "string" ? body.operation_id : void 0,
            typeof body?.workspace_name === "string" ? body.workspace_name : void 0,
            void 0,
            typeof body?.link_id === "string" ? body.link_id : void 0,
            void 0
          );
        }
        case "/group-create":
          if (req.method !== "POST") return json2({ ok: false, error: "POST only" }, 405);
          return await relay.groupCreate(await jsonBody(req));
        case "/group-rename":
          if (req.method !== "POST") return json2({ ok: false, error: "POST only" }, 405);
          return await relay.groupRename(await jsonBody(req));
        case "/pair":
        case "/link":
        case "/paircode":
          return json2({ ok: false, error: "Slack apps connect via manifest from the dashboard; paste the bot token and signing secret" }, 400);
        default:
          return json2({
            ok: false,
            routes: [
              "/health",
              "/status",
              "/send",
              "/respond",
              "/messages",
              "/reset",
              "/wake",
              "/sleep",
              "/catchup",
              "/webhook",
              "/interactivity",
              "/links/sync",
              "/agent/v1/updates",
              "/agent/v1/messages",
              "/agent/v1/statuses",
              "/agent/v1/bind",
              "/group-create",
              "/group-rename"
            ]
          }, 404);
      }
    } catch (e) {
      console.error(JSON.stringify({ event: "slack.request_failed", error: String(e), stack: String(e.stack)?.slice(0, 500) }));
      return json2({ ok: false, phase: "worker-fetch", error: "relay request failed" }, 500);
    }
  }
};
export {
  index_default as default
};
//# sourceMappingURL=index.js.map
