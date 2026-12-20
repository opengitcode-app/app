var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// ../../../workspaces/.opencode-persistent/opencode/worktree/d8a9ba/do-free-relays/relay/shared/schema.ts
var D1_BUNDLE_MARKER = "opengitcode-relay-d1-v1";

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

// ../../../workspaces/.opencode-persistent/opencode/worktree/d8a9ba/do-free-relays/relay/telegram/src/inbound-queue.ts
function parseChatCommand(text) {
  switch (text.trim().toLowerCase()) {
    case "/wake":
      return { action: "wake" };
    case "/link":
      return { action: "link" };
    case "/sleep":
      return { action: "sleep" };
    case "/autowake":
    case "/auto-wake":
      return { action: "auto_wake" };
    case "/autowake on":
    case "/auto-wake on":
      return { action: "auto_wake", enabled: true };
    case "/autowake off":
    case "/auto-wake off":
      return { action: "auto_wake", enabled: false };
    default:
      return null;
  }
}
__name(parseChatCommand, "parseChatCommand");
var MAX_MEDIA_BYTES = 20 * 1024 * 1024;
function tgMedia(msg) {
  if (!msg) return null;
  const photos = msg.photo;
  const voice = msg.voice;
  const audio = msg.audio;
  const video = msg.video;
  const videoNote = msg.video_note;
  const document = msg.document;
  const pick = /* @__PURE__ */ __name((fileRef, mime, name, voiceFlag, seconds, fileLength) => fileRef ? { mime, name, voice: voiceFlag, seconds, fileLength, fileRef } : null, "pick");
  if (photos?.length) {
    const last = photos[photos.length - 1];
    return pick(last.file_id, "image/jpeg", null, false, null, last.file_size ?? null);
  }
  if (voice) {
    return pick(voice.file_id, voice.mime_type ?? "audio/ogg", null, true, voice.duration ?? null, voice.file_size ?? null);
  }
  if (audio) {
    return pick(audio.file_id, audio.mime_type ?? "audio/mpeg", audio.file_name ?? audio.title ?? null, false, audio.duration ?? null, audio.file_size ?? null);
  }
  if (video) {
    return pick(video.file_id, video.mime_type ?? "video/mp4", video.file_name ?? null, false, video.duration ?? null, video.file_size ?? null);
  }
  if (videoNote) {
    return pick(videoNote.file_id, videoNote.mime_type ?? "video/mp4", null, false, videoNote.duration ?? null, videoNote.file_size ?? null);
  }
  if (document) {
    return pick(document.file_id, document.mime_type ?? "application/octet-stream", document.file_name ?? null, false, null, document.file_size ?? null);
  }
  return null;
}
__name(tgMedia, "tgMedia");
function mediaBody(media) {
  const dur = media.seconds ? ` ${Math.floor(media.seconds / 60)}:${String(media.seconds % 60).padStart(2, "0")}` : "";
  if (media.voice) return `[Voice note ${media.mime}${dur}]`;
  if (media.mime.startsWith("image/")) return `[Photo ${media.mime}]`;
  if (media.mime.startsWith("video/")) return `[Video ${media.mime}${dur}]`;
  if (media.mime.startsWith("audio/")) return `[Audio ${media.mime}${dur}]`;
  return media.name ? `[Document ${media.name} ${media.mime}]` : `[File ${media.mime}]`;
}
__name(mediaBody, "mediaBody");
function telegramQueueRow(linkId, account, chat, row) {
  const media = row.media && (row.media.fileLength ?? 0) <= MAX_MEDIA_BYTES ? row.media : null;
  return {
    account,
    link_id: linkId,
    wa_message_id: row.id,
    chat_jid: chat,
    sender_id: null,
    thread_ts: null,
    text: row.text || (media ? mediaBody(media) : row.media ? "[attachment too large]" : ""),
    message_ts: row.ts,
    context_id: null,
    media_mime: media?.mime ?? null,
    media_name: media?.name ?? null,
    media_voice: media?.voice ? 1 : 0,
    media_meta: media ? JSON.stringify({ file_id: media.fileRef }) : null
  };
}
__name(telegramQueueRow, "telegramQueueRow");

