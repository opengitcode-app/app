var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// src/slack-session.ts
import { DurableObject } from "cloudflare:workers";

// src/inbound-queue.ts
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
var InboundQueue = class {
  constructor(storage) {
    this.storage = storage;
    storage.sql.exec(`CREATE TABLE IF NOT EXISTS inbound_message (
      seq INTEGER PRIMARY KEY,
      account TEXT NOT NULL,
      wa_message_id TEXT NOT NULL,
      chat_jid TEXT NOT NULL,
      sender_id TEXT,
      thread_ts TEXT,
      text TEXT NOT NULL,
      message_ts INTEGER NOT NULL,
      event_type TEXT NOT NULL,
      notified INTEGER NOT NULL DEFAULT 0,
      link_id TEXT,
      context_id TEXT,
      UNIQUE (account, wa_message_id)
    )`);
    storage.sql.exec("CREATE INDEX IF NOT EXISTS inbound_link_seq ON inbound_message (link_id, seq)");
    storage.sql.exec("CREATE INDEX IF NOT EXISTS inbound_unnotified ON inbound_message (seq) WHERE notified = 0");
    storage.sql.exec(`CREATE TABLE IF NOT EXISTS seen_event (
      key TEXT PRIMARY KEY,
      seen_at INTEGER NOT NULL DEFAULT 0
    )`);
  }
  storage;
  static {
    __name(this, "InboundQueue");
  }
  /** Slack retries events with the same event_id; interactivity uses trigger_id + action_ts. */
  seenBefore(key) {
    return this.storage.sql.exec("SELECT key AS k FROM seen_event WHERE key = ?", key).toArray().length > 0;
  }
  markSeen(key) {
    this.storage.sql.exec(
      "INSERT OR IGNORE INTO seen_event (key, seen_at) VALUES (?, ?)",
      key,
      Date.now()
    );
  }
  record(account, rows) {
    let inserted = 0;
    for (const row of rows) {
      const result = this.storage.sql.exec(
        `INSERT INTO inbound_message (account, wa_message_id, chat_jid, sender_id, thread_ts, text, message_ts, event_type, link_id, context_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'notify', ?, ?)
         ON CONFLICT (account, wa_message_id) DO NOTHING RETURNING seq`,
        account,
        row.id,
        row.chat,
        row.senderId ?? null,
        row.threadTs ?? null,
        row.text,
        row.ts,
        row.linkId,
        row.contextId ?? null
      );
      inserted += result.toArray().length;
    }
    return inserted;
  }
  after(seq, limit, linkId) {
    return this.storage.sql.exec(
      "SELECT seq, account, wa_message_id, chat_jid, sender_id, thread_ts, text, message_ts, context_id FROM inbound_message WHERE seq > ? AND link_id = ? ORDER BY seq LIMIT ?",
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
      "SELECT seq, account, wa_message_id, chat_jid, sender_id, thread_ts, text, message_ts, context_id FROM inbound_message WHERE wa_message_id = ? AND link_id = ? ORDER BY seq DESC LIMIT 1",
      id,
      linkId
    ).toArray()[0];
  }
  unnotified(limit = 50, linkId) {
    return this.storage.sql.exec(
      "SELECT seq, account, wa_message_id, chat_jid, sender_id, thread_ts, text, message_ts, context_id FROM inbound_message WHERE notified = 0 AND link_id = ? ORDER BY seq LIMIT ?",
      linkId,
      limit
    ).toArray();
  }
  pendingCount(linkId) {
    const row = this.storage.sql.exec("SELECT count(*) AS c FROM inbound_message WHERE notified = 0 AND link_id = ?", linkId).toArray();
    return row[0]?.c ?? 0;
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
  /** seen_event only guards webhook redelivery; keep a bounded window. */
  trimSeen(window = 1e5) {
    this.storage.sql.exec(
      "DELETE FROM seen_event WHERE rowid < (SELECT max(rowid) FROM seen_event) - ?",
      window
    );
  }
  clear() {
    this.storage.sql.exec("DELETE FROM inbound_message");
    this.storage.sql.exec("DELETE FROM seen_event");
  }
};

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
var EMPTY_METRICS = {
  signatureFailures: 0,
  urlVerifications: 0,
  lastEventAt: null,
  lastVerificationAt: null,
  lastInteractionAt: null,
  lastSignatureFailureAt: null
};
var BIND_CURSOR_GRACE_MS = 5 * 6e4;
var BIND_WINDOW_MS = 10 * 6e4;
var PLACEHOLDER_TTL_MS = 10 * 6e4;
var PERM_TTL_MS = 10 * 6e4;
var RATE_LIMIT_PER_MIN = 60;
var TEAM_RATE_LIMIT_PER_MIN = 240;
var EDIT_COALESCE_MS = 1200;
var PROGRESS_QUIET_MS = 2e3;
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
var SlackSession = class extends DurableObject {
  static {
    __name(this, "SlackSession");
  }
  queue;
  links = {};
  linksVersion = 0;
  linksLoaded = false;
  binds = {};
  bindsLoaded = false;
  bot = null;
  botLoaded = false;
  pollGen = {};
  lastPollAt = {};
  progressClosedAt = {};
  progressSeq = /* @__PURE__ */ new Map();
  progressLatest = /* @__PURE__ */ new Map();
  statusWork = /* @__PURE__ */ new Map();
  constructor(state, env) {
    super(state, env);
    this.env = env;
    this.queue = new InboundQueue(state.storage);
    this.storage = state.storage;
  }
  // ---------- identity / metrics ----------
  async ensureBot() {
    if (this.botLoaded && this.bot) return this.bot;
    const cached = await this.storage.get("bot");
    if (cached?.botId) {
      this.bot = cached;
      this.botLoaded = true;
      return cached;
    }
    const fresh = await authTest(this.env.SLACK_BOT_TOKEN);
    if (!fresh) return null;
    this.bot = fresh;
    this.botLoaded = true;
    await this.storage.put("bot", fresh);
    return fresh;
  }
  async refreshBot() {
    const fresh = await authTest(this.env.SLACK_BOT_TOKEN);
    if (fresh) {
      this.bot = fresh;
      this.botLoaded = true;
      await this.storage.put("bot", fresh);
      return fresh;
    }
    return this.bot ?? await this.storage.get("bot") ?? null;
  }
  async metrics() {
    return { ...EMPTY_METRICS, ...await this.storage.get("metrics") ?? {} };
  }
  async writeMetrics(next) {
    await this.storage.put("metrics", next);
  }
  async recordSignatureFailure(route) {
    const m = await this.metrics();
    m.signatureFailures++;
    m.lastSignatureFailureAt = (/* @__PURE__ */ new Date()).toISOString();
    await this.writeMetrics(m);
    console.log(JSON.stringify({ event: "signature.failed", route }));
  }
  async recordVerification(route) {
    const m = await this.metrics();
    m.urlVerifications++;
    m.lastVerificationAt = (/* @__PURE__ */ new Date()).toISOString();
    await this.writeMetrics(m);
    console.log(JSON.stringify({ event: "url_verification", route }));
  }
  async recordInteraction() {
    const m = await this.metrics();
    m.lastInteractionAt = (/* @__PURE__ */ new Date()).toISOString();
    await this.writeMetrics(m);
    console.log(JSON.stringify({ event: "interactivity.handled" }));
  }
  async touchEvent() {
    const m = await this.metrics();
    m.lastEventAt = (/* @__PURE__ */ new Date()).toISOString();
    await this.writeMetrics(m);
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
    const matches = Object.entries(this.links).filter(([, link]) => safeEqual(link.bearerHash, hash));
    if (matches.length) {
      const primary = this.primaryLinkId();
      return matches.find(([id]) => id === primary)?.[0] ?? matches[0][0];
    }
    if (this.linksVersion === 0 && !Object.keys(this.links).length && safeEqual(await sha256Hex(this.env.BEARER_TOKEN ?? ""), hash)) {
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
  // ---------- Slack helpers ----------
  async sendText(channel, text, threadTs, mark = true) {
    const rendered = mark ? withAgentMark(waToSlackMrkdwn(text)) : waToSlackMrkdwn(text);
    return postMessage(this.env.SLACK_BOT_TOKEN, channel, rendered, { threadTs: threadTs ?? void 0 });
  }
  /** Part 6 control card: section text plus Stop/New/Workspaces/Status/Wake. */
  async sendControlCard(channel, text, threadTs) {
    const rendered = withAgentMark(waToSlackMrkdwn(text));
    return postMessage(this.env.SLACK_BOT_TOKEN, channel, rendered, {
      threadTs: threadTs ?? void 0,
      blocks: controlBlocks(rendered)
    });
  }
  // ---------- webhook ingest ----------
  /** Slack event_callback envelope: verify (front) → dedupe → filter → allowlist → queue. */
  async ingest(payload) {
    if (!payload || typeof payload !== "object" || payload.type !== "event_callback") {
      return json({ ok: true });
    }
    const eventId = typeof payload.event_id === "string" ? payload.event_id : "";
    if (!eventId) return json({ ok: true, ignored: "missing_event_id" });
    if (this.queue.seenBefore(eventId)) return json({ ok: true, duplicate: true });
    const bot = await this.ensureBot();
    if (!bot) {
      console.log(JSON.stringify({ event: "ingest.auth_failed" }));
      return json({ ok: false, error: "auth_failed" }, 503);
    }
    this.queue.markSeen(eventId);
    await this.touchEvent();
    const teamId = typeof payload.team_id === "string" ? payload.team_id : "";
    const appId = typeof payload.api_app_id === "string" ? payload.api_app_id : "";
    if (teamId || appId) {
      const current = await this.storage.get("eventIdentity") ?? {};
      const next = { ...current, ...teamId ? { teamId } : {}, ...appId ? { appId } : {} };
      if (next.teamId !== current.teamId || next.appId !== current.appId) {
        await this.storage.put("eventIdentity", next);
      }
    }
    const ev = payload.event;
    if (!ev || typeof ev !== "object") return json({ ok: true, ignored: "missing_event" });
    const type = typeof ev.type === "string" ? ev.type : "";
    if (type !== "app_mention" && type !== "message") {
      return json({ ok: true, ignored: "event_type" });
    }
    const subtype = typeof ev.subtype === "string" ? ev.subtype : "";
    if (subtype && subtype !== "thread_broadcast") {
      return json({ ok: true, ignored: "subtype" });
    }
    if (ev.bot_id || ev.app_id) return json({ ok: true, ignored: "bot" });
    const userId = typeof ev.user === "string" ? ev.user : "";
    if (!userId || userId === bot.userId) return json({ ok: true, ignored: "self" });
    const channel = typeof ev.channel === "string" ? ev.channel : "";
    const ts = typeof ev.ts === "string" ? ev.ts : "";
    const rawText = typeof ev.text === "string" ? ev.text : "";
    if (!channel || !ts || !rawText) return json({ ok: true, ignored: "missing_fields" });
    const isDm = ev.channel_type === "im" || isDmChannel(channel);
    if (type === "message" && !isDm && subtype !== "thread_broadcast") {
      return json({ ok: true, ignored: "channel_message" });
    }
    let text = rawText;
    if (type === "app_mention" && bot.userId) {
      text = text.replace(new RegExp(`<@${bot.userId}(?:\\|[^>]+)?>`, "g"), " ");
    }
    text = text.trim();
    if (!text) return json({ ok: true, ignored: "empty_text" });
    await this.loadBinds();
    const threadTs = eventThreadKey(channel, ev.thread_ts, ts);
    let link = Object.values(this.links).find((l) => l.chatJid === channel);
    if (!link) {
      const pending = Object.values(this.links).find(
        (l) => l.bindPending && !l.chatJid && (l.bindExpiresAt ?? 0) > Date.now()
      );
      if (pending) {
        pending.chatJid = channel;
        pending.ownerUserId = userId;
        this.binds[pending.linkId] = {
          ...this.bindFor(pending.linkId),
          boundAt: Date.now(),
          bindCursor: this.queue.maxSeq(pending.linkId)
        };
        await this.storage.put({ links: this.links, binds: this.binds });
        console.log(JSON.stringify({
          event: "bind.chat_captured",
          chat: channel,
          link_id: pending.linkId,
          team_id: teamId || null
        }));
        await this.sendControlCard(
          channel,
          "Slack connected. Send a prompt to begin; !wake / !sleep / !autowake control power.",
          threadTs
        );
        link = pending;
      } else {
        console.log(JSON.stringify({ event: "ingest.dropped", chat: channel, event_id: eventId }));
        const hasBoundChat = Object.values(this.links).some((entry) => entry.chatJid);
        await this.sendText(
          channel,
          hasBoundChat ? "This OpenCode app is linked to another chat. Unlink its workspace in the dashboard to re-link." : "No workspace is linked to this Slack app. Link a workspace in the dashboard, then send a message here.",
          threadTs,
          false
        );
        return json({ ok: true, dropped: "not_allowlisted" });
      }
    }
    const rate = await this.rateLimited(channel, teamId || await this.metricsTeamId() || bot.teamId);
    if (rate) {
      console.log(JSON.stringify({ event: "ingest.rate_limited", chat: channel, event_id: eventId, scope: rate }));
      return json({ ok: true, dropped: "rate_limited" });
    }
    const command = parseSlackCommand(text);
    if (command) {
      if (command.action === "passthrough") {
        if (command.text === "/status") {
          await this.sendControlCard(channel, "Workspace controls \u2014 pick an action, or send a prompt:", threadTs);
          return json({ ok: true, handled: "chat_command", card: "controls" });
        }
        const inserted2 = await this.queueAndWake(link, channel, {
          id: ts,
          senderId: userId,
          text: command.text,
          ts: Math.floor(Number(ts) || Date.now() / 1e3),
          threadTs
        });
        return json({ ok: true, queued: inserted2, handled: "chat_command" });
      }
      await this.handleChatCommand(link, command, channel, threadTs);
      return json({ ok: true, handled: "chat_command" });
    }
    const inserted = await this.queueAndWake(link, channel, {
      id: ts,
      senderId: userId,
      text,
      ts: Math.floor(Number(ts) || Date.now() / 1e3),
      threadTs
    });
    return json({ ok: true, queued: inserted });
  }
  async metricsTeamId() {
    const identity = await this.storage.get("eventIdentity") ?? {};
    return identity.teamId ?? null;
  }
  async rateLimited(chat, teamId) {
    const cap = Number(this.env.RATE_LIMIT_PER_MIN) || RATE_LIMIT_PER_MIN;
    const teamCap = Number(this.env.TEAM_RATE_LIMIT_PER_MIN) || TEAM_RATE_LIMIT_PER_MIN;
    const windowStart = Math.floor(Date.now() / 6e4) * 6e4;
    const bump = /* @__PURE__ */ __name(async (key, limit) => {
      const current = await this.storage.get(key);
      const count = !current || current.window !== windowStart ? 1 : current.count + 1;
      await this.storage.put(key, { window: windowStart, count });
      return count > limit;
    }, "bump");
    if (await bump(`rl:${chat}`, cap)) return "chat";
    if (teamId && await bump(`rlTeam:${teamId}`, teamCap)) return "team";
    return null;
  }
  async queueAndWake(link, chat, row) {
    const bot = await this.ensureBot();
    const account = bot?.botId ?? this.env.CONNECTION_ID ?? "slack";
    const inserted = this.queue.record(account, [{
      ...row,
      chat,
      linkId: link.linkId
    }]);
    if (inserted > 0) {
      const current = this.links[link.linkId];
      if (current?.chatJid === chat) await this.wakeOrSchedule(current, row.threadTs ?? null);
    }
    return inserted;
  }
  async wakeOrSchedule(link, threadTs) {
    if (!link.chatJid || link.bindPending) return;
    if (link.autoWake) {
      this.ctx.waitUntil(this.autoWake(link, link.chatJid, threadTs));
    } else if (await this.storage.getAlarm() === null) {
      await this.storage.setAlarm(Date.now() + 12e4);
    }
  }
  async autoWake(link, chat, threadTs) {
    const key = `lastWake:${link.linkId}`;
    const last = await this.storage.get(key) ?? 0;
    if (Date.now() - last < 9e4) return;
    await this.storage.put(key, Date.now());
    const result = await edgePower(this.env, "wake", crypto.randomUUID(), link.linkId);
    if (result.status >= 200 && result.status < 300) {
      const edge = result.body.edge ?? {};
      if (!edge.already) await this.sendText(chat, "Starting the workspace\u2026", threadTs);
      return;
    }
    await this.sendText(chat, powerFailureText(result), threadTs);
  }
  async handleChatCommand(link, command, chat, threadTs) {
    console.log(JSON.stringify({ event: "chat.command", action: command.action, link_id: link.linkId }));
    if (command.action === "unknown") {
      await this.sendText(chat, HELP_LINE, threadTs);
      return;
    }
    if (command.action === "passthrough") return;
    if (command.action === "link") {
      await this.sendText(
        chat,
        link.workspaceId ? `Linked workspace: ${link.workspaceId}. Prompts here drive that workspace; manage links in the dashboard.` : "No workspace is linked yet. Link one from the dashboard, then send !link again.",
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
    await this.sendText(chat, reply, threadTs);
  }
  // ---------- interactivity ----------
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
    if (this.queue.seenBefore(dedupeKey)) return json({ ok: true, duplicate: true });
    this.queue.markSeen(dedupeKey);
    await this.loadLinks();
    const link = Object.values(this.links).find((l) => l.chatJid === channel);
    if (!link) {
      console.log(JSON.stringify({ event: "interactivity.dropped", chat: channel || null }));
      return json({ ok: true, dropped: "not_allowlisted" });
    }
    if (actionId.startsWith("oc_perm")) {
      return this.handlePermissionAction(link, {
        value,
        channel,
        userId,
        triggerId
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
    const key = `perm:${link.linkId}:${requestId}`;
    const entry = await this.storage.get(key);
    if (!entry || entry.expiresAt <= Date.now() || entry.chat !== ctx.channel) {
      if (entry && entry.expiresAt <= Date.now()) {
        await this.storage.delete(key);
        console.log(JSON.stringify({
          event: "perm.expired",
          link_id: entry.linkId,
          request_id: entry.requestId
        }));
      }
      return json({ ok: true, expired: true });
    }
    await this.storage.delete(key);
    const approve = choice === "allow";
    if (link.chatJid === entry.chat) {
      await this.queueAndWake(link, entry.chat, {
        id: `perm-${entry.cardTs}`,
        senderId: ctx.userId || null,
        text: approve ? "\u{1F44D}" : "\u{1F44E}",
        ts: Math.floor(Date.now() / 1e3),
        threadTs: entry.threadTs,
        contextId: entry.cardTs
      });
    }
    const mentionId = /^[A-Za-z0-9_-]+$/.test(ctx.userId) ? ctx.userId : "someone";
    const verdict = `${approve ? "Approved" : "Denied"} by <@${mentionId}>`;
    await updateMessage(
      this.env.SLACK_BOT_TOKEN,
      entry.chat,
      entry.cardTs,
      verdict,
      { blocks: cardTextBlocks(verdict) }
    );
    console.log(JSON.stringify({
      event: "perm.callback",
      choice,
      link_id: link.linkId,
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
    const inserted = await this.queueAndWake(link, ctx.channel, {
      id,
      senderId: ctx.userId || null,
      text,
      ts: Math.floor(Date.now() / 1e3),
      threadTs: ctx.threadTs,
      contextId: null
    });
    console.log(JSON.stringify({ event: "chat.command", action, link_id: link.linkId, via: "button" }));
    await this.recordInteraction();
    return json({ ok: true, handled: "control_action", action, queued: inserted });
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
  /** Cron sweep: unanswered permission cards deny instead of stranding. */
  async expirePermissions() {
    let swept = 0;
    let budget = 10;
    for (const [name, entry] of await this.storage.list({ prefix: "perm:" })) {
      if (!entry || entry.expiresAt > Date.now()) continue;
      if (budget-- <= 0) break;
      await this.storage.delete(name);
      const link = this.links[entry.linkId];
      if (link && link.chatJid === entry.chat) {
        await this.queueAndWake(link, entry.chat, {
          id: `perm-timeout-${entry.cardTs}`,
          senderId: null,
          text: "\u{1F44E}",
          ts: Math.floor(Date.now() / 1e3),
          threadTs: entry.threadTs,
          contextId: entry.cardTs
        });
      }
      await updateMessage(
        this.env.SLACK_BOT_TOKEN,
        entry.chat,
        entry.cardTs,
        "Expired",
        { blocks: cardTextBlocks("Expired") }
      );
      console.log(JSON.stringify({
        event: "perm.timeout_deny",
        link_id: entry.linkId,
        request_id: entry.requestId
      }));
      swept++;
    }
    return swept;
  }
  /** Alarm: rows sat unclaimed. Auto-wake links retry; manual links get told. */
  async alarm() {
    await this.loadLinks();
    for (const link of Object.values(this.links)) {
      if (!link.chatJid || link.bindPending) continue;
      const pending = this.queue.unnotified(50, link.linkId);
      const stale = pending.find((row) => Date.now() / 1e3 - row.message_ts > 120);
      if (!stale) continue;
      if (link.autoWake) {
        const key = `wakeAttempts:${link.linkId}`;
        const attempts = await this.storage.get(key) ?? 0;
        if (attempts >= 3) {
          await this.queue.markNotified(pending.map((r) => r.seq));
          await this.storage.delete(key);
          await this.sendText(
            link.chatJid,
            "The workspace didn't come up. Reply !wake or check the dashboard.",
            stale.thread_ts
          );
          continue;
        }
        await this.storage.put(key, attempts + 1);
        await this.autoWake(link, link.chatJid, stale.thread_ts);
        const alarm = await this.storage.getAlarm();
        if (alarm === null) await this.storage.setAlarm(Date.now() + 12e4);
      } else {
        await this.queue.markNotified(pending.map((r) => r.seq));
        await this.sendText(
          link.chatJid,
          "OpenCode isn't running. Reply !wake to start it, or open the dashboard.",
          stale.thread_ts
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
      await sleep2(500);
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
    const first = rows[0];
    const fromId = first.sender_id ?? first.chat_jid;
    const account = this.bot?.botId ?? first.account ?? "slack";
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
      next_offset: rows[rows.length - 1].seq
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
    const participant = body.to === void 0 ? null : parseUserParticipant(body.to);
    if (body.to !== void 0 && !participant) {
      return agentError(
        400,
        131009,
        "Missing or malformed required fields",
        'Invalid participant format; expected "user:<slack user id>"'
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
        'Field "context.message_id" must be a ts issued to this feed'
      );
    }
    const target = quoted?.chat_jid ?? linkChat;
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
      await this.storage.put(`perm:${linkId}:${permRequestId}`, {
        requestId: permRequestId,
        linkId,
        chat: target,
        cardTs: id,
        threadTs: threadTs ?? null,
        expiresAt: Date.now() + this.permTtlMs()
      });
      console.log(JSON.stringify({ event: "perm.sent", link_id: linkId, request_id: permRequestId }));
    }
    if (typeof replyTo === "string") {
      await this.serializeStatus(linkId, () => this.clearPlaceholder(linkId, replyTo));
    } else {
      await this.serializeStatus(linkId, () => this.clearPlaceholder(linkId));
    }
    return json({
      messaging_product: "whatsapp",
      contacts: [{ input: body.to, wa_id: participant ? `user:${participant}` : `user:${quoted?.sender_id ?? target}` }],
      messages: [{ id }]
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
      return agentError(400, 131009, "Missing or malformed required fields", 'Field "message_id" must be a ts issued by this platform');
    }
    const typing = body.typing_indicator;
    if (typing != null && (typeof typing !== "object" || typing.type !== "text")) {
      return agentError(400, 131009, "Missing or malformed required fields", 'typing_indicator.type must be "text"');
    }
    const row = this.queue.byMessageId(messageId, linkId);
    if (!row) {
      return agentError(400, 131009, "Missing or malformed required fields", 'Field "message_id" must be a ts issued by this platform');
    }
    if (body.opengitcode_progress === null) {
      await this.serializeStatus(linkId, () => this.clearPlaceholder(linkId, messageId));
      return json({ success: true });
    }
    if (!typing) return json({ success: true });
    const progress = typeof body.opengitcode_progress === "string" ? body.opengitcode_progress.trim().slice(0, 2e3) : "";
    const link = this.links[linkId];
    if (!link?.chatJid) return json({ success: true });
    const clean = progress.replace(/`([^`\n]*)`/g, (_m, inner) => `\`${inner.replace(/__/g, "_")}\``);
    const frame = withAgentMark(waToSlackMrkdwn(clean || "Working\u2026"));
    const key = this.placeholderKey(linkId, row.wa_message_id);
    const gen = (this.progressSeq.get(key) ?? 0) + 1;
    this.progressSeq.set(key, gen);
    this.progressLatest.set(key, { gen, frame });
    await this.serializeStatus(linkId, () => this.showProgress(linkId, row, frame, gen));
    return json({ success: true });
  }
  serializeStatus(linkId, work) {
    const run = (this.statusWork.get(linkId) ?? Promise.resolve()).then(work, work);
    const tail = run.then(() => void 0, () => void 0);
    this.statusWork.set(linkId, tail);
    void tail.then(() => {
      if (this.statusWork.get(linkId) === tail) this.statusWork.delete(linkId);
    });
    return run;
  }
  placeholderKey(linkId, promptTs) {
    return `${linkId}:${promptTs}`;
  }
  async showProgress(linkId, row, frame, gen) {
    const key = this.placeholderKey(linkId, row.wa_message_id);
    if (Date.now() - (this.progressClosedAt[key] ?? 0) < PROGRESS_QUIET_MS) return;
    const storageKey = `ph:${key}`;
    const existing = await this.storage.get(storageKey);
    if (existing) {
      if (gen < (existing.gen ?? 0)) return;
      if (existing.lastText === frame) {
        existing.at = Date.now();
        existing.lastEditAt = existing.lastEditAt ?? Date.now();
        existing.gen = Math.max(existing.gen ?? 0, gen);
        await this.storage.put(storageKey, existing);
        return;
      }
      const wait = existing.lastEditAt + this.coalesceMs() - Date.now();
      if (wait > 0) await sleep2(wait);
      const current = await this.storage.get(storageKey);
      if (!current || current.ts !== existing.ts) return;
      const latest = this.progressLatest.get(key);
      const target = latest && latest.gen >= gen ? latest : { gen, frame };
      if (target.frame === current.lastText) {
        current.gen = Math.max(current.gen ?? 0, target.gen);
        await this.storage.put(storageKey, current);
        return;
      }
      const edited = await updateMessage(
        this.env.SLACK_BOT_TOKEN,
        current.chat,
        current.ts,
        target.frame,
        { blocks: progressBlocks(target.frame) }
      );
      if (edited.ok) {
        current.at = Date.now();
        current.lastEditAt = Date.now();
        current.lastText = target.frame;
        current.gen = target.gen;
        await this.storage.put(storageKey, current);
        return;
      }
      if (edited.error !== "message_not_found") {
        console.log(JSON.stringify({ event: "progress.edit_failed", link_id: linkId, error: edited.error ?? null }));
        return;
      }
      await this.storage.delete(storageKey);
    }
    const posted = await postMessage(
      this.env.SLACK_BOT_TOKEN,
      row.chat_jid,
      frame,
      { threadTs: row.thread_ts ?? void 0, blocks: progressBlocks(frame) }
    );
    const createdTs = posted.data?.ts;
    if (posted.ok && typeof createdTs === "string" && createdTs) {
      const now = Date.now();
      await this.storage.put(storageKey, {
        linkId,
        promptTs: row.wa_message_id,
        chat: row.chat_jid,
        ts: createdTs,
        threadTs: row.thread_ts,
        at: now,
        lastEditAt: now,
        lastText: frame,
        gen
      });
    } else if (!posted.ok) {
      console.log(JSON.stringify({ event: "progress.post_failed", link_id: linkId, error: posted.error ?? null }));
    }
  }
  async clearPlaceholder(linkId, promptTs) {
    let cleared = 0;
    const keys = [];
    if (promptTs !== void 0) {
      keys.push(`ph:${this.placeholderKey(linkId, promptTs)}`);
    } else {
      for (const [name] of await this.storage.list({ prefix: `ph:${linkId}:` })) keys.push(name);
    }
    for (const storageKey of keys) {
      if (cleared >= 10) break;
      const entry = await this.storage.get(storageKey);
      if (!entry) continue;
      await deleteMessage(this.env.SLACK_BOT_TOKEN, entry.chat, entry.ts);
      await this.storage.delete(storageKey);
      this.progressClosedAt[this.placeholderKey(linkId, entry.promptTs)] = Date.now();
      cleared++;
    }
    if (promptTs !== void 0) {
      this.progressClosedAt[this.placeholderKey(linkId, promptTs)] = Date.now();
    }
    for (const storageKey of keys) {
      const key = storageKey.slice(3);
      this.progressLatest.delete(key);
      this.progressSeq.delete(key);
    }
    return cleared;
  }
  async catchup() {
    await this.loadLinks();
    const trimmed = this.queue.trim();
    this.queue.trimSeen();
    const now = Date.now();
    let bindsExpired = 0;
    for (const link of Object.values(this.links)) {
      if (link.bindPending && !link.chatJid && (link.bindExpiresAt ?? 0) <= now) {
        link.bindPending = false;
        bindsExpired++;
      }
    }
    if (bindsExpired) await this.storage.put("links", this.links);
    const ttl = this.placeholderTtlMs();
    let placeholdersExpired = 0;
    let budget = 10;
    for (const [storageKey, entry] of await this.storage.list({ prefix: "ph:" })) {
      if (!entry || now - entry.at <= ttl) continue;
      if (budget-- <= 0) break;
      await deleteMessage(this.env.SLACK_BOT_TOKEN, entry.chat, entry.ts);
      await this.storage.delete(storageKey);
      this.progressClosedAt[this.placeholderKey(entry.linkId, entry.promptTs)] = now;
      placeholdersExpired++;
    }
    const permExpired = await this.expirePermissions();
    return json({
      ok: true,
      trimmed,
      placeholders_expired: placeholdersExpired,
      perm_expired: permExpired,
      binds_expired: bindsExpired
    });
  }
  // ---------- management ----------
  async health() {
    return json({
      ok: true,
      relay: "slack",
      commands: ["!wake", "!sleep", "!autowake on|off", "!link"],
      ts: (/* @__PURE__ */ new Date()).toISOString()
    });
  }
  async status() {
    await this.loadLinks();
    const identity = await this.refreshBot();
    const m = await this.metrics();
    const eventIdentity = await this.storage.get("eventIdentity") ?? {};
    const now = Date.now();
    let queueDepth = 0;
    for (const link of Object.values(this.links)) queueDepth += this.queue.pendingCount(link.linkId);
    const placeholders = await this.storage.list({ prefix: "ph:" });
    const lastPoll = Object.values(this.lastPollAt).reduce((a, b) => Math.max(a, b), 0);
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
      signature_failures: m.signatureFailures,
      url_verifications: m.urlVerifications,
      last_event_at: m.lastEventAt,
      last_verification_at: m.lastVerificationAt,
      last_interaction_at: m.lastInteractionAt,
      last_signature_failure_at: m.lastSignatureFailureAt,
      queue_depth: queueDepth,
      placeholder_count: placeholders.size,
      last_poll_at: lastPoll || null,
      links: Object.values(this.links).map((link) => ({
        link_id: link.linkId,
        chat_jid: link.chatJid,
        auto_wake: link.autoWake,
        bind_pending: link.bindPending === true && !link.chatJid && (link.bindExpiresAt ?? 0) > now,
        bind_unconfirmed: link.bindPending === true && Boolean(link.chatJid),
        bind_expires_at: link.bindExpiresAt ?? null,
        workspace_id: link.workspaceId ?? null
      }))
    });
  }
  async send(text, to) {
    await this.loadLinks();
    const chat = to ?? this.primaryLinkChat();
    if (!chat) return json({ ok: false, error: "no linked chat" }, 404);
    const rendered = waToSlackMrkdwn(text);
    const sent = await postMessage(this.env.SLACK_BOT_TOKEN, chat, rendered);
    return sent.ok ? json({ ok: true, jid: chat, messageId: sent.data?.ts, text: rendered }) : json({ ok: false, error: sent.error ?? "send failed" }, sent.status || 503);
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
    await this.storage.put("binds", this.binds);
    await this.storage.deleteAll({ prefix: "ph:" });
    await this.storage.deleteAll({ prefix: "perm:" });
    this.progressClosedAt = {};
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
    const previous = this.links;
    const next = {};
    for (const raw of list) {
      const row = raw;
      const id = typeof row?.link_id === "string" ? row.link_id.trim().slice(0, 64) : "";
      const hash = typeof row?.bearer_hash === "string" ? row.bearer_hash.trim().toLowerCase() : "";
      if (!id || !/^[0-9a-f]{64}$/.test(hash)) {
        return json({ ok: false, error: "each link needs link_id and a sha-256 bearer_hash" }, 400);
      }
      const bindPending = row?.bind_pending === true;
      const prior = previous[id];
      const chatJid = typeof row?.chat_jid === "string" && row.chat_jid ? row.chat_jid : bindPending && prior?.bindPending ? prior.chatJid : null;
      next[id] = {
        linkId: id,
        feedId: typeof row?.feed_id === "string" ? row.feed_id : "",
        bearerHash: hash,
        chatJid,
        ownerUserId: chatJid === prior?.chatJid ? prior?.ownerUserId : void 0,
        autoWake: row?.auto_wake !== false,
        workspaceId: typeof row?.workspace_id === "string" && row.workspace_id ? row.workspace_id : void 0,
        bindPending,
        bindExpiresAt: typeof row?.bind_expires_at === "number" ? row.bind_expires_at : bindPending ? Date.now() + BIND_WINDOW_MS : void 0
      };
    }
    this.links = next;
    this.linksVersion = version;
    await this.storage.put({ links: this.links, linksVersion: version });
    this.bindsLoaded = false;
    for (const link of Object.values(next)) {
      const prior = previous[link.linkId];
      if (!prior?.bindPending || link.bindPending || !link.chatJid || link.chatJid !== prior.chatJid) continue;
      const queued = this.queue.unnotified(1, link.linkId)[0];
      if (queued) await this.wakeOrSchedule(link, queued.thread_ts);
    }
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
      await this.sendControlCard(
        chat,
        `Bound to workspace "${workspaceName.replace(/[\r\n]+/g, " ").slice(0, 80)}". Send a prompt to begin.`
      );
    }
    return json({ ok: true, operation_id: operationId, boundAt: now, bindCursor: cursor, connection: "open" });
  }
  async groupCreate(body) {
    await this.loadLinks();
    const linkId = typeof body?.link_id === "string" && body.link_id.trim() ? body.link_id.trim().slice(0, 64) : this.primaryLinkId();
    const chat = linkId ? this.links[linkId]?.chatJid : null;
    if (!chat) return json({ ok: false, error: "no chat yet; the user must message the app first" }, 404);
    return json({ ok: true, jid: chat, name: chat, created: false });
  }
  async groupRename(body) {
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    if (!name) return json({ ok: false, error: "name=<new chat name> is required" }, 400);
    return json({ ok: true, name, note: "Slack chats cannot be renamed; display name lives in Edge" });
  }
  async power(action) {
    await this.loadLinks();
    const linkId = this.primaryLinkId();
    const result = await edgePower(this.env, action, crypto.randomUUID(), linkId ?? void 0);
    return json(result.body, result.status);
  }
};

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
async function verifyAndEcho(stub, payload, route) {
  if (payload.type !== "url_verification") return null;
  if (typeof payload.challenge !== "string") return json2({ ok: false, error: "invalid challenge" }, 400);
  await stub.recordVerification(route);
  return json2({ challenge: payload.challenge });
}
__name(verifyAndEcho, "verifyAndEcho");
var index_default = {
  async scheduled(_event, env, ctx) {
    const stub = env.SLACK.get(env.SLACK.idFromName(env.DO_NAME?.trim() || "smoke"));
    ctx.waitUntil(stub.catchup().catch(() => {
    }));
  },
  async fetch(req, env) {
    try {
      const url = new URL(req.url);
      const stub = env.SLACK.get(env.SLACK.idFromName(env.DO_NAME?.trim() || "smoke"));
      if (url.pathname === "/webhook" || url.pathname === "/interactivity") {
        const route = url.pathname.slice(1);
        if (req.method !== "POST") return json2({ ok: false, error: "POST only" }, 405);
        const raw = await req.text();
        if (!await verifySlackSignature(req, raw, env.SLACK_SIGNING_SECRET)) {
          await stub.recordSignatureFailure(route).catch(() => {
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
          const verification2 = await verifyAndEcho(stub, body, route);
          if (verification2) return verification2;
          return stub.ingest(body);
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
        const verification = await verifyAndEcho(stub, payload, route);
        if (verification) return verification;
        return stub.handleInteractivity(payload);
      }
      if (!FEED_ROUTES.has(url.pathname) && !authorized(url, req, env)) {
        return json2({ ok: false, error: "unauthorized" }, 401);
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
          return json2({ ok: true, autoReply: url.searchParams.get("on") === "1" });
        case "/idle":
          return json2({ ok: true, idle: true });
        case "/catchup":
          return stub.catchup();
        case "/inject": {
          if (env.ALLOW_INJECT !== "1") return json2({ ok: false, error: "not found" }, 404);
          if (req.method !== "POST") return json2({ ok: false, error: "POST only" }, 405);
          return stub.ingest(await req.json().catch(() => null));
        }
        case "/wake":
        case "/sleep": {
          if (req.method !== "POST") return json2({ ok: false, error: "POST only" }, 405);
          return stub.power(url.pathname === "/wake" ? "wake" : "sleep");
        }
        case "/agent/v1/updates": {
          const offsetRaw = url.searchParams.get("offset");
          if (offsetRaw !== null && offsetRaw !== "" && !/^-?\d+$/.test(offsetRaw)) {
            return agentError2(400, 131009, "Missing or malformed required fields", "offset must be an integer");
          }
          const limit = Number(url.searchParams.get("limit") ?? 50);
          const timeout = Number(url.searchParams.get("timeout") ?? 15);
          return stub.agentUpdates(limit, timeout, offsetRaw === null ? null : Number(offsetRaw), presentedBearer(url, req));
        }
        case "/agent/v1/messages":
          if (req.method !== "POST") {
            return agentError2(400, 131009, "Missing or malformed required fields", "POST /agent/v1/messages requires a JSON body");
          }
          return stub.agentSend(await req.json().catch(() => null), presentedBearer(url, req));
        case "/agent/v1/statuses":
          if (req.method !== "POST") {
            return agentError2(400, 131009, "Missing or malformed required fields", "POST /agent/v1/statuses requires a JSON body");
          }
          return stub.agentStatus(await req.json().catch(() => null), presentedBearer(url, req));
        case "/links/sync":
          if (req.method !== "POST") return json2({ ok: false, error: "POST only" }, 405);
          return stub.linksSync(await req.json().catch(() => null));
        case "/agent/v1/bind": {
          if (req.method !== "POST") return json2({ ok: false, error: "POST only" }, 405);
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
          if (req.method !== "POST") return json2({ ok: false, error: "POST only" }, 405);
          return stub.groupCreate(await req.json().catch(() => null));
        case "/group-rename":
          if (req.method !== "POST") return json2({ ok: false, error: "POST only" }, 405);
          return stub.groupRename(await req.json().catch(() => null));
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
      return json2({ ok: false, phase: "worker-fetch", error: String(e) }, 500);
    }
  }
};
export {
  SlackSession,
  index_default as default
};
//# sourceMappingURL=index.js.map
