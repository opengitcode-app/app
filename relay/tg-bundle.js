var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// src/index.ts
import { DurableObject } from "cloudflare:workers";

// src/inbound-queue.ts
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
var InboundQueue = class {
  constructor(storage) {
    this.storage = storage;
    storage.sql.exec(`CREATE TABLE IF NOT EXISTS inbound_message (
      seq INTEGER PRIMARY KEY,
      account TEXT NOT NULL,
      wa_message_id TEXT NOT NULL,
      chat_jid TEXT NOT NULL,
      text TEXT NOT NULL,
      message_ts INTEGER NOT NULL,
      event_type TEXT NOT NULL,
      notified INTEGER NOT NULL DEFAULT 0,
      link_id TEXT,
      context_id TEXT,
      media_mime TEXT,
      media_name TEXT,
      media_voice INTEGER DEFAULT 0,
      media_meta TEXT,
      UNIQUE (account, wa_message_id)
    )`);
    try {
      storage.sql.exec("ALTER TABLE inbound_message ADD COLUMN context_id TEXT");
    } catch {
    }
    for (const ddl of [
      "ALTER TABLE inbound_message ADD COLUMN media_mime TEXT",
      "ALTER TABLE inbound_message ADD COLUMN media_name TEXT",
      "ALTER TABLE inbound_message ADD COLUMN media_voice INTEGER DEFAULT 0",
      "ALTER TABLE inbound_message ADD COLUMN media_meta TEXT"
    ]) {
      try {
        storage.sql.exec(ddl);
      } catch {
      }
    }
    storage.sql.exec("CREATE INDEX IF NOT EXISTS inbound_link_seq ON inbound_message (link_id, seq)");
    storage.sql.exec("CREATE INDEX IF NOT EXISTS inbound_unnotified ON inbound_message (seq) WHERE notified = 0");
    storage.sql.exec(`CREATE TABLE IF NOT EXISTS seen_update (
      update_id INTEGER PRIMARY KEY
    )`);
  }
  storage;
  static {
    __name(this, "InboundQueue");
  }
  /** Telegram redelivers webhooks on failure; update_id makes retries no-ops. */
  seenBefore(updateId) {
    return this.storage.sql.exec("SELECT update_id AS u FROM seen_update WHERE update_id = ?", updateId).toArray().length > 0;
  }
  markSeen(updateId) {
    this.storage.sql.exec("INSERT OR IGNORE INTO seen_update VALUES (?)", updateId);
  }
  record(account, rows) {
    let inserted = 0;
    for (const row of rows) {
      const media = row.media && (row.media.fileLength ?? 0) <= MAX_MEDIA_BYTES ? row.media : null;
      const body = row.text || (media ? mediaBody(media) : row.media ? "[attachment too large]" : "");
      const result = this.storage.sql.exec(
        `INSERT INTO inbound_message (account, wa_message_id, chat_jid, text, message_ts, event_type, link_id, context_id, media_mime, media_name, media_voice, media_meta)
         VALUES (?, ?, ?, ?, ?, 'notify', ?, ?, ?, ?, ?, ?)
         ON CONFLICT (account, wa_message_id) DO NOTHING RETURNING seq`,
        account,
        row.id,
        row.chat,
        body,
        row.ts,
        row.linkId,
        row.contextId ?? null,
        media?.mime ?? null,
        media?.name ?? null,
        media?.voice ? 1 : 0,
        media ? JSON.stringify({ file_id: media.fileRef }) : null
      );
      inserted += result.toArray().length;
    }
    return inserted;
  }
  after(seq, limit, linkId) {
    return this.storage.sql.exec(
      "SELECT seq, account, wa_message_id, chat_jid, text, message_ts, context_id, media_mime, media_name, media_voice FROM inbound_message WHERE seq > ? AND link_id = ? ORDER BY seq LIMIT ?",
      seq,
      linkId,
      limit
    ).toArray();
  }
  maxSeq(linkId) {
    const row = this.storage.sql.exec("SELECT max(seq) AS m FROM inbound_message WHERE link_id = ?", linkId).toArray();
    return row[0]?.m ?? 0;
  }
  byMessageId(id, linkId) {
    return this.storage.sql.exec(
      "SELECT chat_jid, seq FROM inbound_message WHERE wa_message_id = ? AND link_id = ? ORDER BY seq DESC LIMIT 1",
      id,
      linkId
    ).toArray()[0];
  }
  mediaById(id, linkId) {
    return this.storage.sql.exec(
      "SELECT media_mime, media_meta FROM inbound_message WHERE wa_message_id = ? AND link_id = ? AND media_meta IS NOT NULL ORDER BY seq DESC LIMIT 1",
      id,
      linkId
    ).toArray()[0];
  }
  unnotified(limit = 50, linkId) {
    return this.storage.sql.exec(
      "SELECT seq, account, wa_message_id, chat_jid, text, message_ts, context_id FROM inbound_message WHERE notified = 0 AND link_id = ? ORDER BY seq LIMIT ?",
      linkId,
      limit
    ).toArray();
  }
  markNotified(seqs) {
    if (!seqs.length) return;
    const placeholders = seqs.map(() => "?").join(", ");
    this.storage.sql.exec(
      `UPDATE inbound_message SET notified = 1 WHERE seq IN (${placeholders})`,
      ...seqs
    );
  }
  /** Retention by curation: drop rows older than 7 days (cron catch-up). */
  trim(maxAgeSec = 7 * 24 * 3600) {
    const cutoff = Math.floor(Date.now() / 1e3) - maxAgeSec;
    return this.storage.sql.exec("DELETE FROM inbound_message WHERE message_ts < ?", cutoff).rowsWritten;
  }
  /** seen_update only guards webhook redelivery; keep a bounded window. */
  trimSeen(window = 1e5) {
    this.storage.sql.exec(
      "DELETE FROM seen_update WHERE update_id < (SELECT max(update_id) FROM seen_update) - ?",
      window
    );
  }
  clear() {
    this.storage.sql.exec("DELETE FROM inbound_message");
    this.storage.sql.exec("DELETE FROM seen_update");
  }
};