// ../../../workspaces/.opencode-persistent/opencode/worktree/d8a9ba/do-free-relays/relay/telegram/src/render.ts
var escapeHtml = /* @__PURE__ */ __name((s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"), "escapeHtml");
function waToTelegramHtml(md) {
  return md.split(/(```[\s\S]*?```)/g).map((part) => {
    if (part.startsWith("```") && part.endsWith("```") && part.length >= 6) {
      const inner = part.slice(3, -3).replace(/^[\w+-]*\n/, "").replace(/\n$/, "");
      return `<pre>${escapeHtml(inner)}</pre>`;
    }
    return part.split(/(`[^`\n]*`)/g).map((seg) => {
      if (seg.length >= 2 && seg.startsWith("`") && seg.endsWith("`")) {
        return `<code>${escapeHtml(seg.slice(1, -1))}</code>`;
      }
      return escapeHtml(seg).replace(/\*([^*\n]+)\*/g, "<b>$1</b>").replace(/(^|[\s(])_([^_\n]+)_(?=$|[\s).,!?:;])/g, "$1<i>$2</i>").replace(/~([^~\n]+)~/g, "<s>$1</s>");
    }).join("");
  }).join("");
}
__name(waToTelegramHtml, "waToTelegramHtml");
function withAgentMark(text) {
  if (text.includes("\u2728")) return text;
  const first = [...text][0] ?? "";
  if (first !== "`" && /[\u{2190}-\u{2BFF}\u{1F000}-\u{1FAFF}]/u.test(first)) return text;
  return text.startsWith("`") ? "`\u2728 " + text.slice(1) : "\u2728 " + text;
}
__name(withAgentMark, "withAgentMark");
function stripWaMarkup(md) {
  return md.replace(/```[\w+-]*\n?([\s\S]*?)```/g, "$1").replace(/`([^`\n]*)`/g, "$1").replace(/\*([^*\n]+)\*/g, "$1").replace(/(^|[\s(])_([^_\n]+)_(?=$|[\s).,!?:;])/g, "$1$2").replace(/~([^~\n]+)~/g, "$1");
}
__name(stripWaMarkup, "stripWaMarkup");

// ../../../workspaces/.opencode-persistent/opencode/worktree/d8a9ba/do-free-relays/relay/telegram/src/telegram.ts
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
__name(sleep, "sleep");
async function callBot(token, method, body, maxRetries = 2) {
  for (let attempt = 0; ; attempt++) {
    let res;
    try {
      res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: body === void 0 ? void 0 : JSON.stringify(body),
        signal: AbortSignal.timeout(maxRetries === 0 ? 3500 : 1e4)
      });
    } catch {
      if (attempt >= maxRetries) return { ok: false, status: 0 };
      await sleep(1e3 * (attempt + 1));
      continue;
    }
    const json2 = await res.json().catch(() => ({}));
    const retryAfter = json2.parameters?.retry_after;
    if (res.status === 429 && retryAfter && attempt < maxRetries) {
      await sleep(Math.min(retryAfter, 30) * 1e3);
      continue;
    }
    return {
      ok: res.ok && json2.ok === true,
      status: res.status,
      result: json2.result,
      description: json2.description,
      retryAfter
    };
  }
}
__name(callBot, "callBot");
async function getMe(token) {
  const r = await callBot(token, "getMe");
  const result = r.result;
  return result?.id && result.username ? { id: result.id, username: result.username } : null;
}
__name(getMe, "getMe");
var RICH_LIMIT = 3800;
async function sendMessage(token, chatId, text, rich = false, replyMarkup, maxRetries) {
  const markup = replyMarkup ? { reply_markup: replyMarkup } : {};
  if (!rich) return callBot(token, "sendMessage", { chat_id: chatId, text: text.slice(0, 4096), ...markup }, maxRetries);
  const html = waToTelegramHtml(text);
  if (html.length <= RICH_LIMIT) {
    const res = await callBot(token, "sendMessage", {
      chat_id: chatId,
      text: html,
      parse_mode: "HTML",
      link_preview_options: { is_disabled: true },
      ...markup
    }, maxRetries);
    if (res.ok || res.status !== 400) return res;
  }
  return callBot(token, "sendMessage", { chat_id: chatId, text: stripWaMarkup(text).slice(0, 4096), ...markup }, maxRetries);
}
__name(sendMessage, "sendMessage");
async function answerCallbackQuery(token, callbackQueryId, text) {
  return callBot(token, "answerCallbackQuery", {
    callback_query_id: callbackQueryId,
    text: text.slice(0, 200)
  });
}
__name(answerCallbackQuery, "answerCallbackQuery");
async function clearKeyboard(token, chatId, messageId, maxRetries) {
  return callBot(token, "editMessageReplyMarkup", { chat_id: chatId, message_id: messageId }, maxRetries);
}
__name(clearKeyboard, "clearKeyboard");
async function editMessageText(token, chatId, messageId, text, rich = false, maxRetries) {
  const plain = { chat_id: chatId, message_id: messageId, text: text.slice(0, 4096) };
  if (!rich) return callBot(token, "editMessageText", plain, maxRetries);
  const html = waToTelegramHtml(text);
  if (html.length <= RICH_LIMIT) {
    const res = await callBot(token, "editMessageText", {
      ...plain,
      text: html,
      parse_mode: "HTML",
      link_preview_options: { is_disabled: true }
    }, maxRetries);
    if (res.ok || res.status !== 400) return res;
  }
  return callBot(token, "editMessageText", {
    ...plain,
    text: stripWaMarkup(text).slice(0, 4096)
  }, maxRetries);
}
__name(editMessageText, "editMessageText");
async function deleteMessage(token, chatId, messageId, maxRetries) {
  return callBot(token, "deleteMessage", { chat_id: chatId, message_id: messageId }, maxRetries);
}
__name(deleteMessage, "deleteMessage");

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

// ../../../workspaces/.opencode-persistent/opencode/worktree/d8a9ba/do-free-relays/relay/telegram/src/index.ts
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
function json(data, status = 200) {
  const code = typeof status === "number" ? status : status.status;
  return Response.json(data, { status: code });
}
__name(json, "json");
async function objectBody(req) {
  const value = await req.json().catch(() => null);
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value : null;
}
__name(objectBody, "objectBody");
async function sha256Hex(value) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
}
__name(sha256Hex, "sha256Hex");
function agentError(status, code, message, details, headers) {
  return Response.json(
    {
      error: {
        message: `(#${code}) ${message}`,
        type: "OAuthException",
        code,
        ...details ? { error_data: { messaging_product: "whatsapp", details } } : {},
        fbtrace_id: "tg-relay"
      }
    },
    { status, headers }
  );
}
__name(agentError, "agentError");
function parseUserParticipant(value) {
  if (typeof value !== "string") return null;
  const match = /^user:(-?\d+)$/.exec(value);
  return match ? match[1] : null;
}
__name(parseUserParticipant, "parseUserParticipant");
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
var PLACEHOLDER_TTL_MS = 10 * 6e4;
var RATE_LIMIT_PER_MIN = 60;
var PERM_TTL_MS = 10 * 6e4;
var PERM_EMOJI = { once: "\u{1F44D}", always: "\u2705", reject: "\u{1F44E}" };
var PERM_CHOICE_TEXT = {
  once: "Approved once",
  always: "Approved always",
  reject: "Rejected"
};
function randomHex(bytes) {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return Array.from(buf, (b) => b.toString(16).padStart(2, "0")).join("");
}
__name(randomHex, "randomHex");
function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
__name(wait, "wait");
var TelegramRelay = class {
  constructor(env, ctx) {
    this.env = env;
    this.ctx = ctx;
    this.store = new ProviderStore(env.RELAY_DB, env.CONNECTION_ID);
  }
  env;
  ctx;
  static {
    __name(this, "TelegramRelay");
  }
  store;
  async ensureBot() {
    const tokenHash = await sha256Hex(this.env.BOT_TOKEN);
    const cached = await this.store.botIdentity();
    if (cached) {
      const bot2 = JSON.parse(cached);
      if (bot2.tokenHash === tokenHash) return bot2;
    }
    const bot = await getMe(this.env.BOT_TOKEN);
    if (bot) await this.store.saveBot(bot, tokenHash);
    return bot;
  }
  async initialLink() {
    const id = this.env.LINK_ID?.trim();
    if (id && this.env.BEARER_TOKEN) await this.store.initializeLink(id, await sha256Hex(this.env.BEARER_TOKEN));
  }
  async links() {
    const { results } = await this.store.links();
    return results;
  }
  async primaryLink() {
    let links = await this.links();
    if (!links.length) {
      await this.initialLink();
      links = await this.links();
    }
    return links.find((link) => link.link_id === this.env.LINK_ID) ?? links[0];
  }
  async feedLink(presented) {
    if (!presented) return null;
    const hash = await sha256Hex(presented);
    const primary = this.env.LINK_ID ?? "";
    const link = await this.store.findFeed(hash, primary);
    if (link || !secretEquals(presented, this.env.BEARER_TOKEN)) return link;
    await this.initialLink();
    return this.store.findFeed(hash, primary);
  }
  // ---------- webhook ingest ----------
  /** POST /webhook — Telegram update. Verify → dedupe → allowlist → queue. */
  async ingest(update) {
    if (!update || typeof update.update_id !== "number" || !Number.isSafeInteger(update.update_id)) return json({ ok: true });
    const eventKey = String(update.update_id);
    const duplicate = /* @__PURE__ */ __name(() => json({ ok: true, duplicate: true }), "duplicate");
    if (await this.store.statement(
      "SELECT 1 FROM relay_seen WHERE connection_id = ? AND event_key = ? AND expires_at > ?",
      eventKey,
      Date.now()
    ).first()) return duplicate();
    const callback = update.callback_query;
    if (callback) return this.handlePermissionCallback(eventKey, callback);
    const msg = update.message;
    const chatId = msg?.chat?.id;
    const media = tgMedia(msg);
    const text = typeof msg?.text === "string" ? msg.text : typeof msg?.caption === "string" ? msg.caption : "";
    if (!chatId || !text && !media) return await this.store.markSeen(eventKey, Date.now()) ? json({ ok: true }) : duplicate();
    const chat = String(chatId);
    let link = (await this.links()).find((entry) => entry.chat_jid === chat);
    let captured = false;
    if (!link) {
      const claimed = await this.store.captureChat(chat, Date.now());
      captured = Boolean(claimed);
      link = claimed ?? (await this.links()).find((entry) => entry.chat_jid === chat);
    }
    if (!link) {
      if (!await this.store.markSeen(eventKey, Date.now())) return duplicate();
      console.log(JSON.stringify({ event: "ingest.dropped", chat, update_id: update.update_id }));
      return json({ ok: true, dropped: "not_allowlisted" });
    }
    const command = parseChatCommand(text);
    const bot = command ? null : await this.ensureBot();
    const row = command ? void 0 : telegramQueueRow(link.link_id, bot ? String(bot.id) : "", chat, {
      id: String(msg?.message_id ?? update.update_id),
      text,
      ts: msg?.date ?? Math.floor(Date.now() / 1e3),
      media
    });
    const accepted = await this.store.accept(eventKey, link, Number(this.env.RATE_LIMIT_PER_MIN) || RATE_LIMIT_PER_MIN, row);
    if (captured) {
      console.log(JSON.stringify({ event: "bind.chat_captured", chat, link_id: link.link_id }));
      await sendMessage(
        this.env.BOT_TOKEN,
        chat,
        "Telegram connected. Send a prompt to begin; /wake /sleep /autowake control power."
      );
    }
    if (accepted.duplicate) return duplicate();
    if (accepted.limited) {
      console.log(JSON.stringify({ event: "ingest.rate_limited", chat, update_id: update.update_id }));
      return json({ ok: true, dropped: "rate_limited" });
    }
    if (command) {
      await this.handleChatCommand(link, command, chat);
      return json({ ok: true, handled: "chat_command" });
    }
    if (accepted.queued) this.wakeOnInbound(link);
    return json({ ok: true, queued: accepted.queued });
  }
  wakeOnInbound(link, retries) {
    if (!link.auto_wake || !link.chat_jid) return;
    const chat = link.chat_jid;
    const wake = this.store.claimWake(link.link_id, Date.now()).then((claimed) => {
      if (claimed) return this.autoWake(link.link_id, chat, retries);
    });
    this.ctx.waitUntil(wake.catch(() => console.warn(JSON.stringify({ event: "wake.failed", link_id: link.link_id }))));
  }
  /** Inline approve/deny tap → queue the WA reaction emoji quoting the card. */
  async handlePermissionCallback(eventKey, callback) {
    const toast = /* @__PURE__ */ __name(async (text) => {
      if (callback.id) await answerCallbackQuery(this.env.BOT_TOKEN, callback.id, text);
    }, "toast");
    const match = /^perm:([0-9a-f]{12}):(once|always|reject)$/.exec(callback.data ?? "");
    if (!match) {
      if (!await this.store.markSeen(eventKey, Date.now())) return json({ ok: true, duplicate: true });
      await toast("Unknown action.");
      return json({ ok: true });
    }
    const [, token, choice] = match;
    const entry = await this.store.permission(token);
    if (!entry || entry.expires_at <= Date.now()) {
      if (!await this.store.markSeen(eventKey, Date.now())) return json({ ok: true, duplicate: true });
      console.log(JSON.stringify({ event: "perm.expired", link_id: entry?.link_id ?? null }));
      await toast("This approval expired. Check the workspace.");
      return json({ ok: true, expired: true });
    }
    if (String(callback.message?.chat?.id ?? "") !== entry.chat_jid || String(callback.from?.id ?? "") !== entry.chat_jid) {
      if (!await this.store.markSeen(eventKey, Date.now())) return json({ ok: true, duplicate: true });
      await toast("Not your approval.");
      return json({ ok: true });
    }
    const result = await this.store.resolvePermission(entry, `cb-${eventKey}`, PERM_EMOJI[choice], false);
    const firstSeen = await this.store.markSeen(eventKey, Date.now());
    if (!result.claimed) {
      if (!firstSeen) return json({ ok: true, duplicate: true });
      await toast("This approval expired. Check the workspace.");
      return json({ ok: true, expired: true });
    }
    if (result.queued) await this.wakePermission(entry);
    await this.removeKeyboard(entry);
    console.log(JSON.stringify({ event: "perm.callback", choice, link_id: entry.link_id, request_id: entry.request_id }));
    await toast(PERM_CHOICE_TEXT[choice]);
    return json({ ok: true, handled: "permission_callback", choice });
  }
  permTtlMs() {
    const parsed = Number(this.env.PERM_TTL_MS);
    return parsed > 0 ? parsed : PERM_TTL_MS;
  }
  async wakePermission(entry, retries) {
    const link = await this.store.statement(
      "SELECT * FROM relay_link WHERE connection_id = ? AND link_id = ? AND chat_jid = ?",
      entry.link_id,
      entry.chat_jid
    ).first();
    if (link) this.wakeOnInbound(link, retries);
  }
  async removeKeyboard(entry, maxRetries) {
    if (entry.provider_message_id !== null) {
      await clearKeyboard(this.env.BOT_TOKEN, entry.chat_jid, Number(entry.provider_message_id), maxRetries);
    }
  }
  /** Self-register the webhook (mode code_only deploys have no token in Edge). */
  async registerWebhook(origin) {
    const res = await callBot(this.env.BOT_TOKEN, "setWebhook", {
      url: `${origin}/webhook`,
      secret_token: this.env.WEBHOOK_SECRET,
      allowed_updates: ["message", "callback_query"]
    });
    return json({ ok: res.ok, description: res.description ?? null });
  }
  async autoWake(linkId, chat, retries) {
    const result = await edgePower(this.env, "wake", crypto.randomUUID(), linkId, void 0, retries === 0 ? 4e3 : 15e3);
    if (result.status >= 200 && result.status < 300) {
      const edge = result.body.edge ?? {};
      if (!edge.already) await sendMessage(this.env.BOT_TOKEN, chat, "Starting the workspace\u2026", false, void 0, retries);
      return;
    }
    await sendMessage(this.env.BOT_TOKEN, chat, powerFailureText(result), false, void 0, retries);
  }
  async handleChatCommand(link, command, chat) {
    console.log(JSON.stringify({ event: "chat.command", action: command.action, link_id: link.link_id }));
    if (command.action === "link") {
      await sendMessage(
        this.env.BOT_TOKEN,
        chat,
        withAgentMark(link.workspace_id ? `Linked workspace: ${link.workspace_id}. Prompts here drive that workspace; manage links in the dashboard.` : "No workspace is linked yet. Link one from the dashboard, then send /link again."),
        true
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
    await sendMessage(this.env.BOT_TOKEN, chat, withAgentMark(reply), true);
  }
  async agentUpdates(limit, timeoutSec, offset, presented, signal) {
    if (!presented) return json({ ok: false, error: "unauthorized" }, 401);
    const read = await this.store.readFeed(
      await sha256Hex(presented),
      this.env.LINK_ID ?? "",
      secretEquals(presented, this.env.BEARER_TOKEN),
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
    const from = rows[0].chat_jid;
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
                messages: rows.map((row) => ({
                  from: `user:${from}`,
                  id: row.wa_message_id,
                  timestamp: String(row.message_ts),
                  type: "text",
                  text: { body: row.text },
                  ...row.context_id ? { context: { id: row.context_id } } : {},
                  ...row.media_mime ? {
                    media: {
                      mime: row.media_mime,
                      name: row.media_name,
                      voice: row.media_voice === 1
                    }
                  } : {}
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
  async agentMedia(id, presented) {
    const link = await this.feedLink(presented);
    if (!link) return json({ ok: false, error: "unauthorized" }, 401);
    const row = id ? await this.store.byMessageId(id, link.link_id) : null;
    if (!row?.media_meta || !row.media_mime) {
      return agentError(404, 131026, "Media not found", "No attachment is queued for this message id");
    }
    let fileRef;
    try {
      fileRef = JSON.parse(row.media_meta).file_id;
    } catch {
    }
    if (!fileRef) {
      return agentError(404, 131026, "Media not found", "Attachment handle is unreadable");
    }
    const file = await callBot(this.env.BOT_TOKEN, "getFile", { file_id: fileRef });
    const filePath = file.result?.file_path;
    if (!file.ok || !filePath) {
      console.log(JSON.stringify({ event: "media.get_file_failed", id, status: file.status }));
      return agentError(
        410,
        131026,
        "Media expired",
        "The attachment is no longer retrievable from Telegram; ask the sender to re-send"
      );
    }
    const res = await fetch(`https://api.telegram.org/file/bot${this.env.BOT_TOKEN}/${filePath}`);
    if (!res.ok || !res.body) {
      console.log(JSON.stringify({ event: "media.download_failed", id, status: res.status }));
      return agentError(
        410,
        131026,
        "Media expired",
        "The attachment is no longer retrievable from Telegram; ask the sender to re-send"
      );
    }
    return new Response(res.body, {
      headers: { "Content-Type": row.media_mime, "Cache-Control": "private, no-store" }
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
    if (text.length > 4096) return agentError(400, 100, "text.body");
    const participant = body.to === void 0 ? null : parseUserParticipant(body.to);
    if (body.to !== void 0 && !participant) {
      return agentError(
        400,
        131009,
        "Missing or malformed required fields",
        'Invalid participant format; expected "user:<int id>"'
      );
    }
    const linkChat = link.chat_jid;
    const replyTo = body.context?.message_id;
    const quoted = typeof replyTo === "string" ? await this.store.byMessageId(replyTo, linkId) : void 0;
    if (typeof replyTo === "string" && !quoted) {
      return agentError(
        400,
        131009,
        "Missing or malformed required fields",
        'Field "context.message_id" must be a wamid issued to this feed'
      );
    }
    const target = quoted?.chat_jid ?? linkChat;
    if (!target) {
      return agentError(
        400,
        131009,
        "Missing or malformed required fields",
        "This link has no chat yet; the user must /start the bot first"
      );
    }
    const permRaw = body.opengitcode_permission?.request_id;
    const permRequestId = typeof permRaw === "string" && permRaw.length > 0 && permRaw.length <= 200 ? permRaw : "";
    const permToken = permRequestId ? randomHex(6) : "";
    const replyMarkup = permRequestId ? {
      inline_keyboard: [[
        { text: "\u{1F44D} Once", callback_data: `perm:${permToken}:once` },
        { text: "\u2705 Always", callback_data: `perm:${permToken}:always` },
        { text: "\u{1F44E} Reject", callback_data: `perm:${permToken}:reject` }
      ]]
    } : void 0;
    const sent = await sendMessage(this.env.BOT_TOKEN, target, withAgentMark(text), true, replyMarkup);
    if (!sent.ok) {
      if (sent.status === 429) {
        return agentError(503, 131016, "Not accepted for delivery", "rate limited", { "Retry-After": String(sent.retryAfter ?? 3) });
      }
      return agentError(
        sent.status === 400 ? 400 : 503,
        sent.status === 400 ? 131009 : 131016,
        "Not accepted for delivery",
        sent.description ?? "telegram send failed",
        { "Retry-After": "3" }
      );
    }
    const result = sent.result;
    const wamid = result?.message_id != null ? `wamid.tg-${result.message_id}` : `wamid.tg-${Date.now()}`;
    if (permRequestId) {
      try {
        await this.store.putPermission(
          linkId,
          permToken,
          permRequestId,
          target,
          wamid,
          result?.message_id ?? null,
          Date.now() + this.permTtlMs()
        );
      } catch (error) {
        if (result?.message_id != null) await clearKeyboard(this.env.BOT_TOKEN, target, result.message_id, 0);
        throw error;
      }
      console.log(JSON.stringify({ event: "perm.sent", link_id: linkId, request_id: permRequestId }));
    }
    if (!await this.progress(linkId, target, null)) {
      this.ctx.waitUntil(this.progress(linkId, target, null).catch(() => false));
    }
    return json({
      messaging_product: "whatsapp",
      contacts: [{ wa_id: `user:${target}` }],
      messages: [{ id: wamid }]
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
      return agentError(400, 131009, "Missing or malformed required fields", 'Field "message_id" must be a wamid issued by this platform');
    }
    const typing = body.typing_indicator;
    if (typing != null && (typeof typing !== "object" || typing.type !== "text")) {
      return agentError(400, 131009, "Missing or malformed required fields", 'typing_indicator.type must be "text"');
    }
    const row = await this.store.byMessageId(messageId, linkId);
    if (!row) {
      return agentError(400, 131009, "Missing or malformed required fields", 'Field "message_id" must be a wamid issued by this platform');
    }
    const clearing = body.opengitcode_progress === null;
    if (!clearing && !typing) return json({ success: true });
    const progress = typeof body.opengitcode_progress === "string" ? body.opengitcode_progress.trim().slice(0, 2e3) : "";
    const clean = progress.replace(/`([^`\n]*)`/g, (_m, inner) => `\`${inner.replace(/__/g, "_")}\``);
    const frame = clearing ? null : withAgentMark(clean || "Working\u2026");
    if (!await this.progress(linkId, row.chat_jid, frame)) {
      return agentError(503, 131016, "Not accepted for delivery", "progress update busy", { "Retry-After": "1" });
    }
    return json({ success: true });
  }
  async progress(linkId, chat, frame, staleBefore) {
    const key = "progress";
    let lease = null;
    for (let attempt = 0; attempt < (staleBefore === void 0 ? 9 : 1); attempt++) {
      if (attempt) await wait((frame === null ? 150 : 50) * attempt);
      lease = await this.store.acquireLease(linkId, key, Date.now(), 45e3);
      if (lease) break;
    }
    if (!lease) return false;
    const owner = lease;
    try {
      const existing = await this.store.placeholder(linkId, "");
      const now = Date.now();
      if (staleBefore !== void 0 && (!existing?.message_id || existing.expires_at > staleBefore)) return false;
      if (existing?.closed_at && now - existing.closed_at < PROGRESS_QUIET_MS) return true;
      if (frame === null || existing?.message_id && existing.chat_jid !== chat) {
        if (existing?.message_id) {
          const removed = await deleteMessage(this.env.BOT_TOKEN, existing.chat_jid, Number(existing.message_id), 0);
          if (!removed.ok && !(removed.status === 400 && /not found/i.test(removed.description ?? ""))) return false;
        }
        const closedAt = Date.now();
        const saved2 = await this.store.setProgress(linkId, owner, chat, null, null, closedAt, closedAt + PROGRESS_QUIET_MS);
        if (!saved2 || frame === null) return saved2;
      }
      const ttl = Number(this.env.PLACEHOLDER_TTL_MS) || PLACEHOLDER_TTL_MS;
      const save = /* @__PURE__ */ __name((id) => {
        const at = Date.now();
        return this.store.setProgress(linkId, owner, chat, id, frame, at, at + ttl);
      }, "save");
      if (existing?.message_id && existing.chat_jid === chat) {
        if (existing.frame === frame) {
          if (now - (existing.edited_at ?? 0) >= Math.min(6e4, ttl / 2)) await save(existing.message_id);
          return true;
        }
        const edited = await editMessageText(this.env.BOT_TOKEN, chat, Number(existing.message_id), frame, true, 0);
        if (edited.ok || edited.status === 400 && /not modified/i.test(edited.description ?? "")) {
          return await save(existing.message_id);
        }
        if (!(edited.status === 400 && /not found/i.test(edited.description ?? ""))) return false;
      }
      const posted = await sendMessage(this.env.BOT_TOKEN, chat, frame, true, void 0, 0);
      const created = posted.result;
      if (created?.message_id == null) return false;
      const saved = await save(String(created.message_id)).catch(() => false);
      if (!saved) await deleteMessage(this.env.BOT_TOKEN, chat, created.message_id, 0);
      return saved;
    } finally {
      await this.store.releaseLease(linkId, key, owner);
    }
  }
  health() {
    return Response.json({
      ok: true,
      relay: "telegram",
      commands: ["/wake", "/sleep", "/autowake on|off"],
      ts: (/* @__PURE__ */ new Date()).toISOString()
    }, { headers: { "x-opengitcode-relay": D1_BUNDLE_MARKER } });
  }
  async status() {
    let links = await this.links();
    if (!links.length) {
      await this.initialLink();
      links = await this.links();
    }
    const [info, bot] = await Promise.all([callBot(this.env.BOT_TOKEN, "getWebhookInfo"), this.ensureBot()]);
    const result = info.result ?? {};
    const lastUpdate = links.reduce((last, link) => Math.max(last, link.last_poll_at ?? 0), 0);
    return json({
      ok: true,
      connection: info.ok && result.url ? "open" : "webhook_missing",
      bot: bot ? `@${bot.username}` : null,
      links: links.map((link) => ({
        link_id: link.link_id,
        chat_jid: link.chat_jid,
        auto_wake: Boolean(link.auto_wake),
        bind_pending: Boolean(link.bind_pending),
        bind_expires_at: link.bind_expires_at,
        workspace_id: link.workspace_id
      })),
      lastPollAt: lastUpdate || null,
      webhook: info.ok ? result : { error: info.description ?? "getWebhookInfo failed" }
    });
  }
  async send(text, to) {
    const chat = to ?? (await this.primaryLink())?.chat_jid;
    if (!chat) return json({ ok: false, error: "no linked chat" }, 404);
    const sent = await sendMessage(this.env.BOT_TOKEN, chat, text);
    const result = sent.result;
    return sent.ok ? json({ ok: true, jid: chat, messageId: result?.message_id, text }) : json({ ok: false, error: sent.description ?? "send failed" }, sent.status || 503);
  }
  async respond(text) {
    const chat = (await this.primaryLink())?.chat_jid;
    if (!chat) return json({ ok: false, error: "no inbound message to reply to" }, 404);
    return this.send(text ?? "Received.", chat);
  }
  async messagesList(after = 0) {
    const primary = await this.primaryLink();
    const rows = primary ? (await this.store.after(primary.link_id, Number.isFinite(after) ? after : 0, 100)).results : [];
    const messages = rows.map(
      ({ seq, account, wa_message_id, chat_jid, text, message_ts, context_id, media_mime, media_name, media_voice }) => ({ seq, account, wa_message_id, chat_jid, text, message_ts, context_id, media_mime, media_name, media_voice })
    );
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
      next.set(id, {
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
    const current = await this.store.syncLinks(version, [...next.values()]);
    if (version < current) return json({ ok: true, applied: false, stale: true, version: current });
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
      await sendMessage(
        this.env.BOT_TOKEN,
        chat,
        `Bound to workspace "${workspaceName.replace(/[\r\n]+/g, " ").slice(0, 80)}". Send a prompt to begin.`
      );
    }
    return json({ ok: true, operation_id: operationId, boundAt: bound.bound_at, bindCursor: bound.bind_cursor, connection: "open" });
  }
  /** The agent chat for a link already exists (the user's private chat). */
  async groupCreate(body) {
    const linkId = typeof body?.link_id === "string" ? body.link_id.trim().slice(0, 64) : "";
    const link = linkId ? (await this.links()).find((entry) => entry.link_id === linkId) : await this.primaryLink();
    const chat = link?.chat_jid;
    if (!chat) return json({ ok: false, error: "no chat yet; the user must /start the bot first" }, 404);
    return json({ ok: true, jid: chat, name: chat, created: false });
  }
  async groupRename(body) {
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    if (!name) return json({ ok: false, error: "name=<new chat name> is required" }, 400);
    return json({ ok: true, name, note: "private chats cannot be renamed; display name lives in Edge" });
  }
  async power(action) {
    const primary = await this.primaryLink();
    const result = await edgePower(this.env, action, crypto.randomUUID(), primary?.link_id);
    return json(result.body, result.status);
  }
  async catchup() {
    const now = Date.now();
    const lease = await this.store.acquireLease("", "sweep", now, 9e4);
    if (!lease) return json({ ok: true, busy: true, trimmed: 0, perm_expired: 0, placeholders_expired: 0 });
    try {
      const [trimmed] = await this.store.prune(now);
      const { bindsExpired, pending } = await this.store.maintenance(now);
      let permExpired = 0;
      let placeholdersExpired = 0;
      const { results: permissions } = await this.store.expiredPermissions(now, 3);
      for (const entry of permissions) {
        if (Date.now() - now >= 16e3) break;
        const result2 = await this.store.resolvePermission(entry, `perm-timeout-${entry.permission_key}`, PERM_EMOJI.reject, true);
        if (!result2.claimed) continue;
        if (result2.queued) await this.wakePermission(entry, 0);
        await this.removeKeyboard(entry, 0);
        console.log(JSON.stringify({ event: "perm.timeout_deny", link_id: entry.link_id, request_id: entry.request_id }));
        permExpired++;
      }
      const { results: placeholders } = await this.store.expiredProgress(now, 3);
      for (const entry of placeholders) {
        if (Date.now() - now >= 16e3) break;
        if (await this.progress(entry.link_id, entry.chat_jid, null, now)) placeholdersExpired++;
      }
      for (const { link_id: linkId, chat_jid: chat, auto_wake: autoWake, attempts } of pending) {
        if (Date.now() - now >= 16e3) break;
        if (autoWake && attempts < 3) {
          if (await this.store.attemptRetry(linkId, chat, Date.now())) await this.autoWake(linkId, chat, 0);
          continue;
        }
        const claimed = await this.store.claimNotice(linkId, chat, Date.now());
        if (!claimed.length) continue;
        const notice = autoWake ? "The workspace didn't come up. Reply /wake or check the dashboard." : "OpenCode isn't running. Reply /wake to start it, or open the dashboard.";
        const sent = await sendMessage(this.env.BOT_TOKEN, chat, notice, false, void 0, 0);
        await this.store.finishNotice(linkId, claimed, sent.ok);
      }
      const info = await callBot(this.env.BOT_TOKEN, "getWebhookInfo", void 0, 0);
      const result = info.result ?? {};
      if (info.ok && (!result.url || result.last_error_message)) console.warn(JSON.stringify({ event: "webhook.degraded" }));
      return json({
        ok: true,
        trimmed: trimmed.meta.changes,
        perm_expired: permExpired,
        placeholders_expired: placeholdersExpired,
        binds_expired: bindsExpired,
        webhook_ok: Boolean(info.ok && result.url)
      });
    } finally {
      await this.store.releaseLease("", "sweep", lease);
    }
  }
};
var index_default = {
  async fetch(req, env, ctx) {
    try {
      const url = new URL(req.url);
      const relay = new TelegramRelay(env, ctx);
      if (url.pathname === "/internal/sweep") {
        if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);
        if (!sweepAuthorized(req, env.SWEEP_SECRET)) return json({ ok: false, error: "unauthorized" }, 401);
        ctx.waitUntil(relay.catchup().catch(() => console.warn(JSON.stringify({ event: "sweep.failed" }))));
        return json({ ok: true }, 202);
      }
      if (url.pathname === "/webhook") {
        if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);
        if (!secretEquals(req.headers.get("X-Telegram-Bot-Api-Secret-Token"), env.WEBHOOK_SECRET)) {
          return json({ ok: false, error: "unauthorized" }, 401);
        }
        return await relay.ingest(await objectBody(req));
      }
      if (url.pathname.startsWith("/agent/v1/media/")) {
        if (req.method !== "GET") {
          return agentError(400, 131009, "Missing or malformed required fields", "GET is required for /agent/v1/media/:id");
        }
        const mediaId = decodeURIComponent(url.pathname.slice("/agent/v1/media/".length));
        return await relay.agentMedia(mediaId, presentedBearer(url, req));
      }
      if (!FEED_ROUTES.has(url.pathname) && !authorized(url, req, env)) {
        return json({ ok: false, error: "unauthorized" }, 401);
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
          return json({ ok: true, autoReply: url.searchParams.get("on") === "1" });
        case "/idle":
          return json({ ok: true, idle: true });
        case "/catchup":
          return await relay.catchup();
        case "/register-webhook":
          if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);
          return await relay.registerWebhook(url.origin);
        case "/inject": {
          if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);
          return await relay.ingest(await objectBody(req));
        }
        case "/wake":
        case "/sleep": {
          if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);
          return await relay.power(url.pathname === "/wake" ? "wake" : "sleep");
        }
        case "/agent/v1/updates": {
          const offsetRaw = url.searchParams.get("offset");
          if (offsetRaw !== null && offsetRaw !== "" && !/^-?\d+$/.test(offsetRaw)) {
            return agentError(400, 131009, "Missing or malformed required fields", "offset must be an integer");
          }
          const limit = Number(url.searchParams.get("limit") ?? 50);
          const timeout = Number(url.searchParams.get("timeout") ?? 15);
          return await relay.agentUpdates(limit, timeout, offsetRaw === null ? null : Number(offsetRaw), presentedBearer(url, req), req.signal);
        }
        case "/agent/v1/messages":
          if (req.method !== "POST") {
            return agentError(400, 131009, "Missing or malformed required fields", "POST /agent/v1/messages requires a JSON body");
          }
          return await relay.agentSend(await objectBody(req), presentedBearer(url, req));
        case "/agent/v1/statuses":
          if (req.method !== "POST") {
            return agentError(400, 131009, "Missing or malformed required fields", "POST /agent/v1/statuses requires a JSON body");
          }
          return await relay.agentStatus(await objectBody(req), presentedBearer(url, req));
        case "/links/sync":
          if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);
          return await relay.linksSync(await objectBody(req));
        case "/agent/v1/bind": {
          if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);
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
          if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);
          return await relay.groupCreate(await objectBody(req));
        case "/group-rename":
          if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);
          return await relay.groupRename(await objectBody(req));
        case "/pair":
        case "/link":
        case "/paircode":
          return json({ ok: false, error: "Telegram bots pair via @BotFather; paste the token in the dashboard" }, 400);
        default:
          return json({ ok: false, routes: ["/health", "/status", "/send", "/respond", "/messages", "/reset", "/wake", "/sleep", "/catchup", "/webhook", "/links/sync", "/agent/v1/updates", "/agent/v1/media/:id", "/agent/v1/messages", "/agent/v1/statuses", "/agent/v1/bind", "/group-create", "/group-rename"] }, 404);
      }
    } catch {
      console.error(JSON.stringify({ event: "telegram.request_failed" }));
      return json(
        { ok: false, phase: "worker-fetch", error: "relay request failed" },
        { status: 500 }
      );
    }
  }
};
export {
  index_default as default
};
//# sourceMappingURL=index.js.map
