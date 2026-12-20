var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// ../../../workspaces/.opencode-persistent/opencode/worktree/d8a9ba/do-free-relays/relay/shared/sweep.ts
function sweepAuthorized(req, secret) {
  if (!secret || req.method !== "POST") return false;
  const expected = `Bearer ${secret}`;
  const actual = req.headers.get("authorization") ?? "";
  if (actual.length !== expected.length) return false;
  let mismatch = 0;
  for (let i = 0; i < expected.length; i++) {
    mismatch |= actual.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  return mismatch === 0;
}
__name(sweepAuthorized, "sweepAuthorized");

// ../../../workspaces/.opencode-persistent/opencode/worktree/d8a9ba/do-free-relays/relay/shared/schema.ts
var D1_BUNDLE_MARKER = "opengitcode-relay-d1-v1";

// ../../../workspaces/.opencode-persistent/opencode/worktree/d8a9ba/do-free-relays/relay/slack/src/commands.ts
function parseSlackCommand(text) {
  const trimmed = text.trim();
  if (!trimmed.startsWith("!") || trimmed.startsWith("! ")) return null;
  const lower = trimmed.toLowerCase();
  if (lower === "!wake") return { action: "wake" };
  if (lower === "!sleep") return { action: "sleep" };
  if (lower === "!link") return { action: "link" };
  if (lower === "!autowake" || lower === "!auto-wake") return { action: "auto_wake" };
  if (lower === "!autowake on" || lower === "!auto-wake on") return { action: "auto_wake", enabled: true };
  if (lower === "!autowake off" || lower === "!auto-wake off") return { action: "auto_wake", enabled: false };
  if (lower === "!stop") return { action: "passthrough", text: "/stop" };
  if (lower === "!status") return { action: "passthrough", text: "/status" };
  if (lower === "!new") return { action: "passthrough", text: "/new" };
  if (lower === "!workspaces") return { action: "passthrough", text: "/workspaces" };
  return { action: "unknown", text: trimmed };
}
__name(parseSlackCommand, "parseSlackCommand");

// ../../../workspaces/.opencode-persistent/opencode/worktree/d8a9ba/do-free-relays/relay/slack/src/slack.ts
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
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(maxRetries === 0 ? 3500 : 1e4)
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
  return callSlack(token, "chat.postMessage", body, options.maxRetries);
}
__name(postMessage, "postMessage");
async function updateMessage(token, channel, ts, text, options = {}) {
  const body = {
    channel,
    ts,
    text: truncateSlackText(text)
  };
  if (options.blocks?.length) body.blocks = options.blocks;
  return callSlack(token, "chat.update", body, options.maxRetries);
}
__name(updateMessage, "updateMessage");
async function deleteMessage(token, channel, ts, maxRetries) {
  return callSlack(token, "chat.delete", { channel, ts }, maxRetries);
}
__name(deleteMessage, "deleteMessage");

// ../../../workspaces/.opencode-persistent/opencode/worktree/d8a9ba/do-free-relays/relay/slack/src/render.ts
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

// ../../../workspaces/.opencode-persistent/opencode/worktree/d8a9ba/do-free-relays/relay/shared/store.ts
var QUEUE_TTL_SECONDS = 7 * 24 * 3600;
var SEEN_TTL_MS = 24 * 36e5;
var POLL_HOLD_MS = 15e3;
var POLL_TICK_MS = 2e3;
var BIND_CURSOR_GRACE_MS = 5 * 6e4;
var RelayStore = class {
  static {
    __name(this, "RelayStore");
  }
  db;
  connectionId;
  constructor(db, connectionId) {
    this.db = db;
    this.connectionId = connectionId;
  }
  statement(sql, ...values) {
    return this.db.prepare(sql).bind(this.connectionId, ...values);
  }
  links() {
    return this.statement("SELECT * FROM relay_link WHERE connection_id = ? ORDER BY link_id").all();
  }
  enqueueStatement(row, afterClaim = false) {
    return this.statement(
      `INSERT INTO relay_queue
        (connection_id, link_id, account, wa_message_id, chat_jid, sender_id, thread_ts, text,
         message_ts, context_id, media_mime, media_name, media_voice, media_meta)
       SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE ${afterClaim ? `changes() > 0 AND EXISTS (SELECT 1 FROM relay_link
            WHERE connection_id = ?1 AND link_id = ?2 AND chat_jid = ?5)` : "1"}
       ON CONFLICT (connection_id, link_id, wa_message_id, chat_jid) DO NOTHING RETURNING seq`,
      row.link_id,
      row.account,
      row.wa_message_id,
      row.chat_jid,
      row.sender_id,
      row.thread_ts,
      row.text,
      row.message_ts,
      row.context_id,
      row.media_mime,
      row.media_name,
      row.media_voice,
      row.media_meta
    );
  }
  enqueue(row) {
    return this.enqueueStatement(row).first("seq");
  }
  after(linkId, offset, limit) {
    return this.statement(
      `SELECT q.* FROM relay_queue q JOIN relay_link l
       ON l.connection_id = q.connection_id AND l.link_id = q.link_id AND l.chat_jid = q.chat_jid
       WHERE q.connection_id = ? AND q.link_id = ? AND q.seq > ? ORDER BY q.seq LIMIT ?`,
      linkId,
      offset,
      limit
    ).all();
  }
  markNotified(linkId, seqs) {
    if (!seqs.length) return;
    return this.statement(
      `UPDATE relay_queue SET notified = 1 WHERE connection_id = ? AND link_id = ? AND notified = 0
       AND seq IN (SELECT value FROM json_each(?))`,
      linkId,
      JSON.stringify(seqs)
    ).run();
  }
  seenStatement(eventKey, now) {
    return this.statement(
      `INSERT INTO relay_seen (connection_id, event_key, expires_at) VALUES (?, ?, ?)
       ON CONFLICT (connection_id, event_key) DO UPDATE SET expires_at = excluded.expires_at
       WHERE relay_seen.expires_at <= ? RETURNING 1 AS claimed`,
      eventKey,
      now + SEEN_TTL_MS,
      now
    );
  }
  async markSeen(eventKey, now) {
    const inserted = await this.seenStatement(eventKey, now).first("claimed");
    return inserted === 1;
  }
  startPoll(linkId, now) {
    return this.statement(
      `UPDATE relay_link SET poll_gen = poll_gen + 1, last_poll_at = ?2
       WHERE connection_id = ?1 AND link_id = ?3 RETURNING poll_gen, bound_at, bind_cursor`,
      now,
      linkId
    ).first();
  }
  beginFeedPoll(bearerHash, primary, now) {
    return this.statement(
      `UPDATE relay_link SET poll_gen = poll_gen + 1, last_poll_at = ?2
       WHERE connection_id = ?1 AND link_id = (
         SELECT link_id FROM relay_link WHERE connection_id = ?1 AND bearer_hash = ?3
         ORDER BY link_id = ?4 DESC, link_id LIMIT 1
       )
       RETURNING link_id, poll_gen,
         CASE WHEN bound_at > ?5 THEN bind_cursor END AS bind_cursor,
         COALESCE((SELECT max(q.seq) FROM relay_queue q
           WHERE q.connection_id = ?1 AND q.link_id = relay_link.link_id), 0) AS head`,
      now,
      bearerHash,
      primary,
      now - BIND_CURSOR_GRACE_MS
    ).first();
  }
  poll(linkId, offset, limit, bearerHash) {
    return this.statement(
      `SELECT q.*, l.poll_gen FROM relay_link l
       LEFT JOIN relay_queue q ON q.connection_id = l.connection_id AND q.link_id = l.link_id
         AND q.seq > ?2 AND q.chat_jid = l.chat_jid
       WHERE l.connection_id = ?1 AND l.link_id = ?3
         AND (?5 IS NULL OR l.bearer_hash = ?5) ORDER BY q.seq LIMIT ?4`,
      offset,
      linkId,
      limit,
      bearerHash ?? null
    );
  }
  async finishFeedPoll(linkId, generation, bearerHash, bindCursor, seqs) {
    const current = "connection_id = ?1 AND link_id = ?2 AND poll_gen = ?3 AND bearer_hash = ?4";
    const stillCurrent = `EXISTS (SELECT 1 FROM relay_link WHERE ${current})`;
    const results = await this.db.batch([
      this.statement(
        `UPDATE relay_queue SET notified = 1 WHERE connection_id = ?1 AND link_id = ?2 AND notified <> 1
         AND seq IN (SELECT value FROM json_each(?5)) AND ${stillCurrent}`,
        linkId,
        generation,
        bearerHash,
        JSON.stringify(seqs)
      ),
      this.statement(
        `UPDATE relay_link SET bind_cursor = NULL WHERE ${current} AND bind_cursor = ?5`,
        linkId,
        generation,
        bearerHash,
        bindCursor
      ),
      this.statement(
        `UPDATE relay_wake SET attempts = 0 WHERE connection_id = ?1 AND link_id = ?2
         AND attempts > 0 AND ${stillCurrent}`,
        linkId,
        generation,
        bearerHash
      ),
      this.statement(`SELECT 1 FROM relay_link WHERE ${current}`, linkId, generation, bearerHash)
    ]);
    return results[3].results.length > 0;
  }
  placeholder(linkId, promptId) {
    return this.statement(
      "SELECT * FROM relay_placeholder WHERE connection_id = ? AND link_id = ? AND prompt_id = ?",
      linkId,
      promptId
    ).first();
  }
  claimPermission(linkId, key, chat, now) {
    return this.statement(
      `DELETE FROM relay_perm WHERE connection_id = ? AND link_id = ? AND permission_key = ?
       AND chat_jid = ? AND expires_at > ? RETURNING *`,
      linkId,
      key,
      chat,
      now
    ).first();
  }
  claimExpiredPermission(linkId, key, now) {
    return this.statement(
      `DELETE FROM relay_perm WHERE connection_id = ? AND link_id = ? AND permission_key = ?
       AND expires_at <= ? RETURNING *`,
      linkId,
      key,
      now
    ).first();
  }
  rateStatement(key, cap, now, afterClaim = false) {
    const window = Math.floor(now / 6e4) * 6e4;
    return this.statement(
      `INSERT INTO relay_rate (connection_id, rate_key, window_start, count)
       SELECT ?, ?, ?, 1 WHERE ${afterClaim ? "changes() > 0" : "1"}
       ON CONFLICT (connection_id, rate_key) DO UPDATE SET
       count = CASE WHEN relay_rate.window_start < excluded.window_start THEN 1 ELSE relay_rate.count + 1 END,
       window_start = excluded.window_start
       WHERE relay_rate.window_start < excluded.window_start
         OR (relay_rate.window_start = excluded.window_start AND relay_rate.count < ?)
       RETURNING count`,
      key,
      window,
      cap
    );
  }
  async allowRate(key, cap, now) {
    const accepted = await this.rateStatement(key, cap, now).first("count");
    return accepted !== null;
  }
  async claimWake(linkId, now) {
    const claimed = await this.statement(
      `INSERT INTO relay_wake (connection_id, link_id, last_wake_at) VALUES (?, ?, ?)
       ON CONFLICT (connection_id, link_id) DO UPDATE SET last_wake_at = excluded.last_wake_at
       WHERE relay_wake.last_wake_at IS NULL OR relay_wake.last_wake_at <= ? RETURNING last_wake_at`,
      linkId,
      now,
      now - 9e4
    ).first("last_wake_at");
    return claimed !== null;
  }
  async acquireLease(linkId, key, now, ttl) {
    const owner = crypto.randomUUID();
    return this.statement(
      `INSERT INTO relay_lock (connection_id, link_id, lock_key, owner, expires_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (connection_id, link_id, lock_key) DO UPDATE SET
       owner = excluded.owner, expires_at = excluded.expires_at
       WHERE relay_lock.expires_at <= ? RETURNING owner`,
      linkId,
      key,
      owner,
      now + ttl,
      now
    ).first("owner");
  }
  releaseLease(linkId, key, owner) {
    return this.statement(
      "DELETE FROM relay_lock WHERE connection_id = ? AND link_id = ? AND lock_key = ? AND owner = ?",
      linkId,
      key,
      owner
    ).run();
  }
  prune(now) {
    return this.db.batch([
      this.statement(
        `DELETE FROM relay_queue WHERE connection_id = ? AND seq IN (
           SELECT seq FROM relay_queue WHERE connection_id = ? AND message_ts < ? ORDER BY message_ts LIMIT 100
         )`,
        this.connectionId,
        Math.floor(now / 1e3) - QUEUE_TTL_SECONDS
      ),
      this.statement(
        `DELETE FROM relay_seen WHERE connection_id = ? AND event_key IN (
           SELECT event_key FROM relay_seen WHERE connection_id = ? AND expires_at <= ? LIMIT 100
         )`,
        this.connectionId,
        now
      ),
      this.statement(
        `DELETE FROM relay_rate WHERE connection_id = ? AND rate_key IN (
           SELECT rate_key FROM relay_rate WHERE connection_id = ? AND window_start < ? LIMIT 100
         )`,
        this.connectionId,
        Math.floor(now / 6e4) * 6e4
      ),
      this.statement(
        `DELETE FROM relay_lock WHERE connection_id = ? AND (link_id, lock_key) IN (
           SELECT link_id, lock_key FROM relay_lock WHERE connection_id = ? AND expires_at <= ? LIMIT 100
         )`,
        this.connectionId,
        now
      )
    ]);
  }
};