// src/render.ts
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

// src/telegram.ts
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
        body: body === void 0 ? void 0 : JSON.stringify(body)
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
async function sendMessage(token, chatId, text, rich = false, replyMarkup) {
  const markup = replyMarkup ? { reply_markup: replyMarkup } : {};
  if (!rich) return callBot(token, "sendMessage", { chat_id: chatId, text: text.slice(0, 4096), ...markup });
  const html = waToTelegramHtml(text);
  if (html.length <= RICH_LIMIT) {
    const res = await callBot(token, "sendMessage", {
      chat_id: chatId,
      text: html,
      parse_mode: "HTML",
      link_preview_options: { is_disabled: true },
      ...markup
    });
    if (res.ok || res.status !== 400) return res;
  }
  return callBot(token, "sendMessage", { chat_id: chatId, text: stripWaMarkup(text).slice(0, 4096), ...markup });
}
__name(sendMessage, "sendMessage");
async function answerCallbackQuery(token, callbackQueryId, text) {
  return callBot(token, "answerCallbackQuery", {
    callback_query_id: callbackQueryId,
    text: text.slice(0, 200)
  });
}
__name(answerCallbackQuery, "answerCallbackQuery");
async function clearKeyboard(token, chatId, messageId) {
  return callBot(token, "editMessageReplyMarkup", { chat_id: chatId, message_id: messageId });
}
__name(clearKeyboard, "clearKeyboard");
async function editMessageText(token, chatId, messageId, text, rich = false) {
  const plain = { chat_id: chatId, message_id: messageId, text: text.slice(0, 4096) };
  if (!rich) return callBot(token, "editMessageText", plain);
  const html = waToTelegramHtml(text);
  if (html.length <= RICH_LIMIT) {
    const res = await callBot(token, "editMessageText", {
      ...plain,
      text: html,
      parse_mode: "HTML",
      link_preview_options: { is_disabled: true }
    });
    if (res.ok || res.status !== 400) return res;
  }
  return callBot(token, "editMessageText", {
    ...plain,
    text: stripWaMarkup(text).slice(0, 4096)
  });
}
__name(editMessageText, "editMessageText");
async function deleteMessage(token, chatId, messageId) {
  return callBot(token, "deleteMessage", { chat_id: chatId, message_id: messageId });
}
__name(deleteMessage, "deleteMessage");

