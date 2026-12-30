// BedrockAC QQ 连接器 · OneBot 桥（公开版可用，可选通道）
// 协议：OneBot v11（NapCat / Lagrange / go-cqhttp 均可）
// 链路：QQ 实现（正向 WebSocket）⇄ 本脚本 ⇄ Cloudflare Worker /api/qq/*
//   · 收到 message 事件 → POST {BANS_HOST}/api/qq/event（带 x-qq-token）
//   · 每 2.5 秒 GET {BANS_HOST}/api/qq/outbox → 调 OneBot send_group_msg / send_private_msg → ack
// 本脚本只主动出站访问 Worker 与本地 OneBot WS，不需要公网 IP、不需要端口映射。
//
// 用法：
//   node bans-system/qq-bot-bridge.mjs
// 配置（按优先级）：
//   BANS_HOST / QQ_TOKEN：环境变量，或 bans-system/keys.local.json（部署脚本会生成 QQ_TOKEN）
//   ONEBOT_WS / ONEBOT_TOKEN：环境变量，或 bans-system/qq-bot.local.json（{ "wsUrl": "ws://127.0.0.1:3001", "token": "", "pollMs": 2500 }）
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");

function readJson(p) {
  try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch (e) { return {}; }
}

export function toAction(item) {
  const t = String((item && item.target) || "");
  const message = String((item && item.message) || "");
  const m = /^(group|private):(\d+)$/.exec(t);
  if (!m || !message) return null;
  if (m[1] === "group") return { action: "send_group_msg", params: { group_id: Number(m[2]), message } };
  return { action: "send_private_msg", params: { user_id: Number(m[2]), message } };
}

export function loadConfig(env = process.env) {
  const keys = readJson(path.join(HERE, "keys.local.json"));
  const bot = readJson(path.join(HERE, "qq-bot.local.json"));
  const host = String(env.BANS_HOST || keys.BANS_HOST || "").replace(/\/+$/, "");
  const token = String(env.QQ_TOKEN || keys.QQ_TOKEN || "");
  const wsUrl = String(env.ONEBOT_WS || bot.wsUrl || "ws://127.0.0.1:3001");
  const onebotToken = String(env.ONEBOT_TOKEN || bot.token || "");
  const pollMs = Math.max(1000, Number(env.QQ_POLL_MS || bot.pollMs || 2500) || 2500);
  return { host, token, wsUrl, onebotToken, pollMs };
}

async function main() {
  const cfg = loadConfig();
  const once = process.argv.includes("--once");
  if (!cfg.host || !cfg.token) {
    console.error("缺少 BANS_HOST 或 QQ_TOKEN：先跑 node bans-system/deploy_bans_worker.cjs（会生成 QQ_TOKEN 写回 keys.local.json）");
    process.exit(1);
  }
  const wsUrl = cfg.wsUrl + (cfg.onebotToken ? (cfg.wsUrl.includes("?") ? "&" : "?") + "access_token=" + encodeURIComponent(cfg.onebotToken) : "");
  console.log(`[qq-bridge] worker=${cfg.host} onebot=${cfg.wsUrl} poll=${cfg.pollMs}ms`);

  let ws = null;
  let pollTimer = null;
  let polling = false;
  let closed = false;

  const log = (...a) => console.log(new Date().toLocaleTimeString("zh-CN", { hour12: false }), ...a);

  function wsSend(action) {
    if (!ws || ws.readyState !== 1) return false;
    ws.send(JSON.stringify(action));
    return true;
  }

  async function ack(ids) {
    if (!ids.length) return;
    try {
      await fetch(cfg.host + "/api/qq/outbox/ack", {
        method: "POST",
        headers: { "content-type": "application/json", "x-qq-token": cfg.token },
        body: JSON.stringify({ ids }),
      });
    } catch (e) { log("ack 失败（下轮会重发）:", e.message); }
  }

  async function pollOutbox() {
    if (polling || !ws || ws.readyState !== 1) return;
    polling = true;
    try {
      const r = await fetch(cfg.host + "/api/qq/outbox", { headers: { "x-qq-token": cfg.token } });
      if (!r.ok) { log("拉 outbox 失败:", r.status, await r.text().catch(() => "")); return; }
      const j = await r.json();
      const items = Array.isArray(j.items) ? j.items : [];
      if (!items.length) return;
      const sent = [];
      for (const it of items) {
        const action = toAction(it);
        if (!action) { sent.push(it.id); continue; }
        if (!wsSend(action)) break;
        sent.push(it.id);
        log("发出 ->", it.target, String(it.message).slice(0, 40).replace(/\n/g, " "));
      }
      await ack(sent);
    } catch (e) {
      log("poll 异常:", e.message);
    } finally {
      polling = false;
    }
  }

  function connect() {
    if (closed) return;
    ws = new WebSocket(wsUrl);
    ws.addEventListener("open", () => {
      log("OneBot WS 已连接");
      pollOutbox();
      if (pollTimer) clearInterval(pollTimer);
      pollTimer = setInterval(pollOutbox, cfg.pollMs);
      if (once) setTimeout(() => { closed = true; try { ws.close(); } catch (e) { } process.exit(0); }, 1200);
    });
    ws.addEventListener("message", async (ev) => {
      let data;
      try { data = JSON.parse(typeof ev.data === "string" ? ev.data : String(ev.data)); } catch (e) { return; }
      // 只转发消息事件；心跳/生命周期/自身发送回显（message_sent）忽略
      if (!data || data.post_type !== "message") return;
      if (!/^[/!！]/.test(String(data.raw_message || "").trim()) && !Array.isArray(data.message)) return;
      try {
        const r = await fetch(cfg.host + "/api/qq/event", {
          method: "POST",
          headers: { "content-type": "application/json", "x-qq-token": cfg.token },
          body: JSON.stringify(data),
        });
        if (!r.ok) log("转发事件失败:", r.status, await r.text().catch(() => ""));
      } catch (e) { log("转发事件异常:", e.message); }
      // 立刻拉一次出站队列，回复不用等下一个 poll 周期
      pollOutbox();
    });
    ws.addEventListener("close", () => {
      if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
      if (closed) return;
      log("OneBot WS 断开，3 秒后重连…");
      setTimeout(connect, 3000);
    });
    ws.addEventListener("error", () => { /* close 事件统一处理 */ });
  }

  process.on("SIGINT", () => { closed = true; try { ws && ws.close(); } catch (e) { } process.exit(0); });
  connect();
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  // Node 22+ 自带全局 WebSocket（无需 ws 依赖）；老版本给出明确提示
  if (typeof WebSocket === "undefined") {
    console.error("需要 Node 22+（自带 WebSocket）；当前 " + process.version);
    process.exit(1);
  }
  main().catch((e) => { console.error("[qq-bridge] FAIL:", e && e.message || e); process.exit(1); });
}