// ../../../workspaces/.opencode-persistent/opencode/worktree/d8a9ba/do-free-relays/relay/shared/provider-store.ts
var PROGRESS_QUIET_MS = 2e3;
var ProviderStore = class extends RelayStore {
  static {
    __name(this, "ProviderStore");
  }
  initializeLink(linkId, hash) {
    return this.statement(
      `INSERT INTO relay_link (connection_id, link_id, feed_id, bearer_hash)
       SELECT ?1, ?2, '', ?3 FROM relay_target WHERE connection_id = ?1 AND links_version = 0
       AND NOT EXISTS (SELECT 1 FROM relay_link WHERE connection_id = ?1)
       ON CONFLICT DO NOTHING`,
      linkId,
      hash
    ).run();
  }
  findFeed(hash, primary) {
    return this.statement(
      `SELECT * FROM relay_link WHERE connection_id = ? AND bearer_hash = ?
       ORDER BY link_id = ? DESC, link_id LIMIT 1`,
      hash,
      primary
    ).first();
  }
  async readFeed(hash, primary, allowInitial, limit, timeout, offset, signal) {
    let poll = await this.beginFeedPoll(hash, primary, Date.now());
    if (!poll && allowInitial && primary) {
      await this.initializeLink(primary, hash);
      poll = await this.beginFeedPoll(hash, primary, Date.now());
    }
    if (!poll) return { status: 401 };
    const { link_id: linkId, bind_cursor: bindCursor, head, poll_gen: generation } = poll;
    const cursor = bindCursor ?? (offset === null || offset > head ? head : Math.max(offset, 0));
    const cap = Number.isFinite(limit) && limit >= 1 ? Math.min(Math.floor(limit), 100) : 50;
    const deadline = Date.now() + Math.min(Math.max(timeout || 0, 0) * 1e3, POLL_HOLD_MS);
    const tick = this.poll(linkId, cursor, cap, hash);
    for (; ; ) {
      if (signal.aborted) return { status: 499 };
      const { results } = await tick.all();
      if (results[0]?.poll_gen !== generation) return { status: 409 };
      if (results[0].seq !== null) {
        if (signal.aborted) return { status: 499 };
        if (!await this.finishFeedPoll(linkId, generation, hash, bindCursor, results.map((row) => row.seq))) {
          return { status: 409 };
        }
        return { status: 200, cursor: results[results.length - 1].seq, rows: results };
      }
      const remaining = deadline - Date.now();
      if (remaining <= 0) return { status: 200, cursor, rows: [] };
      await new Promise((resolve) => {
        const done = /* @__PURE__ */ __name(() => {
          clearTimeout(timer);
          signal.removeEventListener("abort", done);
          resolve();
        }, "done");
        const timer = setTimeout(done, Math.min(POLL_TICK_MS, remaining));
        if (signal.aborted) done();
        else signal.addEventListener("abort", done, { once: true });
      });
    }
  }
  async syncLinks(version, links, confirmCapture = false) {
    const rows = JSON.stringify(links);
    const versionGuard = "EXISTS (SELECT 1 FROM relay_target WHERE connection_id = ?1 AND links_version <= ?2)";
    const sameBind = `excluded.bind_pending = 1 AND excluded.chat_jid IS NULL
      AND ${confirmCapture ? "relay_link.bind_pending = 1" : "excluded.bind_expires_at IS relay_link.bind_expires_at"}`;
    const chat = `CASE WHEN ${sameBind} THEN relay_link.chat_jid ELSE excluded.chat_jid END`;
    const pending = confirmCapture ? "excluded.bind_pending" : `CASE WHEN ${sameBind} AND relay_link.chat_jid IS NOT NULL THEN 0 ELSE excluded.bind_pending END`;
    const results = await this.db.batch([
      this.statement(
        `INSERT INTO relay_link
         (connection_id, link_id, feed_id, bearer_hash, chat_jid, workspace_id, auto_wake, bind_pending, bind_expires_at)
         SELECT ?1, value ->> 'link_id', value ->> 'feed_id', value ->> 'bearer_hash', value ->> 'chat_jid',
           value ->> 'workspace_id', value ->> 'auto_wake', value ->> 'bind_pending', value ->> 'bind_expires_at'
         FROM json_each(?3) WHERE ${versionGuard}
         ON CONFLICT (connection_id, link_id) DO UPDATE SET
           feed_id = excluded.feed_id, bearer_hash = excluded.bearer_hash,
           chat_jid = ${chat},
           owner_user_id = CASE WHEN relay_link.chat_jid IS (${chat}) THEN relay_link.owner_user_id END,
           workspace_id = excluded.workspace_id, auto_wake = excluded.auto_wake,
           bind_pending = ${pending}, bind_expires_at = excluded.bind_expires_at,
           poll_gen = relay_link.poll_gen + CASE WHEN relay_link.chat_jid IS NOT (${chat})
             OR relay_link.bearer_hash IS NOT excluded.bearer_hash THEN 1 ELSE 0 END,
           bind_cursor = CASE WHEN relay_link.chat_jid IS NOT NULL AND relay_link.chat_jid IS NOT (${chat})
             THEN NULL ELSE relay_link.bind_cursor END
         WHERE relay_link.feed_id IS NOT excluded.feed_id OR relay_link.bearer_hash IS NOT excluded.bearer_hash
           OR relay_link.chat_jid IS NOT (${chat}) OR relay_link.workspace_id IS NOT excluded.workspace_id
           OR relay_link.auto_wake IS NOT excluded.auto_wake OR relay_link.bind_pending IS NOT (${pending})
           OR relay_link.bind_expires_at IS NOT excluded.bind_expires_at`,
        version,
        rows
      ),
      this.statement(
        `DELETE FROM relay_link WHERE connection_id = ?1 AND ${versionGuard}
         AND link_id NOT IN (SELECT value ->> 'link_id' FROM json_each(?3))`,
        version,
        rows
      ),
      this.statement(
        "UPDATE relay_target SET links_version = ?2 WHERE connection_id = ?1 AND links_version < ?2",
        version
      ),
      this.statement("SELECT links_version FROM relay_target WHERE connection_id = ?")
    ]);
    const current = results[3].results[0]?.links_version;
    if (typeof current !== "number") throw new Error("Relay target is missing");
    return current;
  }
  captureChat(chat, now, ownerUserId = null) {
    return this.statement(
      `UPDATE relay_link SET chat_jid = ?2, bind_pending = (?4 IS NOT NULL), owner_user_id = ?4,
         bound_at = ?3, poll_gen = poll_gen + 1,
         bind_cursor = COALESCE((SELECT max(q.seq) FROM relay_queue q
           WHERE q.connection_id = ?1 AND q.link_id = relay_link.link_id), 0)
       WHERE connection_id = ?1 AND link_id = (
         SELECT link_id FROM relay_link WHERE connection_id = ?1
           AND bind_pending = 1 AND chat_jid IS NULL AND bind_expires_at > ?3
         ORDER BY link_id LIMIT 1
       ) AND NOT EXISTS (SELECT 1 FROM relay_link WHERE connection_id = ?1 AND chat_jid = ?2)
       RETURNING *`,
      chat,
      now,
      ownerUserId
    ).first();
  }
  bind(linkId, operationId, now) {
    return this.statement(
      `UPDATE relay_link SET operation_id = ?3, bound_at = ?4, poll_gen = poll_gen + 1,
         bind_cursor = COALESCE((SELECT max(seq) FROM relay_queue WHERE connection_id = ?1 AND link_id = ?2), 0)
       WHERE connection_id = ?1 AND link_id = ?2 AND (?3 IS NULL OR operation_id IS NOT ?3)
       RETURNING *`,
      linkId,
      operationId,
      now
    ).first();
  }
  byMessageId(id, linkId) {
    return this.statement(
      `SELECT q.* FROM relay_queue q JOIN relay_link l
       ON l.connection_id = q.connection_id AND l.link_id = q.link_id AND l.chat_jid = q.chat_jid
       WHERE q.connection_id = ? AND q.link_id = ? AND q.wa_message_id = ? ORDER BY q.seq DESC LIMIT 1`,
      linkId,
      id
    ).first();
  }
  botIdentity() {
    return this.statement("SELECT bot_identity FROM relay_metrics WHERE connection_id = ?").first("bot_identity");
  }
  saveBot(bot, tokenHash) {
    return this.statement(
      `INSERT INTO relay_metrics (connection_id, bot_identity) VALUES (?, ?)
       ON CONFLICT (connection_id) DO UPDATE SET bot_identity = excluded.bot_identity
       WHERE relay_metrics.bot_identity IS NOT excluded.bot_identity`,
      JSON.stringify({ ...bot, tokenHash })
    ).run();
  }
  async accept(eventKey, link, cap, row, team) {
    const now = Date.now();
    const statements = [
      this.seenStatement(eventKey, now),
      this.rateStatement(`chat:${link.chat_jid}`, cap, now, true)
    ];
    if (team) statements.push(this.rateStatement(`team:${team.key}`, team.cap, now, true));
    if (row) statements.push(this.enqueueStatement(row, true));
    const results = await this.db.batch(statements);
    const limited = !results[1].results.length ? "chat" : team && !results[2].results.length ? "team" : null;
    return { duplicate: !results[0].results.length, limited, queued: row ? results.at(-1).results.length : 0 };
  }
  putPermission(linkId, key, requestId, chat, cardId, messageId, expires, thread = null) {
    return this.statement(
      `INSERT INTO relay_perm
       (connection_id, link_id, permission_key, request_id, chat_jid, card_id, provider_message_id, expires_at, thread_ts)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (connection_id, link_id, permission_key) DO UPDATE SET chat_jid = excluded.chat_jid,
         card_id = excluded.card_id, provider_message_id = excluded.provider_message_id,
         expires_at = excluded.expires_at, thread_ts = excluded.thread_ts`,
      linkId,
      key,
      requestId,
      chat,
      cardId,
      messageId === null ? null : String(messageId),
      expires,
      thread
    ).run();
  }
  permission(key, linkId = null) {
    return this.statement(
      "SELECT * FROM relay_perm WHERE connection_id = ?1 AND permission_key = ?2 AND (?3 IS NULL OR link_id = ?3) LIMIT 1",
      key,
      linkId
    ).first();
  }
  expiredPermissions(now, limit) {
    return this.statement("SELECT * FROM relay_perm WHERE connection_id = ? AND expires_at <= ? LIMIT ?", now, limit).all();
  }
  async resolvePermission(entry, rowId, reaction, expired, sender = null) {
    const now = Date.now();
    const comparison = expired ? "<=" : ">";
    const match = `connection_id = ?1 AND link_id = ?2 AND permission_key = ?3 AND chat_jid = ?4
      AND expires_at ${comparison} ?5 AND card_id = ?6`;
    const args = [entry.link_id, entry.permission_key, entry.chat_jid, now, entry.card_id];
    const [queued, claimed] = await this.db.batch([
      this.statement(
        `INSERT INTO relay_queue
         (connection_id, link_id, account, wa_message_id, chat_jid, text, message_ts, context_id, sender_id, thread_ts)
         SELECT p.connection_id, p.link_id, COALESCE(CAST(m.bot_identity ->> 'id' AS TEXT), m.bot_identity ->> 'botId', ''),
           ?7, p.chat_jid, ?8, ?9, p.card_id, ?10, p.thread_ts
         FROM (SELECT * FROM relay_perm WHERE ${match}) p
         JOIN relay_link l ON l.connection_id = p.connection_id AND l.link_id = p.link_id AND l.chat_jid = p.chat_jid
         LEFT JOIN relay_metrics m ON m.connection_id = p.connection_id WHERE 1
         ON CONFLICT (connection_id, link_id, wa_message_id, chat_jid) DO NOTHING RETURNING seq`,
        ...args,
        rowId,
        reaction,
        Math.floor(now / 1e3),
        sender
      ),
      this.statement(`DELETE FROM relay_perm WHERE ${match} RETURNING *`, ...args)
    ]);
    return { claimed: claimed.results.length > 0, queued: queued.results.length > 0 };
  }
  async setProgress(linkId, owner, chat, messageId, frame, now, expiresAt) {
    const saved = await this.statement(
      `INSERT INTO relay_placeholder
         (connection_id, link_id, prompt_id, chat_jid, message_id, frame, edited_at, closed_at, expires_at)
       SELECT ?1, ?2, '', ?3, ?4, ?5, ?6, ?7, ?8
       WHERE EXISTS (SELECT 1 FROM relay_lock WHERE connection_id = ?1 AND link_id = ?2
         AND lock_key = 'progress' AND owner = ?9 AND expires_at > ?6)
       ON CONFLICT (connection_id, link_id, prompt_id) DO UPDATE SET chat_jid = excluded.chat_jid,
         message_id = excluded.message_id, frame = excluded.frame, edited_at = excluded.edited_at,
         closed_at = excluded.closed_at, expires_at = excluded.expires_at`,
      linkId,
      chat,
      messageId,
      frame,
      now,
      messageId ? null : now,
      expiresAt,
      owner
    ).run();
    return saved.meta.changes > 0;
  }
  expiredProgress(now, limit) {
    return this.statement(
      "SELECT * FROM relay_placeholder WHERE connection_id = ? AND expires_at <= ? AND message_id IS NOT NULL LIMIT ?",
      now,
      limit
    ).all();
  }
  async maintenance(now) {
    const cutoff = Math.floor(now / 1e3) - 120;
    const [, binds, , pending] = await this.db.batch([
      // A crashed sweep may have claimed notices that it never sent.
      this.statement("UPDATE relay_queue SET notified = 0 WHERE connection_id = ? AND notified = 2"),
      this.statement(
        "UPDATE relay_link SET bind_pending = 0 WHERE connection_id = ? AND bind_pending = 1 AND chat_jid IS NULL AND bind_expires_at <= ?",
        now
      ),
      this.statement(
        "DELETE FROM relay_placeholder WHERE connection_id = ? AND message_id IS NULL AND expires_at <= ?",
        now
      ),
      this.statement(
        `SELECT l.link_id, l.chat_jid, l.auto_wake, q.thread_ts, COALESCE(w.attempts, 0) AS attempts
         FROM (SELECT link_id, chat_jid, connection_id, message_ts, thread_ts FROM relay_queue
            WHERE connection_id = ?1 AND notified = 0 AND message_ts < ?2 ORDER BY message_ts LIMIT 100) q
         JOIN relay_link l
           ON l.connection_id = q.connection_id AND l.link_id = q.link_id AND l.chat_jid = q.chat_jid
         LEFT JOIN relay_wake w ON w.connection_id = q.connection_id AND w.link_id = q.link_id
         WHERE l.bind_pending = 0 AND (l.auto_wake = 0 OR w.last_wake_at IS NULL OR w.last_wake_at <= ?3)
         GROUP BY l.link_id ORDER BY min(q.message_ts) LIMIT 3`,
        cutoff,
        now - 9e4
      )
    ]);
    return { bindsExpired: binds.meta.changes, pending: pending.results };
  }
  attemptRetry(linkId, chat, now) {
    const cutoff = Math.floor(now / 1e3) - 120;
    const pending = `EXISTS (SELECT 1 FROM relay_queue WHERE connection_id = ?1 AND link_id = ?2
      AND chat_jid = ?3 AND notified = 0 AND message_ts < ?4)`;
    return this.statement(
      `INSERT INTO relay_wake (connection_id, link_id, last_wake_at, attempts)
       SELECT ?1, ?2, ?5, 1 WHERE ${pending}
       ON CONFLICT (connection_id, link_id) DO UPDATE SET last_wake_at = excluded.last_wake_at, attempts = relay_wake.attempts + 1
       WHERE relay_wake.attempts < 3 AND (relay_wake.last_wake_at IS NULL OR relay_wake.last_wake_at <= ?6)
       RETURNING attempts`,
      linkId,
      chat,
      cutoff,
      now,
      now - 9e4
    ).first("attempts");
  }
  async claimNotice(linkId, chat, now) {
    const cutoff = Math.floor(now / 1e3) - 120;
    const { results } = await this.statement(
      `UPDATE relay_queue SET notified = 2 WHERE connection_id = ?1 AND link_id = ?2 AND chat_jid = ?3 AND notified = 0
       AND seq IN (SELECT seq FROM relay_queue WHERE connection_id = ?1 AND link_id = ?2 AND chat_jid = ?3
         AND notified = 0 AND message_ts < ?4 ORDER BY seq LIMIT 50) RETURNING seq`,
      linkId,
      chat,
      cutoff
    ).all();
    return results.map((result) => result.seq);
  }
  async finishNotice(linkId, seqs, sent) {
    const finish = this.statement(
      `UPDATE relay_queue SET notified = ?4 WHERE connection_id = ?1 AND link_id = ?2 AND notified = 2
       AND seq IN (SELECT value FROM json_each(?3))`,
      linkId,
      JSON.stringify(seqs),
      sent ? 1 : 0
    );
    if (!sent) {
      await finish.run();
      return;
    }
    await this.db.batch([
      finish,
      this.statement(
        "UPDATE relay_wake SET attempts = 0 WHERE connection_id = ? AND link_id = ? AND attempts > 0 AND changes() > 0",
        linkId
      )
    ]);
  }
  reset() {
    return this.db.batch([
      ...["relay_queue", "relay_seen", "relay_placeholder", "relay_perm", "relay_wake"].map(
        (table) => this.statement(`DELETE FROM ${table} WHERE connection_id = ?`)
      ),
      this.statement("DELETE FROM relay_lock WHERE connection_id = ? AND (lock_key = 'progress' OR lock_key LIKE 'progress:%')"),
      this.statement(
        `UPDATE relay_link SET bound_at = NULL, bind_cursor = NULL, operation_id = NULL, poll_gen = poll_gen + 1
         WHERE connection_id = ? AND (bound_at IS NOT NULL OR operation_id IS NOT NULL OR last_poll_at IS NOT NULL)`
      )
    ]);
  }
};