// src/index.ts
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
async function edgePower(env, action, requestId, linkId, enabled) {
  const url = env.WA_POWER_URL;
  const target = linkId ?? env.LINK_ID;
  if (!url || !target) return { status: 501, body: { ok: false, action, error: "power_not_configured" } };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15e3);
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
var BIND_CURSOR_GRACE_MS = 5 * 6e4;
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
var TgSession = class extends DurableObject {
  static {
    __name(this, "TgSession");
  }
  queue;
  links = {};
  linksVersion = 0;
  linksLoaded = false;
  binds = {};
  bindsLoaded = false;
  botId = "";
  botUsername = "";
  botLoaded = false;
  pollGen = {};
  lastPollAt = {};
  placeholders = {};
  progressClosedAt = {};
  statusWork = /* @__PURE__ */ new Map();
  constructor(state, env) {
    super(state, env);
    this.env = env;
    this.queue = new InboundQueue(state.storage);
    this.storage = state.storage;
  }
  async rateLimited(chat) {
    const cap = Number(this.env.RATE_LIMIT_PER_MIN) || RATE_LIMIT_PER_MIN;
    const windowStart = Math.floor(Date.now() / 6e4) * 6e4;
    const key = `rl:${chat}`;
    const current = await this.storage.get(key);
    if (!current || current.window !== windowStart) {
      await this.storage.put(key, { window: windowStart, count: 1 });
      return false;
    }
    const count = current.count + 1;
    await this.storage.put(key, { window: windowStart, count });
    return count > cap;
  }
  // ---------- identity ----------
  async ensureBot() {
    if (this.botLoaded && this.botId) return true;
    const cached = await this.storage.get("bot");
    if (cached?.id) {
      this.botId = cached.id;
      this.botUsername = cached.username;
      this.botLoaded = true;
      return true;
    }
    const me = await getMe(this.env.BOT_TOKEN);
    if (!me) return false;
    this.botId = String(me.id);
    this.botUsername = me.username;
    this.botLoaded = true;
    await this.storage.put("bot", { id: this.botId, username: me.username });
    return true;
  }
  // ---------- links ----------
  async loadLinks() {
    if (this.linksLoaded) return;
    this.links = await this.storage.get("links") ?? {};
    this.linksVersion = await this.storage.get("linksVersion") ?? 0;
    if (this.linksVersion === 0 && !Object.keys(this.links).length) {
      const id = this.env.LINK_ID?.trim();
      if (id && this.env.BEARER_TOKEN) {
        this.links[id] = {
          linkId: id,
          feedId: "",
          bearerHash: await sha256Hex(this.env.BEARER_TOKEN),
          chatJid: await this.storage.get("agentChatJid") ?? null,
          autoWake: true
        };
        await this.storage.put("links", this.links);
      }
    }
    this.linksLoaded = true;
  }
  primaryLinkId() {
    const ids = Object.keys(this.links);
    return this.env.LINK_ID && this.links[this.env.LINK_ID] ? this.env.LINK_ID : ids[0] ?? null;
  }
  async feedLink(presented) {
    if (!presented) return null;
    await this.loadLinks();
    const hash = await sha256Hex(presented);
    const matches = Object.entries(this.links).filter(([, link]) => link.bearerHash === hash);
    if (matches.length) {
      const primary = this.primaryLinkId();
      return matches.find(([id]) => id === primary)?.[0] ?? matches[0][0];
    }
    if (this.linksVersion === 0 && !Object.keys(this.links).length && await sha256Hex(this.env.BEARER_TOKEN ?? "") === hash) {
      return this.primaryLinkId();
    }
    return null;
  }
  // ---------- binds ----------
  async loadBinds() {
    if (this.bindsLoaded) return;
    await this.loadLinks();
    this.binds = await this.storage.get("binds") ?? {};
    this.bindsLoaded = true;
  }
  bindFor(linkId) {
    return this.binds[linkId] ?? { boundAt: 0, bindCursor: null, operationId: null };
  }
  // ---------- webhook ingest ----------
  /** POST /webhook — Telegram update. Verify → dedupe → allowlist → queue. */
  async ingest(update) {
    if (!update || typeof update.update_id !== "number") return json({ ok: true });
    if (this.queue.seenBefore(update.update_id)) return json({ ok: true, duplicate: true });
    await this.loadLinks();
    const callback = update.callback_query;
    if (callback) return this.handlePermissionCallback(update.update_id, callback);
    const msg = update.message;
    const chatId = msg?.chat?.id;
    const media = tgMedia(msg);
    const text = typeof msg?.text === "string" ? msg.text : typeof msg?.caption === "string" ? msg.caption : "";
    if (!chatId || !text && !media) {
      this.queue.markSeen(update.update_id);
      return json({ ok: true });
    }
    const chat = String(chatId);
    let link = Object.values(this.links).find((l) => l.chatJid === chat);
    if (!link) {
      const pending = Object.values(this.links).find(
        (l) => l.bindPending && (l.bindExpiresAt ?? 0) > Date.now()
      );
      if (pending) {
        pending.chatJid = chat;
        pending.bindPending = false;
        await this.storage.put("links", this.links);
        link = pending;
        console.log(JSON.stringify({ event: "bind.chat_captured", chat, link_id: pending.linkId }));
        await sendMessage(
          this.env.BOT_TOKEN,
          chat,
          "Telegram connected. Send a prompt to begin; /wake /sleep /autowake control power."
        );
      } else {
        console.log(JSON.stringify({ event: "ingest.dropped", chat, update_id: update.update_id }));
        this.queue.markSeen(update.update_id);
        return json({ ok: true, dropped: "not_allowlisted" });
      }
    }
    if (await this.rateLimited(chat)) {
      console.log(JSON.stringify({ event: "ingest.rate_limited", chat, update_id: update.update_id }));
      this.queue.markSeen(update.update_id);
      return json({ ok: true, dropped: "rate_limited" });
    }
    this.queue.markSeen(update.update_id);
    const command = parseChatCommand(text);
    if (command) {
      await this.handleChatCommand(link, command, chat);
      return json({ ok: true, handled: "chat_command" });
    }
    const inserted = await this.queueAndWake(link, chat, {
      id: String(msg?.message_id ?? update.update_id),
      text,
      ts: msg?.date ?? Math.floor(Date.now() / 1e3),
      media
    });
    return json({ ok: true, queued: inserted });
  }
  /** Queue one inbound row and run the wake decision exactly once for it. */
  async queueAndWake(link, chat, row) {
    await this.ensureBot();
    const inserted = this.queue.record(this.botId, [{
      ...row,
      chat,
      linkId: link.linkId
    }]);
    if (inserted > 0) {
      if (link.autoWake) {
        void this.autoWake(link, chat);
      } else {
        const alarm = await this.storage.getAlarm();
        if (alarm === null) await this.storage.setAlarm(Date.now() + 12e4);
      }
    }
    return inserted;
  }
  /** Inline approve/deny tap → queue the WA reaction emoji quoting the card. */
  async handlePermissionCallback(updateId, callback) {
    this.queue.markSeen(updateId);
    const toast = /* @__PURE__ */ __name(async (text) => {
      if (callback.id) await answerCallbackQuery(this.env.BOT_TOKEN, callback.id, text);
    }, "toast");
    const match = /^perm:([0-9a-f]{12}):(once|always|reject)$/.exec(callback.data ?? "");
    if (!match) {
      await toast("Unknown action.");
      return json({ ok: true });
    }
    const [, token, choice] = match;
    const entry = await this.storage.get(`perm:${token}`);
    if (!entry || entry.expiresAt <= Date.now()) {
      if (entry) await this.storage.delete(`perm:${token}`);
      console.log(JSON.stringify({ event: "perm.expired", link_id: entry?.linkId ?? null, request_id: entry?.requestId ?? null }));
      await toast("This approval expired. Check the workspace.");
      return json({ ok: true, expired: true });
    }
    if (String(callback.message?.chat?.id ?? "") !== entry.chat || String(callback.from?.id ?? "") !== entry.chat) {
      console.log(JSON.stringify({ event: "perm.rejected_tapper", link_id: entry.linkId, request_id: entry.requestId }));
      await toast("Not your approval.");
      return json({ ok: true });
    }
    await this.storage.delete(`perm:${token}`);
    const link = this.links[entry.linkId];
    if (link) {
      await this.queueAndWake(link, entry.chat, {
        id: `cb-${updateId}`,
        text: PERM_EMOJI[choice],
        ts: Math.floor(Date.now() / 1e3),
        contextId: entry.wamid
      });
    }
    if (entry.messageId != null) {
      await clearKeyboard(this.env.BOT_TOKEN, entry.chat, entry.messageId);
    }
    console.log(JSON.stringify({ event: "perm.callback", choice, link_id: entry.linkId, request_id: entry.requestId }));
    await toast(PERM_CHOICE_TEXT[choice]);
    return json({ ok: true, handled: "permission_callback", choice });
  }
  permTtlMs() {
    const parsed = Number(this.env.PERM_TTL_MS);
    return parsed > 0 ? parsed : PERM_TTL_MS;
  }
  /** Cron sweep: permission cards nobody answered deny instead of stranding. */
  async expirePermissions() {
    let swept = 0;
    for (const [name, entry] of await this.storage.list({ prefix: "perm:" })) {
      if (!entry || entry.expiresAt > Date.now()) continue;
      await this.storage.delete(name);
      const link = this.links[entry.linkId];
      if (link) {
        await this.queueAndWake(link, entry.chat, {
          id: `perm-timeout-${name.slice("perm:".length)}`,
          text: PERM_EMOJI.reject,
          ts: Math.floor(Date.now() / 1e3),
          contextId: entry.wamid
        });
      }
      if (entry.messageId != null) {
        await clearKeyboard(this.env.BOT_TOKEN, entry.chat, entry.messageId);
      }
      console.log(JSON.stringify({ event: "perm.timeout_deny", link_id: entry.linkId, request_id: entry.requestId }));
      swept++;
    }
    return swept;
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
  /** Wake the link's workspace on inbound traffic; throttled per link (90 s). */
  async autoWake(link, chat) {
    const key = `lastWake:${link.linkId}`;
    const last = await this.storage.get(key) ?? 0;
    if (Date.now() - last < 9e4) return;
    await this.storage.put(key, Date.now());
    const result = await edgePower(this.env, "wake", crypto.randomUUID(), link.linkId);
    if (result.status >= 200 && result.status < 300) {
      const edge = result.body.edge ?? {};
      if (!edge.already) await sendMessage(this.env.BOT_TOKEN, chat, "Starting the workspace\u2026");
      return;
    }
    await sendMessage(this.env.BOT_TOKEN, chat, powerFailureText(result));
  }
  async handleChatCommand(link, command, chat) {
    console.log(JSON.stringify({ event: "chat.command", action: command.action, link_id: link.linkId }));
    if (command.action === "link") {
      await sendMessage(
        this.env.BOT_TOKEN,
        chat,
        withAgentMark(link.workspaceId ? `Linked workspace: ${link.workspaceId}. Prompts here drive that workspace; manage links in the dashboard.` : "No workspace is linked yet. Link one from the dashboard, then send /link again."),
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
      link.linkId,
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
  /** Alarm: rows sat unclaimed. Auto-wake links retry; manual links get told. */
  async alarm() {
    await this.loadLinks();
    for (const link of Object.values(this.links)) {
      if (!link.chatJid) continue;
      const pending = this.queue.unnotified(50, link.linkId);
      const stale = pending.find((row) => Date.now() / 1e3 - row.message_ts > 120);
      if (!stale) continue;
      if (link.autoWake) {
        const key = `wakeAttempts:${link.linkId}`;
        const attempts = await this.storage.get(key) ?? 0;
        if (attempts >= 3) {
          await this.queue.markNotified(pending.map((r) => r.seq));
          await this.storage.delete(key);
          await sendMessage(
            this.env.BOT_TOKEN,
            link.chatJid,
            "The workspace didn't come up. Reply /wake or check the dashboard."
          );
          continue;
        }
        await this.storage.put(key, attempts + 1);
        await this.autoWake(link, link.chatJid);
        const alarm = await this.storage.getAlarm();
        if (alarm === null) await this.storage.setAlarm(Date.now() + 12e4);
      } else {
        await this.queue.markNotified(pending.map((r) => r.seq));
        await sendMessage(
          this.env.BOT_TOKEN,
          link.chatJid,
          "OpenCode isn't running. Reply /wake to start it, or open the dashboard."
        );
      }
    }
  }
  // ---------- feed routes ----------
  async agentUpdates(limit, timeoutSec, offset, presented) {
    const linkId = await this.feedLink(presented ?? null);
    if (!linkId) return json({ ok: false, error: "unauthorized" }, 401);
    this.lastPollAt[linkId] = Date.now();
    const poll = this.pollGen[linkId] = (this.pollGen[linkId] ?? 0) + 1;
    const entry = this.bindFor(linkId);
    const bindActive = entry.bindCursor !== null && entry.boundAt > 0 && Date.now() - entry.boundAt < BIND_CURSOR_GRACE_MS;
    const head = this.queue.maxSeq(linkId);
    const cursor = bindActive ? entry.bindCursor : offset === null || offset > head ? head : Math.max(offset, 0);
    const cap = limit <= 0 ? 50 : Math.min(limit, 100);
    const deadline = Date.now() + Math.min(Math.max(timeoutSec, 0), 25) * 1e3;
    let rows = this.queue.after(cursor, cap, linkId);
    while (!rows.length && Date.now() < deadline) {
      if (poll !== this.pollGen[linkId]) {
        return agentError(409, 1752041, "A newer poll replaced this one", "Run one poll at a time for each agent");
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
      rows = this.queue.after(cursor, cap, linkId);
    }
    if (poll !== this.pollGen[linkId]) {
      return agentError(409, 1752041, "A newer poll replaced this one", "Run one poll at a time for each agent");
    }
    if (!rows.length) {
      return json({
        object: "whatsapp_agent_platform",
        entry: [],
        next_offset: cursor
      });
    }
    if (bindActive) {
      this.binds[linkId] = { ...entry, bindCursor: null };
      await this.storage.put("binds", this.binds);
    }
    this.queue.markNotified(rows.map((row) => row.seq));
    await this.storage.delete(`wakeAttempts:${linkId}`);
    const from = rows[0].chat_jid;
    return json({
      object: "whatsapp_agent_platform",
      entry: [
        {
          id: this.botId,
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
      next_offset: rows[rows.length - 1].seq
    });
  }
  async agentMedia(id, presented) {
    const linkId = await this.feedLink(presented ?? null);
    if (!linkId) return json({ ok: false, error: "unauthorized" }, 401);
    const row = id ? this.queue.mediaById(id, linkId) : void 0;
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
      console.log(JSON.stringify({ event: "media.get_file_failed", id, status: file.status, description: file.description }));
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
    const linkId = await this.feedLink(presented ?? null);
    if (!linkId) return json({ ok: false, error: "unauthorized" }, 401);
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
    const link = this.links[linkId];
    const linkChat = link?.chatJid;
    const replyTo = body.context?.message_id;
    const quoted = typeof replyTo === "string" ? this.queue.byMessageId(replyTo, linkId) : void 0;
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
      await this.storage.put(`perm:${permToken}`, {
        requestId: permRequestId,
        chat: target,
        wamid,
        messageId: result?.message_id ?? null,
        linkId,
        expiresAt: Date.now() + this.permTtlMs()
      });
      console.log(JSON.stringify({ event: "perm.sent", link_id: linkId, request_id: permRequestId }));
    }
    await this.clearPlaceholder(linkId);
    return json({
      messaging_product: "whatsapp",
      contacts: [{ wa_id: `user:${target}` }],
      messages: [{ id: wamid }]
    });
  }
  async agentStatus(body, presented) {
    const linkId = await this.feedLink(presented ?? null);
    if (!linkId) return json({ ok: false, error: "unauthorized" }, 401);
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
    const row = this.queue.byMessageId(messageId, linkId);
    if (!row) {
      return agentError(400, 131009, "Missing or malformed required fields", 'Field "message_id" must be a wamid issued by this platform');
    }
    if (body.opengitcode_progress === null) {
      await this.serializeStatus(linkId, () => this.clearPlaceholder(linkId));
      return json({ success: true });
    }
    if (!typing) return json({ success: true });
    const progress = typeof body.opengitcode_progress === "string" ? body.opengitcode_progress.trim().slice(0, 2e3) : "";
    const link = this.links[linkId];
    if (!link?.chatJid) return json({ success: true });
    const clean = progress.replace(/`([^`\n]*)`/g, (_m, inner) => `\`${inner.replace(/__/g, "_")}\``);
    const frame = withAgentMark(clean || "Working\u2026");
    await this.serializeStatus(linkId, () => this.showProgress(linkId, link.chatJid, frame));
    return json({ success: true });
  }
  /** Progress and replies for one link are serialized so frames cannot race. */
  serializeStatus(linkId, work) {
    const run = (this.statusWork.get(linkId) ?? Promise.resolve()).then(work, work);
    const tail = run.then(() => void 0, () => void 0);
    this.statusWork.set(linkId, tail);
    void tail.then(() => {
      if (this.statusWork.get(linkId) === tail) this.statusWork.delete(linkId);
    });
    return run;
  }
  async showProgress(linkId, chatId, frame) {
    const closedAt = this.progressClosedAt[linkId] ?? 0;
    if (Date.now() - closedAt < 2e3) return;
    const existing = this.placeholders[linkId] ?? await this.storage.get(`placeholder:${linkId}`);
    if (existing != null) {
      this.placeholders[linkId] = existing;
      const edited = await editMessageText(this.env.BOT_TOKEN, chatId, existing, frame, true);
      if (edited.ok || edited.status === 400 && /not modified/i.test(edited.description ?? "")) {
        await this.storage.put({
          [`placeholder:${linkId}`]: existing,
          [`placeholderAt:${linkId}`]: Date.now()
        });
        return;
      }
      await this.clearPlaceholder(linkId);
    }
    const placeholder = await sendMessage(this.env.BOT_TOKEN, chatId, frame, true);
    const created = placeholder.result;
    if (created?.message_id != null) {
      this.placeholders[linkId] = created.message_id;
      await this.storage.put({
        [`placeholder:${linkId}`]: created.message_id,
        [`placeholderAt:${linkId}`]: Date.now()
      });
    }
  }
  async clearPlaceholder(linkId) {
    const messageId = this.placeholders[linkId] ?? await this.storage.get(`placeholder:${linkId}`);
    const chat = this.links[linkId]?.chatJid;
    if (messageId != null && chat) {
      await deleteMessage(this.env.BOT_TOKEN, chat, messageId);
    }
    this.progressClosedAt[linkId] = Date.now();
    delete this.placeholders[linkId];
    await this.storage.delete(`placeholder:${linkId}`);
    await this.storage.delete(`placeholderAt:${linkId}`);
  }
  // ---------- management ----------
  async health() {
    return json({
      ok: true,
      relay: "telegram",
      commands: ["/wake", "/sleep", "/autowake on|off"],
      ts: (/* @__PURE__ */ new Date()).toISOString()
    });
  }
  async status() {
    await this.loadLinks();
    const info = await callBot(this.env.BOT_TOKEN, "getWebhookInfo");
    const result = info.result ?? {};
    const lastUpdate = Object.values(this.lastPollAt).reduce((a, b) => Math.max(a, b), 0);
    return json({
      ok: true,
      connection: info.ok && result.url ? "open" : "webhook_missing",
      bot: this.botUsername ? `@${this.botUsername}` : null,
      links: Object.values(this.links).map((link) => ({
        link_id: link.linkId,
        chat_jid: link.chatJid,
        auto_wake: link.autoWake,
        bind_pending: link.bindPending === true,
        bind_expires_at: link.bindExpiresAt ?? null,
        workspace_id: link.workspaceId ?? null
      })),
      lastPollAt: lastUpdate || null,
      webhook: info.ok ? result : { error: info.description ?? "getWebhookInfo failed" }
    });
  }
  async send(text, to) {
    await this.loadLinks();
    const chat = to ?? this.primaryLinkChat();
    if (!chat) return json({ ok: false, error: "no linked chat" }, 404);
    const sent = await sendMessage(this.env.BOT_TOKEN, chat, text);
    const result = sent.result;
    return sent.ok ? json({ ok: true, jid: chat, messageId: result?.message_id, text }) : json({ ok: false, error: sent.description ?? "send failed" }, sent.status);
  }
  async respond(text) {
    await this.loadLinks();
    const chat = this.primaryLinkChat();
    if (!chat) return json({ ok: false, error: "no inbound message to reply to" }, 404);
    return this.send(text ?? "Received.", chat);
  }
  primaryLinkChat() {
    const primary = this.primaryLinkId();
    return (primary && this.links[primary]?.chatJid) ?? null;
  }
  async messagesList(after = 0) {
    await this.loadLinks();
    const primary = this.primaryLinkId();
    const rows = primary ? this.queue.after(after, 100, primary) : [];
    return json({ ok: true, connection: "open", messages: rows });
  }
  async reset() {
    await this.loadLinks();
    this.queue.clear();
    this.binds = {};
    this.placeholders = {};
    await this.storage.put("binds", this.binds);
    await this.storage.deleteAll({ prefix: "placeholder" });
    await this.storage.deleteAll({ prefix: "perm:" });
    return json({ ok: true, note: "queue and binds cleared; links registry kept" });
  }
  async linksSync(body) {
    const version = body?.version;
    if (typeof version !== "number" || !Number.isSafeInteger(version) || version < 0) {
      return json({ ok: false, error: "version (integer) is required" }, 400);
    }
    const list = body?.links;
    if (!Array.isArray(list)) return json({ ok: false, error: "links[] is required" }, 400);
    await this.loadLinks();
    if (version < this.linksVersion) {
      return json({ ok: true, applied: false, stale: true, version: this.linksVersion });
    }
    const next = {};
    for (const raw of list) {
      const row = raw;
      const id = typeof row?.link_id === "string" ? row.link_id.trim().slice(0, 64) : "";
      const hash = typeof row?.bearer_hash === "string" ? row.bearer_hash.trim().toLowerCase() : "";
      if (!id || !/^[0-9a-f]{64}$/.test(hash)) {
        return json({ ok: false, error: "each link needs link_id and a sha-256 bearer_hash" }, 400);
      }
      next[id] = {
        linkId: id,
        feedId: typeof row?.feed_id === "string" ? row.feed_id : "",
        bearerHash: hash,
        chatJid: typeof row?.chat_jid === "string" && row.chat_jid ? row.chat_jid : null,
        autoWake: row?.auto_wake !== false,
        workspaceId: typeof row?.workspace_id === "string" && row.workspace_id ? row.workspace_id : void 0,
        bindPending: row?.bind_pending === true,
        bindExpiresAt: typeof row?.bind_expires_at === "number" ? row.bind_expires_at : void 0
      };
    }
    this.links = next;
    this.linksVersion = version;
    await this.storage.put({ links: this.links, linksVersion: version });
    this.bindsLoaded = false;
    return json({ ok: true, applied: true, version, links: Object.keys(this.links).length });
  }
  async bind(operationId, workspaceName, _repoName, linkId, _connectionId) {
    await this.loadBinds();
    const target = linkId ?? this.primaryLinkId();
    if (!target) return json({ ok: false, error: "no link" }, 404);
    const previous = this.bindFor(target).operationId ?? null;
    if (operationId && previous === operationId) {
      return json({ ok: true, operation_id: operationId });
    }
    const now = Date.now();
    const cursor = this.queue.maxSeq(target);
    this.binds[target] = { boundAt: now, bindCursor: cursor, operationId: operationId ?? null };
    await this.storage.put("binds", this.binds);
    this.pollGen[target] = (this.pollGen[target] ?? 0) + 1;
    const chat = this.links[target]?.chatJid;
    if (chat && workspaceName) {
      await sendMessage(
        this.env.BOT_TOKEN,
        chat,
        `Bound to workspace "${workspaceName.replace(/[\r\n]+/g, " ").slice(0, 80)}". Send a prompt to begin.`
      );
    }
    return json({ ok: true, operation_id: operationId, boundAt: now, bindCursor: cursor, connection: "open" });
  }
  /** The agent chat for a link already exists (the user's private chat). */
  async groupCreate(body) {
    await this.loadLinks();
    const linkId = typeof body?.link_id === "string" && body.link_id.trim() ? body.link_id.trim().slice(0, 64) : this.primaryLinkId();
    const chat = linkId ? this.links[linkId]?.chatJid : null;
    if (!chat) return json({ ok: false, error: "no chat yet; the user must /start the bot first" }, 404);
    return json({ ok: true, jid: chat, name: chat, created: false });
  }
  async groupRename(body) {
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    if (!name) return json({ ok: false, error: "name=<new chat name> is required" }, 400);
    return json({ ok: true, name, note: "private chats cannot be renamed; display name lives in Edge" });
  }
  async power(action) {
    await this.loadLinks();
    const linkId = this.primaryLinkId();
    const result = await edgePower(this.env, action, crypto.randomUUID(), linkId ?? void 0);
    return json(result.body, result.status);
  }
  async catchup() {
    await this.loadLinks();
    const trimmed = this.queue.trim();
    this.queue.trimSeen();
    const ttl = Number(this.env.PLACEHOLDER_TTL_MS) || PLACEHOLDER_TTL_MS;
    let placeholdersExpired = 0;
    for (const linkId of Object.keys(this.links)) {
      const at = await this.storage.get(`placeholderAt:${linkId}`);
      if (at && Date.now() - at > ttl) {
        await this.clearPlaceholder(linkId);
        placeholdersExpired++;
      }
    }
    const permExpired = await this.expirePermissions();
    const info = await callBot(this.env.BOT_TOKEN, "getWebhookInfo");
    const result = info.result ?? {};
    if (info.ok && (!result.url || result.last_error_message)) {
      console.log(JSON.stringify({
        event: "webhook.degraded",
        url: result.url ?? null,
        last_error: result.last_error_message ?? null
      }));
    }
    return json({ ok: true, trimmed, perm_expired: permExpired, placeholders_expired: placeholdersExpired, webhook_ok: Boolean(info.ok && result.url) });
  }
};
var index_default = {
  async scheduled(_event, env, ctx) {
    const stub = env.TG.get(env.TG.idFromName(env.DO_NAME?.trim() || "smoke"));
    ctx.waitUntil(stub.catchup().catch(() => {
    }));
  },
  async fetch(req, env) {
    try {
      const url = new URL(req.url);
      const stub = env.TG.get(env.TG.idFromName(env.DO_NAME?.trim() || "smoke"));
      if (url.pathname === "/webhook") {
        if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);
        if (!secretEquals(req.headers.get("X-Telegram-Bot-Api-Secret-Token"), env.WEBHOOK_SECRET)) {
          return json({ ok: false, error: "unauthorized" }, 401);
        }
        return stub.ingest(await req.json().catch(() => null));
      }
      if (url.pathname.startsWith("/agent/v1/media/")) {
        if (req.method !== "GET") {
          return agentError(400, 131009, "Missing or malformed required fields", "GET is required for /agent/v1/media/:id");
        }
        const mediaId = decodeURIComponent(url.pathname.slice("/agent/v1/media/".length));
        return stub.agentMedia(mediaId, presentedBearer(url, req));
      }
      if (!FEED_ROUTES.has(url.pathname) && !authorized(url, req, env)) {
        return json({ ok: false, error: "unauthorized" }, 401);
      }
      switch (url.pathname) {
        case "/health":
          return stub.health();
        case "/status":
          return stub.status();
        case "/send":
          return stub.send(url.searchParams.get("text") ?? "", url.searchParams.get("to") ?? void 0);
        case "/respond":
          return stub.respond(url.searchParams.get("text") ?? void 0);
        case "/messages":
          return stub.messagesList(Number(url.searchParams.get("after") ?? 0));
        case "/reset":
          return stub.reset();
        case "/autoreply":
          return json({ ok: true, autoReply: url.searchParams.get("on") === "1" });
        case "/idle":
          return json({ ok: true, idle: true });
        case "/catchup":
          return stub.catchup();
        case "/register-webhook":
          if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);
          return stub.registerWebhook(url.origin);
        case "/inject": {
          if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);
          return stub.ingest(await req.json().catch(() => null));
        }
        case "/wake":
        case "/sleep": {
          if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);
          return stub.power(url.pathname === "/wake" ? "wake" : "sleep");
        }
        case "/agent/v1/updates": {
          const offsetRaw = url.searchParams.get("offset");
          if (offsetRaw !== null && offsetRaw !== "" && !/^-?\d+$/.test(offsetRaw)) {
            return agentError(400, 131009, "Missing or malformed required fields", "offset must be an integer");
          }
          const limit = Number(url.searchParams.get("limit") ?? 50);
          const timeout = Number(url.searchParams.get("timeout") ?? 15);
          return stub.agentUpdates(limit, timeout, offsetRaw === null ? null : Number(offsetRaw), presentedBearer(url, req));
        }
        case "/agent/v1/messages":
          if (req.method !== "POST") {
            return agentError(400, 131009, "Missing or malformed required fields", "POST /agent/v1/messages requires a JSON body");
          }
          return stub.agentSend(await req.json().catch(() => null), presentedBearer(url, req));
        case "/agent/v1/statuses":
          if (req.method !== "POST") {
            return agentError(400, 131009, "Missing or malformed required fields", "POST /agent/v1/statuses requires a JSON body");
          }
          return stub.agentStatus(await req.json().catch(() => null), presentedBearer(url, req));
        case "/links/sync":
          if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);
          return stub.linksSync(await req.json().catch(() => null));
        case "/agent/v1/bind": {
          if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);
          const body = await req.json().catch(() => null);
          return stub.bind(
            typeof body?.operation_id === "string" ? body.operation_id : void 0,
            typeof body?.workspace_name === "string" ? body.workspace_name : void 0,
            typeof body?.repo_full_name === "string" ? body.repo_full_name : void 0,
            typeof body?.link_id === "string" ? body.link_id : void 0,
            typeof body?.connection_id === "string" ? body.connection_id : void 0
          );
        }
        case "/group-create":
          if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);
          return stub.groupCreate(await req.json().catch(() => null));
        case "/group-rename":
          if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);
          return stub.groupRename(await req.json().catch(() => null));
        case "/pair":
        case "/link":
        case "/paircode":
          return json({ ok: false, error: "Telegram bots pair via @BotFather; paste the token in the dashboard" }, 400);
        default:
          return json({ ok: false, routes: ["/health", "/status", "/send", "/respond", "/messages", "/reset", "/wake", "/sleep", "/catchup", "/webhook", "/links/sync", "/agent/v1/updates", "/agent/v1/media/:id", "/agent/v1/messages", "/agent/v1/statuses", "/agent/v1/bind", "/group-create", "/group-rename"] }, 404);
      }
    } catch (e) {
      return json(
        { ok: false, phase: "worker-fetch", error: String(e) },
        { status: 500 }
      );
    }
  }
};
export {
  TgSession,
  index_default as default
};
//# sourceMappingURL=index.js.map