// ../../../workspaces/.opencode-persistent/opencode/worktree/d8a9ba/do-free-relays/relay/slack/src/store.ts
var METRIC_COLUMNS = {
  signature: ["last_signature_failure_at", "signature_failures"],
  verification: ["last_verification_at", "url_verifications"],
  interaction: ["last_interaction_at", null]
};
var SlackStore = class extends ProviderStore {
  static {
    __name(this, "SlackStore");
  }
  recordMetric(metric, now = Date.now()) {
    const [timestamp, counter] = METRIC_COLUMNS[metric];
    return this.statement(
      `INSERT INTO relay_metrics (connection_id, ${timestamp}${counter ? `, ${counter}` : ""})
       VALUES (?, ?${counter ? ", 1" : ""}) ON CONFLICT (connection_id) DO UPDATE SET
       ${timestamp} = MAX(COALESCE(relay_metrics.${timestamp}, 0), excluded.${timestamp})
       ${counter ? `, ${counter} = relay_metrics.${counter} + 1` : ""}`,
      now
    ).run();
  }
  touchEvent(team, app, now = Date.now()) {
    return this.statement(
      `INSERT INTO relay_metrics (connection_id, team_id, app_id, last_event_at) VALUES (?, ?, ?, ?)
       ON CONFLICT (connection_id) DO UPDATE SET last_event_at = MAX(COALESCE(relay_metrics.last_event_at, 0), excluded.last_event_at),
       team_id = COALESCE(excluded.team_id, relay_metrics.team_id), app_id = COALESCE(excluded.app_id, relay_metrics.app_id)
       WHERE relay_metrics.last_event_at IS NULL OR excluded.last_event_at - relay_metrics.last_event_at >= 1000
       OR (excluded.team_id IS NOT NULL AND excluded.team_id IS NOT relay_metrics.team_id)
       OR (excluded.app_id IS NOT NULL AND excluded.app_id IS NOT relay_metrics.app_id)`,
      team,
      app,
      now
    ).run();
  }
  metrics() {
    return this.statement("SELECT * FROM relay_metrics WHERE connection_id = ?").first();
  }
  counts() {
    return this.statement(
      `SELECT (SELECT count(*) FROM relay_queue q JOIN relay_link l
               ON l.connection_id = q.connection_id AND l.link_id = q.link_id AND l.chat_jid = q.chat_jid
               WHERE q.connection_id = ?1 AND q.notified = 0) AS queued,
              (SELECT count(*) FROM relay_placeholder WHERE connection_id = ?1 AND message_id IS NOT NULL) AS placeholders`
    ).first();
  }
  firstPending(linkId, chat) {
    return this.statement(
      `SELECT thread_ts FROM relay_queue WHERE connection_id = ? AND link_id = ? AND chat_jid = ? AND notified = 0
       ORDER BY seq LIMIT 1`,
      linkId,
      chat
    ).first();
  }
  stageProgress(row, frame, now, ttl) {
    return this.statement(
      `INSERT INTO relay_placeholder (connection_id, link_id, prompt_id, chat_jid, thread_ts, pending_frame, generation, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?)
       ON CONFLICT (connection_id, link_id, prompt_id) DO UPDATE SET pending_frame = excluded.pending_frame,
       generation = relay_placeholder.generation + 1, expires_at = excluded.expires_at, closed_at = NULL
       WHERE (relay_placeholder.closed_at IS NULL OR relay_placeholder.closed_at <= ?)
       AND (relay_placeholder.pending_frame IS NOT excluded.pending_frame OR relay_placeholder.message_id IS NULL
         OR relay_placeholder.generation > relay_placeholder.applied_generation OR relay_placeholder.expires_at <= ?) RETURNING generation`,
      row.link_id,
      row.wa_message_id,
      row.chat_jid,
      row.thread_ts,
      frame,
      now + ttl,
      now - PROGRESS_QUIET_MS,
      now + ttl / 2
    ).first("generation");
  }
  saveProgress(entry, owner, messageId, now) {
    return this.statement(
      `UPDATE relay_placeholder SET message_id = ?5, frame = ?6, applied_generation = ?7, edited_at = ?8
       WHERE connection_id = ?1 AND link_id = ?2 AND prompt_id = ?3 AND closed_at IS NULL
         AND EXISTS (SELECT 1 FROM relay_lock WHERE connection_id = ?1 AND link_id = ?2
           AND lock_key = 'progress:' || ?3 AND owner = ?4 AND expires_at > ?8)`,
      entry.link_id,
      entry.prompt_id,
      owner,
      messageId,
      entry.pending_frame,
      entry.generation,
      now
    ).run();
  }
  closeMarker(linkId, prompt, chat, now) {
    return this.statement(
      `INSERT INTO relay_placeholder (connection_id, link_id, prompt_id, chat_jid, closed_at, expires_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6)
       ON CONFLICT (connection_id, link_id, prompt_id) DO UPDATE SET
       closed_at = excluded.closed_at, pending_frame = NULL, expires_at = excluded.expires_at
       WHERE relay_placeholder.closed_at IS NULL OR relay_placeholder.closed_at <= ?7`,
      linkId,
      prompt,
      chat,
      now,
      now + PROGRESS_QUIET_MS,
      now - PROGRESS_QUIET_MS
    ).run();
  }
  async clearProgress(entry, owner) {
    const now = Date.now();
    return this.statement(
      `UPDATE relay_placeholder SET message_id = NULL, pending_frame = NULL, frame = NULL, closed_at = ?5, expires_at = ?6
       WHERE connection_id = ?1 AND link_id = ?2 AND prompt_id = ?3 AND EXISTS (
         SELECT 1 FROM relay_lock WHERE connection_id = ?1 AND link_id = ?2 AND lock_key = 'progress:' || ?3
           AND owner = ?4 AND expires_at > ?5)`,
      entry.link_id,
      entry.prompt_id,
      owner,
      now,
      now + PROGRESS_QUIET_MS
    ).run();
  }
  progressForLink(linkId, limit) {
    return this.statement(
      "SELECT * FROM relay_placeholder WHERE connection_id = ? AND link_id = ? AND message_id IS NOT NULL LIMIT ?",
      linkId,
      limit
    ).all();
  }
};

// ../../../workspaces/.opencode-persistent/opencode/worktree/d8a9ba/do-free-relays/relay/slack/src/slack-session.ts
var BIND_WINDOW_MS = 10 * 6e4;
var PLACEHOLDER_TTL_MS = 10 * 6e4;
var PERM_TTL_MS = 10 * 6e4;
var RATE_LIMIT_PER_MIN = 60;
var TEAM_RATE_LIMIT_PER_MIN = 240;
var EDIT_COALESCE_MS = 1200;
var SECTION_LIMIT = 3e3;
var json = /* @__PURE__ */ __name((data, status = 200) => Response.json(data, { status }), "json");
function sleep2(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
__name(sleep2, "sleep");
async function sha256Hex(value) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
}
__name(sha256Hex, "sha256Hex");
function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
__name(safeEqual, "safeEqual");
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
        authorization: `Bearer ${env.CONNECTION_TOKEN ?? env.BEARER_TOKEN}`,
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
var HELP_LINE = "Commands: !stop, !status, !new, !workspaces, !wake, !sleep, !autowake on|off, !link.";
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
var SlackRelay = class {
  constructor(env, ctx) {
    this.env = env;
    this.ctx = ctx;
    this.store = new SlackStore(env.RELAY_DB, env.CONNECTION_ID);
  }
  env;
  ctx;
  static {
    __name(this, "SlackRelay");
  }
  store;
  async ensureBot(refresh = false) {
    const tokenHash = await sha256Hex(this.env.SLACK_BOT_TOKEN);
    const saved = await this.store.botIdentity();
    const cached = saved ? JSON.parse(saved) : null;
    const current = cached?.tokenHash === tokenHash ? cached : null;
    if (current && !refresh) return current;
    const fresh = await authTest(this.env.SLACK_BOT_TOKEN);
    if (fresh) await this.store.saveBot(fresh, tokenHash);
    return fresh ?? current;
  }
  async recordSignatureFailure(route) {
    await this.store.recordMetric("signature");
    console.log(JSON.stringify({ event: "signature.failed", route }));
  }
  async recordVerification(route) {
    await this.store.recordMetric("verification");
    console.log(JSON.stringify({ event: "url_verification", route }));
  }
  async recordInteraction() {
    await this.store.recordMetric("interaction");
    console.log(JSON.stringify({ event: "interactivity.handled" }));
  }
  async initialLink() {
    const id = this.env.LINK_ID?.trim();
    if (id && this.env.BEARER_TOKEN) await this.store.initializeLink(id, await sha256Hex(this.env.BEARER_TOKEN));
  }
  async links() {
    return (await this.store.links()).results;
  }
  async primaryLink() {
    let links = await this.links();
    if (!links.length) {
      await this.initialLink();
      links = await this.links();
    }
    return links.find((row) => row.link_id === this.env.LINK_ID) ?? links[0];
  }
  async feedLink(presented) {
    if (!presented) return null;
    const hash = await sha256Hex(presented);
    const primary = this.env.LINK_ID ?? "";
    const link = await this.store.findFeed(hash, primary);
    if (link || !safeEqual(presented, this.env.BEARER_TOKEN)) return link;
    await this.initialLink();
    return this.store.findFeed(hash, primary);
  }
  async sendText(channel, text, threadTs, mark = true, maxRetries) {
    const rendered = mark ? withAgentMark(waToSlackMrkdwn(text)) : waToSlackMrkdwn(text);
    return postMessage(this.env.SLACK_BOT_TOKEN, channel, rendered, { threadTs, maxRetries });
  }
  /** Part 6 control card: section text plus Stop/New/Workspaces/Status/Wake. */
  async sendControlCard(channel, text, threadTs) {
    const rendered = withAgentMark(waToSlackMrkdwn(text));
    return postMessage(this.env.SLACK_BOT_TOKEN, channel, rendered, {
      threadTs: threadTs ?? void 0,
      blocks: controlBlocks(rendered)
    });
  }
  /** Slack event_callback envelope: verify (front) → dedupe → filter → allowlist → queue. */
  async ingest(payload) {
    if (!payload || typeof payload !== "object" || payload.type !== "event_callback") {
      return json({ ok: true });
    }
    const eventId = typeof payload.event_id === "string" ? payload.event_id : "";
    if (!eventId) return json({ ok: true, ignored: "missing_event_id" });
    const duplicate = /* @__PURE__ */ __name(() => json({ ok: true, duplicate: true }), "duplicate");
    if (await this.store.statement(
      "SELECT 1 FROM relay_seen WHERE connection_id = ? AND event_key = ? AND expires_at > ?",
      eventId,
      Date.now()
    ).first()) return duplicate();
    const bot = await this.ensureBot();
    if (!bot) {
      console.log(JSON.stringify({ event: "ingest.auth_failed" }));
      return json({ ok: false, error: "auth_failed" }, 503);
    }
    const teamId = typeof payload.team_id === "string" && payload.team_id ? payload.team_id : bot.teamId || null;
    const appId = typeof payload.api_app_id === "string" && payload.api_app_id ? payload.api_app_id : null;
    const noteEvent = /* @__PURE__ */ __name(async () => {
      if (!await this.store.markSeen(eventId, Date.now())) return false;
      await this.store.touchEvent(teamId, appId);
      return true;
    }, "noteEvent");
    const ignored = /* @__PURE__ */ __name(async (reason) => await noteEvent() ? json({ ok: true, ignored: reason }) : duplicate(), "ignored");
    const ev = payload.event;
    if (!ev || typeof ev !== "object") return ignored("missing_event");
    const type = typeof ev.type === "string" ? ev.type : "";
    if (type !== "app_mention" && type !== "message") {
      return ignored("event_type");
    }
    const subtype = typeof ev.subtype === "string" ? ev.subtype : "";
    if (subtype && subtype !== "thread_broadcast") {
      return ignored("subtype");
    }
    if (ev.bot_id || ev.app_id) return ignored("bot");
    const userId = typeof ev.user === "string" ? ev.user : "";
    if (!userId || userId === bot.userId) return ignored("self");
    const channel = typeof ev.channel === "string" ? ev.channel : "";
    const ts = typeof ev.ts === "string" ? ev.ts : "";
    const rawText = typeof ev.text === "string" ? ev.text : "";
    if (!channel || !ts || !rawText) return ignored("missing_fields");
    const isDm = ev.channel_type === "im" || isDmChannel(channel);
    if (type === "message" && !isDm && subtype !== "thread_broadcast") {
      return ignored("channel_message");
    }
    let text = rawText;
    if (type === "app_mention" && bot.userId) {
      text = text.replace(new RegExp(`<@${bot.userId}(?:\\|[^>]+)?>`, "g"), " ");
    }
    text = text.trim();
    if (!text) return ignored("empty_text");
    const threadTs = eventThreadKey(channel, ev.thread_ts, ts);
    const links = await this.links();
    let link = links.find((entry) => entry.chat_jid === channel);
    let captured = false;
    if (!link) {
      const claim = await this.store.captureChat(channel, Date.now(), userId);
      captured = Boolean(claim);
      link = claim ?? (await this.links()).find((entry) => entry.chat_jid === channel);
    }
    if (!link) {
      if (!await noteEvent()) return duplicate();
      await this.sendText(channel, links.some((entry) => entry.chat_jid) ? "This OpenCode app is linked to another chat. Unlink its workspace in the dashboard to re-link." : "No workspace is linked to this Slack app. Link a workspace in the dashboard, then send a message here.", threadTs, false);
      return json({ ok: true, dropped: "not_allowlisted" });
    }
    const command = parseSlackCommand(text);
    const row = !command || command.action === "passthrough" && command.text !== "/status" ? this.queueRow(link, bot.botId, {
      id: ts,
      senderId: userId,
      text: command?.action === "passthrough" ? command.text : text,
      ts: Math.floor(Number(ts) || Date.now() / 1e3),
      threadTs
    }) : void 0;
    const accepted = await this.store.accept(
      eventId,
      link,
      Number(this.env.RATE_LIMIT_PER_MIN) || RATE_LIMIT_PER_MIN,
      row,
      teamId ? { key: teamId, cap: Number(this.env.TEAM_RATE_LIMIT_PER_MIN) || TEAM_RATE_LIMIT_PER_MIN } : void 0
    );
    if (captured) {
      await this.sendControlCard(channel, "Slack connected. Send a prompt to begin; !wake / !sleep / !autowake control power.", threadTs);
    }
    if (accepted.duplicate) return duplicate();
    await this.store.touchEvent(teamId, appId);
    if (accepted.limited) return json({ ok: true, dropped: "rate_limited" });
    if (row) {
      if (accepted.queued) this.wakeOnInbound(link, threadTs);
      return json({ ok: true, queued: accepted.queued, ...command ? { handled: "chat_command" } : {} });
    }
    if (command?.action === "passthrough") {
      await this.sendControlCard(channel, "Workspace controls \u2014 pick an action, or send a prompt:", threadTs);
      return json({ ok: true, handled: "chat_command", card: "controls" });
    }
    if (command) await this.handleChatCommand(link, command, channel, threadTs);
    return json({ ok: true, handled: "chat_command" });
  }
  queueRow(link, account, row) {
    return {
      link_id: link.link_id,
      account,
      wa_message_id: row.id,
      chat_jid: link.chat_jid,
      sender_id: row.senderId ?? null,
      thread_ts: row.threadTs ?? null,
      text: row.text,
      message_ts: row.ts,
      context_id: row.contextId ?? null,
      media_mime: null,
      media_name: null,
      media_voice: 0,
      media_meta: null
    };
  }
  wakeOnInbound(link, threadTs, retries) {
    if (!link.chat_jid || link.bind_pending || !link.auto_wake) return;
    const chat = link.chat_jid;
    this.ctx.waitUntil(this.store.claimWake(link.link_id, Date.now()).then(async (claimed) => {
      if (claimed) await this.autoWake(link.link_id, chat, threadTs, retries);
    }).catch(() => console.warn(JSON.stringify({ event: "wake.failed", link_id: link.link_id }))));
  }
  async autoWake(linkId, chat, threadTs, retries) {
    const result = await edgePower(this.env, "wake", crypto.randomUUID(), linkId, void 0, retries === 0 ? 4e3 : 15e3);
    if (result.status >= 200 && result.status < 300) {
      const edge = result.body.edge ?? {};
      if (!edge.already) await this.sendText(chat, "Starting the workspace\u2026", threadTs, true, retries);
      return;
    }
    await this.sendText(chat, powerFailureText(result), threadTs, true, retries);
  }
  async handleChatCommand(link, command, chat, threadTs) {
    console.log(JSON.stringify({ event: "chat.command", action: command.action, link_id: link.link_id }));
    if (command.action === "unknown") {
      await this.sendText(chat, HELP_LINE, threadTs);
      return;
    }
    if (command.action === "passthrough") return;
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
    const result = await edgePower(
      this.env,
      action,
      requestId,
      link.link_id,
      command.action === "auto_wake" ? command.enabled : void 0
    );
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
    const container = payload.container ?? {};
    const channelObj = payload.channel ?? {};
    const messageObj = payload.message ?? {};
    const userObj = payload.user ?? {};
    const channel = typeof channelObj.id === "string" ? channelObj.id : typeof container.channel_id === "string" ? container.channel_id : "";
    const userId = typeof userObj.id === "string" ? userObj.id : "";
    const messageTs = typeof messageObj.ts === "string" ? messageObj.ts : typeof container.message_ts === "string" ? container.message_ts : "";
    const dedupeKey = `int:${triggerId || `${channel}:${messageTs}:${actionId}:${value}`}:${actionTs}`;
    if (!await this.store.markSeen(dedupeKey, Date.now())) return json({ ok: true, duplicate: true });
    const link = (await this.links()).find((entry) => entry.chat_jid === channel);
    if (!link) {
      console.log(JSON.stringify({ event: "interactivity.dropped", chat: channel || null }));
      return json({ ok: true, dropped: "not_allowlisted" });
    }
    if (actionId.startsWith("oc_perm")) {
      return this.handlePermissionAction(link, {
        value,
        channel,
        userId,
        messageTs
      });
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
    if (!entry || entry.chat_jid !== ctx.channel || entry.card_id !== ctx.messageTs) return json({ ok: true, expired: true });
    const approve = choice === "allow";
    const result = await this.store.resolvePermission(entry, `perm-${entry.card_id}`, approve ? "\u{1F44D}" : "\u{1F44E}", false, ctx.userId || null);
    if (!result.claimed) return json({ ok: true, expired: true });
    if (result.queued) this.wakeOnInbound(link, entry.thread_ts);
    const mentionId = /^[A-Za-z0-9_-]+$/.test(ctx.userId) ? ctx.userId : "someone";
    const verdict = `${approve ? "Approved" : "Denied"} by <@${mentionId}>`;
    await updateMessage(
      this.env.SLACK_BOT_TOKEN,
      entry.chat_jid,
      entry.card_id,
      verdict,
      { blocks: cardTextBlocks(verdict) }
    );
    console.log(JSON.stringify({
      event: "perm.callback",
      choice,
      link_id: link.link_id,
      request_id: requestId
    }));
    await this.recordInteraction();
    return json({ ok: true, handled: "permission_callback", choice });
  }
  async handleControlAction(link, ctx) {
    const action = ctx.value.trim().toLowerCase();
    if (action === "wake" || action === "sleep") {
      await this.handleChatCommand(link, { action }, ctx.channel, ctx.threadTs);
      await this.recordInteraction();
      return json({ ok: true, handled: "control", action });
    }
    const mapped = {
      stop: "/stop",
      new: "/new",
      workspaces: "/workspaces",
      status: "/status"
    };
    const text = mapped[action];
    if (!text) return json({ ok: true, ignored: "action" });
    const id = `ctl-${ctx.triggerId || ctx.actionTs || `${ctx.messageTs}-${action}`}`;
    const bot = await this.ensureBot();
    const seq = await this.store.enqueue(this.queueRow(link, bot?.botId ?? this.env.CONNECTION_ID, {
      id,
      senderId: ctx.userId || null,
      text,
      ts: Math.floor(Date.now() / 1e3),
      threadTs: ctx.threadTs,
      contextId: null
    }));
    if (seq !== null) this.wakeOnInbound(link, ctx.threadTs);
    console.log(JSON.stringify({ event: "chat.command", action, link_id: link.link_id, via: "button" }));
    await this.recordInteraction();
    return json({ ok: true, handled: "control_action", action, queued: seq === null ? 0 : 1 });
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
  async agentUpdates(limit, timeoutSec, offset, presented, signal) {
    if (!presented) return json({ ok: false, error: "unauthorized" }, 401);
    const read = await this.store.readFeed(
      await sha256Hex(presented),
      this.env.LINK_ID ?? "",
      safeEqual(presented, this.env.BEARER_TOKEN),
      limit,
      timeoutSec,
      offset,
      signal
    );
    if (read.status === 401) return json({ ok: false, error: "unauthorized" }, 401);
    if (read.status === 499) return new Response(null, { status: 499 });
    if (read.status === 409) {
      return agentError(409, 1752041, "A newer poll replaced this one", "Run one poll at a time for each agent");
    }
    const { rows, cursor } = read;
    if (!rows.length) return json({ object: "whatsapp_agent_platform", entry: [], next_offset: cursor });
    const first = rows[0];
    const fromId = first.sender_id ?? first.chat_jid;
    const account = first.account || "slack";
    return json({
      object: "whatsapp_agent_platform",
      entry: [
        {
          id: account,
          changes: [
            {
              field: "messages",
              value: {
                messaging_product: "whatsapp",
                contacts: [{ wa_id: `user:${fromId}` }],
                messages: rows.map((row) => ({
                  from: `user:${row.sender_id ?? row.chat_jid}`,
                  id: row.wa_message_id,
                  timestamp: String(row.message_ts),
                  type: "text",
                  text: { body: row.text },
                  ...row.context_id ? { context: { id: row.context_id } } : {}
                })),
                statuses: []
              }
            }
          ]
        }
      ],
      next_offset: cursor
    });
  }
  async agentSend(body, presented) {
    const link = await this.feedLink(presented);
    if (!link) return json({ ok: false, error: "unauthorized" }, 401);
    const linkId = link.link_id;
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
    const participant = body.to === void 0 ? null : parseUserParticipant(body.to);
    if (body.to !== void 0 && !participant) {
      return agentError(
        400,
        131009,
        "Missing or malformed required fields",
        'Invalid participant format; expected "user:<slack user id>"'
      );
    }
    const replyTo = body.context?.message_id;
    const quoted = typeof replyTo === "string" ? await this.store.byMessageId(replyTo, linkId) : void 0;
    if (typeof replyTo === "string" && !quoted) {
      return agentError(
        400,
        131009,
        "Missing or malformed required fields",
        'Field "context.message_id" must be a ts issued to this feed'
      );
    }
    const target = quoted?.chat_jid ?? link.chat_jid;
    if (!target) {
      return agentError(
        400,
        131009,
        "Missing or malformed required fields",
        "This link has no chat yet; the user must message the app first"
      );
    }
    const threadTs = quoted ? quoted.thread_ts : null;
    const permRaw = body.opengitcode_permission?.request_id;
    const permRequestId = typeof permRaw === "string" && permRaw.length > 0 && permRaw.length <= 200 ? permRaw : "";
    const rendered = withAgentMark(waToSlackMrkdwn(text));
    const blocks = permRequestId ? permissionBlocks(rendered, permRequestId) : void 0;
    const sent = await postMessage(this.env.SLACK_BOT_TOKEN, target, rendered, {
      threadTs: threadTs ?? void 0,
      blocks
    });
    if (!sent.ok) {
      if (sent.status === 429) {
        return agentError(503, 131016, "Not accepted for delivery", "rate limited", {
          "Retry-After": String(Math.max(Math.ceil(sent.retryAfter ?? 3), 1))
        });
      }
      return agentError(503, 131016, "Not accepted for delivery", sent.error ?? "slack send failed", {
        "Retry-After": "3"
      });
    }
    const rawTs = sent.data?.ts;
    const id = typeof rawTs === "string" && rawTs ? rawTs : `ts-${Date.now()}`;
    if (permRequestId) {
      try {
        await this.store.putPermission(
          linkId,
          permRequestId,
          permRequestId,
          target,
          id,
          null,
          Date.now() + this.permTtlMs(),
          threadTs
        );
      } catch (error) {
        await updateMessage(
          this.env.SLACK_BOT_TOKEN,
          target,
          id,
          "Approval unavailable",
          { blocks: cardTextBlocks("Approval unavailable"), maxRetries: 0 }
        );
        throw error;
      }
      console.log(JSON.stringify({ event: "perm.sent", link_id: linkId, request_id: permRequestId }));
    }
    if (quoted) {
      await this.closeProgress(linkId, quoted.wa_message_id, target, true);
    } else {
      const { results } = await this.store.progressForLink(linkId, 6);
      for (const entry of results) await this.closeProgress(linkId, entry.prompt_id, entry.chat_jid, false);
    }
    return json({
      messaging_product: "whatsapp",
      contacts: [{ input: body.to, wa_id: participant ? `user:${participant}` : `user:${quoted?.sender_id ?? target}` }],
      messages: [{ id }]
    });
  }
  async agentStatus(body, presented) {
    const link = await this.feedLink(presented);
    if (!link) return json({ ok: false, error: "unauthorized" }, 401);
    const linkId = link.link_id;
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
    const row = await this.store.byMessageId(messageId, linkId);
    if (!row) {
      return agentError(400, 131009, "Missing or malformed required fields", 'Field "message_id" must be a ts issued by this platform');
    }
    if (body.opengitcode_progress === null) {
      await this.closeProgress(linkId, messageId, row.chat_jid, true);
      return json({ success: true });
    }
    if (!typing) return json({ success: true });
    const progress = typeof body.opengitcode_progress === "string" ? body.opengitcode_progress.trim().slice(0, 2e3) : "";
    const clean = progress.replace(/`([^`\n]*)`/g, (_m, inner) => `\`${inner.replace(/__/g, "_")}\``);
    const frame = withAgentMark(waToSlackMrkdwn(clean || "Working\u2026"));
    const generation = await this.store.stageProgress(row, frame, Date.now(), this.placeholderTtlMs());
    if (generation !== null) await this.showProgress(linkId, messageId, { frame, generation });
    return json({ success: true });
  }
  async showProgress(linkId, prompt, first) {
    const key = `progress:${prompt}`;
    const owner = await this.store.acquireLease(linkId, key, Date.now(), 3e4);
    if (!owner) return;
    try {
      for (let turn = 0; turn < 2; turn++) {
        let entry = await this.store.placeholder(linkId, prompt);
        if (!entry?.pending_frame || entry.closed_at || entry.generation <= entry.applied_generation) break;
        if (entry.message_id) {
          const delay = (entry.edited_at ?? 0) + this.coalesceMs() - Date.now();
          if (delay > 0) {
            await sleep2(delay);
            entry = await this.store.placeholder(linkId, prompt);
            if (!entry?.pending_frame || entry.closed_at || entry.generation <= entry.applied_generation) break;
          }
        } else if (first && turn === 0) {
          entry = { ...entry, pending_frame: first.frame, generation: first.generation };
        }
        if (!await this.applyProgress(entry, owner)) break;
      }
    } finally {
      await this.store.releaseLease(linkId, key, owner);
    }
    if (first) {
      const latest = await this.store.placeholder(linkId, prompt);
      if (latest?.pending_frame && latest.generation > latest.applied_generation) {
        this.ctx.waitUntil(this.showProgress(linkId, prompt).catch(() => {
        }));
      }
    }
  }
  async applyProgress(entry, owner) {
    const frame = entry.pending_frame;
    const token = this.env.SLACK_BOT_TOKEN;
    const options = { blocks: progressBlocks(frame), maxRetries: 0 };
    if (entry.message_id) {
      if (entry.frame === frame) {
        await this.store.saveProgress(entry, owner, entry.message_id, Date.now());
        return true;
      }
      const edited = await updateMessage(token, entry.chat_jid, entry.message_id, frame, options);
      if (edited.ok) {
        await this.store.saveProgress(entry, owner, entry.message_id, Date.now());
        return true;
      }
      if (edited.error !== "message_not_found") return false;
    }
    const posted = await postMessage(token, entry.chat_jid, frame, { ...options, threadTs: entry.thread_ts });
    const id = posted.data?.ts;
    if (!posted.ok || typeof id !== "string") return false;
    const saved = await this.store.saveProgress(entry, owner, id, Date.now()).catch(() => null);
    if (!saved?.meta.changes) await deleteMessage(token, entry.chat_jid, id, 0);
    return Boolean(saved?.meta.changes);
  }
  async closeProgress(linkId, prompt, chat, wait, expiry) {
    if (expiry === void 0) await this.store.closeMarker(linkId, prompt, chat, Date.now());
    const key = `progress:${prompt}`;
    let owner = null;
    for (let i = 0; i < (wait ? 6 : 1); i++) {
      if (i) await sleep2(150 * i);
      owner = await this.store.acquireLease(linkId, key, Date.now(), 3e4);
      if (owner) break;
    }
    if (!owner) return false;
    try {
      const current = await this.store.placeholder(linkId, prompt);
      if (!current?.message_id || expiry !== void 0 && current.expires_at > expiry) return false;
      const result = await deleteMessage(this.env.SLACK_BOT_TOKEN, current.chat_jid, current.message_id, 0);
      if (!result.ok && result.error !== "message_not_found") return false;
      return (await this.store.clearProgress(current, owner)).meta.changes > 0;
    } finally {
      await this.store.releaseLease(linkId, key, owner);
    }
  }
  async catchup() {
    const now = Date.now();
    const owner = await this.store.acquireLease("", "sweep", now, 9e4);
    if (!owner) return json({ ok: true, busy: true, trimmed: 0, placeholders_expired: 0, perm_expired: 0, binds_expired: 0 });
    try {
      const [trimmed] = await this.store.prune(now);
      const { bindsExpired, pending } = await this.store.maintenance(now);
      const { results: permissions } = await this.store.expiredPermissions(now, 3);
      const links = permissions.length ? await this.links() : [];
      let checks = 40 - pending.length * 3;
      let permExpired = 0;
      let placeholdersExpired = 0;
      for (const entry of permissions) {
        if (Date.now() - now >= 16e3) break;
        checks -= 5;
        const result = await this.store.resolvePermission(entry, `perm-timeout-${entry.card_id}`, "\u{1F44E}", true);
        if (!result.claimed) continue;
        const link = links.find((row) => row.link_id === entry.link_id && row.chat_jid === entry.chat_jid);
        if (link && result.queued) this.wakeOnInbound(link, entry.thread_ts, 0);
        await updateMessage(
          this.env.SLACK_BOT_TOKEN,
          entry.chat_jid,
          entry.card_id,
          "Expired",
          { blocks: cardTextBlocks("Expired"), maxRetries: 0 }
        );
        permExpired++;
      }
      const { results: placeholders } = await this.store.expiredProgress(now, Math.min(10, Math.floor(checks / 5)));
      for (const entry of placeholders) {
        if (Date.now() - now >= 16e3) break;
        if (await this.closeProgress(entry.link_id, entry.prompt_id, entry.chat_jid, false, now)) placeholdersExpired++;
      }
      for (const { link_id: id, chat_jid: chat, auto_wake: autoWake, attempts, thread_ts: thread } of pending) {
        if (Date.now() - now >= 16e3) break;
        if (autoWake && attempts < 3) {
          if (await this.store.attemptRetry(id, chat, Date.now())) await this.autoWake(id, chat, thread, 0);
          continue;
        }
        const claimed = await this.store.claimNotice(id, chat, Date.now());
        if (!claimed.length) continue;
        const text = autoWake ? "The workspace didn't come up. Reply !wake or check the dashboard." : "OpenCode isn't running. Reply !wake to start it, or open the dashboard.";
        const sent = await this.sendText(chat, text, thread, true, 0);
        await this.store.finishNotice(id, claimed, sent.ok);
      }
      return json({
        ok: true,
        trimmed: trimmed.meta.changes,
        placeholders_expired: placeholdersExpired,
        perm_expired: permExpired,
        binds_expired: bindsExpired
      });
    } finally {
      await this.store.releaseLease("", "sweep", owner);
    }
  }
  health() {
    return Response.json({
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
    const [identity, metrics, counts] = await Promise.all([this.ensureBot(true), this.store.metrics(), this.store.counts()]);
    const now = Date.now();
    const iso = /* @__PURE__ */ __name((at) => at ? new Date(at).toISOString() : null, "iso");
    const lastPoll = links.reduce((last, link) => Math.max(last, link.last_poll_at ?? 0), 0);
    return json({
      ok: true,
      relay: "slack",
      connection: identity ? "open" : "auth_failed",
      bot: identity?.username ? `@${identity.username}` : null,
      bot_id: identity?.botId ?? null,
      bot_user_id: identity?.userId ?? null,
      team_id: identity?.teamId || metrics?.team_id || null,
      team_name: identity?.teamName ?? null,
      team_url: identity?.teamUrl ?? null,
      app_id: metrics?.app_id ?? null,
      signature_failures: metrics?.signature_failures ?? 0,
      url_verifications: metrics?.url_verifications ?? 0,
      last_event_at: iso(metrics?.last_event_at),
      last_verification_at: iso(metrics?.last_verification_at),
      last_interaction_at: iso(metrics?.last_interaction_at),
      last_signature_failure_at: iso(metrics?.last_signature_failure_at),
      queue_depth: counts?.queued ?? 0,
      placeholder_count: counts?.placeholders ?? 0,
      last_poll_at: lastPoll || null,
      links: links.map((link) => ({
        link_id: link.link_id,
        chat_jid: link.chat_jid,
        auto_wake: Boolean(link.auto_wake),
        bind_pending: Boolean(link.bind_pending) && !link.chat_jid && (link.bind_expires_at ?? 0) > now,
        bind_unconfirmed: Boolean(link.bind_pending && link.chat_jid),
        bind_expires_at: link.bind_expires_at,
        workspace_id: link.workspace_id
      }))
    });
  }
  async send(text, to) {
    const chat = to ?? (await this.primaryLink())?.chat_jid;
    if (!chat) return json({ ok: false, error: "no linked chat" }, 404);
    const rendered = waToSlackMrkdwn(text);
    const sent = await postMessage(this.env.SLACK_BOT_TOKEN, chat, rendered);
    return sent.ok ? json({ ok: true, jid: chat, messageId: sent.data?.ts, text: rendered }) : json({ ok: false, error: sent.error ?? "send failed" }, sent.status || 503);
  }
  async respond(text) {
    const chat = (await this.primaryLink())?.chat_jid;
    if (!chat) return json({ ok: false, error: "no inbound message to reply to" }, 404);
    return this.send(text ?? "Received.", chat);
  }
  async messagesList(after = 0) {
    const primary = await this.primaryLink();
    const rows = primary ? (await this.store.after(primary.link_id, Number.isFinite(after) ? after : 0, 100)).results : [];
    const messages = rows.map(({ seq, account, wa_message_id, chat_jid, sender_id, thread_ts, text, message_ts, context_id }) => ({ seq, account, wa_message_id, chat_jid, sender_id, thread_ts, text, message_ts, context_id }));
    return json({ ok: true, connection: "open", messages });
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
    const next = /* @__PURE__ */ new Map();
    for (const raw of list) {
      const row = raw;
      const id = typeof row?.link_id === "string" ? row.link_id.trim().slice(0, 64) : "";
      const hash = typeof row?.bearer_hash === "string" ? row.bearer_hash.trim().toLowerCase() : "";
      if (!id || !/^[0-9a-f]{64}$/.test(hash)) {
        return json({ ok: false, error: "each link needs link_id and a sha-256 bearer_hash" }, 400);
      }
      const bindPending = row?.bind_pending === true;
      next.set(id, {
        link_id: id,
        feed_id: typeof row?.feed_id === "string" ? row.feed_id : "",
        bearer_hash: hash,
        chat_jid: typeof row?.chat_jid === "string" && row.chat_jid ? row.chat_jid : null,
        auto_wake: row?.auto_wake === false ? 0 : 1,
        workspace_id: typeof row?.workspace_id === "string" && row.workspace_id ? row.workspace_id : null,
        bind_pending: bindPending ? 1 : 0,
        bind_expires_at: typeof row?.bind_expires_at === "number" ? row.bind_expires_at : bindPending ? Date.now() + BIND_WINDOW_MS : null
      });
    }
    const previous = await this.links();
    const current = await this.store.syncLinks(version, [...next.values()], true);
    if (version < current) return json({ ok: true, applied: false, stale: true, version: current });
    for (const prior of previous) {
      const link = next.get(prior.link_id);
      if (!prior.bind_pending || !link?.auto_wake || link.bind_pending || !link.chat_jid || link.chat_jid !== prior.chat_jid) continue;
      const queued = await this.store.firstPending(link.link_id, link.chat_jid);
      if (queued) this.wakeOnInbound({ ...prior, ...link }, queued.thread_ts);
    }
    return json({ ok: true, applied: true, version, links: next.size });
  }
  async bind(operationId, workspaceName, _repoName, linkId, _connectionId) {
    const primary = await this.primaryLink();
    const target = linkId ?? primary?.link_id;
    if (!target) return json({ ok: false, error: "no link" }, 404);
    const now = Date.now();
    const bound = await this.store.bind(target, operationId || null, now);
    if (!bound) {
      const current = (await this.links()).find((link) => link.link_id === target);
      return current ? json({ ok: true, operation_id: operationId }) : json({ ok: false, error: "no link" }, 404);
    }
    const chat = bound.chat_jid;
    if (chat && workspaceName) {
      await this.sendControlCard(
        chat,
        `Bound to workspace "${workspaceName.replace(/[\r\n]+/g, " ").slice(0, 80)}". Send a prompt to begin.`
      );
    }
    return json({ ok: true, operation_id: operationId, boundAt: bound.bound_at, bindCursor: bound.bind_cursor, connection: "open" });
  }
  async groupCreate(body) {
    const id = typeof body?.link_id === "string" ? body.link_id.trim().slice(0, 64) : "";
    const chat = (id ? (await this.links()).find((link) => link.link_id === id) : await this.primaryLink())?.chat_jid;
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
};

// ../../../workspaces/.opencode-persistent/opencode/worktree/d8a9ba/do-free-relays/relay/slack/src/index.ts
var FEED_ROUTES = /* @__PURE__ */ new Set(["/agent/v1/updates", "/agent/v1/messages", "/agent/v1/statuses"]);
function presentedBearer(url, req) {
  const header = req.headers.get("authorization");
  if (header?.startsWith("Bearer ")) return header.slice("Bearer ".length).trim() || null;
  return url.searchParams.get("s");
}
__name(presentedBearer, "presentedBearer");
function secretEquals(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
__name(secretEquals, "secretEquals");
function authorized(url, req, env) {
  const presented = presentedBearer(url, req);
  return Boolean(presented) && (secretEquals(presented, env.BEARER_TOKEN) || Boolean(env.CONNECTION_TOKEN) && secretEquals(presented, env.CONNECTION_TOKEN));
}
__name(authorized, "authorized");
function json2(data, status = 200) {
  return Response.json(data, { status });
}
__name(json2, "json");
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
async function objectBody(req) {
  const value = await req.json().catch(() => null);
  return value && typeof value === "object" && !Array.isArray(value) ? value : null;
}
__name(objectBody, "objectBody");
async function verifyAndEcho(relay, payload, route) {
  if (payload.type !== "url_verification") return null;
  if (typeof payload.challenge !== "string") return json2({ ok: false, error: "invalid challenge" }, 400);
  await relay.recordVerification(route);
  return json2({ challenge: payload.challenge });
}
__name(verifyAndEcho, "verifyAndEcho");
var index_default = {
  async fetch(req, env, ctx) {
    try {
      const url = new URL(req.url);
      const relay = new SlackRelay(env, ctx);
      if (url.pathname === "/internal/sweep") {
        if (req.method !== "POST") return json2({ ok: false, error: "POST only" }, 405);
        if (!sweepAuthorized(req, env.SWEEP_SECRET)) return json2({ ok: false, error: "unauthorized" }, 401);
        ctx.waitUntil(relay.catchup().catch(() => console.warn(JSON.stringify({ event: "sweep.failed" }))));
        return json2({ ok: true }, 202);
      }
      if (url.pathname === "/webhook" || url.pathname === "/interactivity") {
        const route = url.pathname.slice(1);
        if (req.method !== "POST") return json2({ ok: false, error: "POST only" }, 405);
        const raw = await req.text();
        if (!await verifySlackSignature(req, raw, env.SLACK_SIGNING_SECRET)) {
          await relay.recordSignatureFailure(route).catch(() => {
          });
          return json2({ ok: false, error: "unauthorized" }, 401);
        }
        if (route === "webhook") {
          let body;
          try {
            const parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("bad body");
            body = parsed;
          } catch {
            return json2({ ok: false, error: "bad json" }, 400);
          }
          const verification2 = await verifyAndEcho(relay, body, route);
          if (verification2) return verification2;
          return await relay.ingest(body);
        }
        const contentType = (req.headers.get("content-type") ?? "").toLowerCase();
        let payload;
        try {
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
        const verification = await verifyAndEcho(relay, payload, route);
        if (verification) return verification;
        return await relay.handleInteractivity(payload);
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
        case "/inject": {
          if (env.ALLOW_INJECT !== "1") return json2({ ok: false, error: "not found" }, 404);
          if (req.method !== "POST") return json2({ ok: false, error: "POST only" }, 405);
          return await relay.ingest(await objectBody(req));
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
          return await relay.agentUpdates(limit, timeout, offsetRaw === null ? null : Number(offsetRaw), presentedBearer(url, req), req.signal);
        }
        case "/agent/v1/messages":
          if (req.method !== "POST") {
            return agentError2(400, 131009, "Missing or malformed required fields", "POST /agent/v1/messages requires a JSON body");
          }
          return await relay.agentSend(await objectBody(req), presentedBearer(url, req));
        case "/agent/v1/statuses":
          if (req.method !== "POST") {
            return agentError2(400, 131009, "Missing or malformed required fields", "POST /agent/v1/statuses requires a JSON body");
          }
          return await relay.agentStatus(await objectBody(req), presentedBearer(url, req));
        case "/links/sync":
          if (req.method !== "POST") return json2({ ok: false, error: "POST only" }, 405);
          return await relay.linksSync(await objectBody(req));
        case "/agent/v1/bind": {
          if (req.method !== "POST") return json2({ ok: false, error: "POST only" }, 405);
          const body = await objectBody(req);
          return await relay.bind(
            typeof body?.operation_id === "string" ? body.operation_id : void 0,
            typeof body?.workspace_name === "string" ? body.workspace_name : void 0,
            typeof body?.repo_full_name === "string" ? body.repo_full_name : void 0,
            typeof body?.link_id === "string" ? body.link_id : void 0,
            typeof body?.connection_id === "string" ? body.connection_id : void 0
          );
        }
        case "/group-create":
          if (req.method !== "POST") return json2({ ok: false, error: "POST only" }, 405);
          return await relay.groupCreate(await objectBody(req));
        case "/group-rename":
          if (req.method !== "POST") return json2({ ok: false, error: "POST only" }, 405);
          return await relay.groupRename(await objectBody(req));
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
    } catch {
      console.error(JSON.stringify({ event: "slack.request_failed" }));
      return json2({ ok: false, phase: "worker-fetch", error: "relay request failed" }, 500);
    }
  }
};
export {
  index_default as default
};
//# sourceMappingURL=index.js.map
