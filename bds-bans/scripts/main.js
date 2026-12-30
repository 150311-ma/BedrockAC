// BedrockBans - syncs ban list from https://__BANS_HOST__ and kicks banned players on join.
// LiteBans-style enforcement on BDS 26.70 via @minecraft/server + @minecraft/server-net + @minecraft/server-admin.
import { world, system } from "@minecraft/server";
import { http, HttpRequest, HttpRequestMethod, HttpHeader } from "@minecraft/server-net";
import { kickPlayer } from "@minecraft/server-admin";

const API = "https://__BANS_HOST__/api/bans";
const KEY = "__BDS_KEY__";
const REFRESH_MS = 15000;

let bans = new Map(); // lowercase name -> {id, name, reason, expiresAt}
let fetching = false;
let lastFetch = 0;
let syncedOnce = false;
let lastErr = "";
const kicked = new Map(); // lowercase name -> "banId|result"，同一封禁同一种结果只记一次日志

console.warn("[BedrockBans] boot, script loaded v3 (beijing + fzbop)");

// ★ 1.26.70 实测：@minecraft/server 的 Player 没有 kick()（typeof undefined）。
// BDS 踢人必须走 @minecraft/server-admin 的 kickPlayer(player, reason)；旧 API 与 /kick 命令只兜底。
function kickNow(t, reason) {
  if (!t) return "no-player";
  const msg = String(reason == null ? "Kicked" : reason);
  const errs = [];
  try {
    if (typeof kickPlayer === "function") { kickPlayer(t, msg); return "admin-ok"; }
    errs.push("admin=" + typeof kickPlayer);
  } catch (e) { errs.push("admin(" + String(e).slice(0, 60) + ")"); }
  try {
    if (typeof t.kick === "function") { t.kick(msg); return "kick-ok"; }
  } catch (e) { errs.push("kick(" + String(e).slice(0, 60) + ")"); }
  try {
    if (t.dimension && typeof t.dimension.runCommand === "function") {
      const res = t.dimension.runCommand('kick "' + t.name + '" ' + msg.replace(/[\r\n"]/g, " "));
      if (res && res.successCount > 0) return "cmd-ok";
      errs.push("cmd(sc=" + (res && res.successCount) + ")");
    }
  } catch (e) { errs.push("cmd(" + String(e).slice(0, 60) + ")"); }
  return "fail[" + errs.join(";") + "]";
}

function refresh() {
  if (fetching) return;
  fetching = true;
  try {
    const req = new HttpRequest(API);
    req.method = HttpRequestMethod.Get;
    req.headers = [new HttpHeader("X-API-Key", KEY)];
    http.request(req).then((res) => {
      try {
        const status = res && res.status;
        const body = res && res.body ? String(res.body) : "";
        if (status && status !== 200) {
          if (lastErr !== "http" + status) { lastErr = "http" + status; console.warn("[BedrockBans] /api/bans status=" + status); }
        } else if (body) {
          const data = JSON.parse(body);
          if (data && Array.isArray(data.bans)) {
            const m = new Map();
            for (const b of data.bans) {
              if (b && b.name) m.set(String(b.name).toLowerCase(), b);
            }
            bans = m;
            lastErr = "";
            if (!syncedOnce) { syncedOnce = true; console.warn("[BedrockBans] synced bans=" + m.size); }
          }
        }
      } catch (e) {
        if (lastErr !== "parse") { lastErr = "parse"; console.warn("[BedrockBans] parse err=" + String(e).slice(0, 80)); }
      }
      fetching = false;
    }).catch((e) => {
      fetching = false;
      if (lastErr !== "net") { lastErr = "net"; console.warn("[BedrockBans] fetch err=" + String(e).slice(0, 80)); }
    });
  } catch (e) { fetching = false; }
}

/** 到期时间统一按北京时间（UTC+8）显示：toISOString() 是 UTC，直出会少 8 小时，玩家会以为解封时间错了 */
/** 玩家端封禁原因：优先用 Worker 已模糊化的 displayReason；旧数据/旧 Worker 本地兜底模糊化（绝不显示规则 ID/分数/阈值） */
function vagueBanReason(b) {
  if (b && typeof b.displayReason === "string" && b.displayReason) return b.displayReason;
  const raw = String((b && b.reason) || "");
  const by = String((b && b.by) || "");
  const isAuto = by === "BedrockAC 自动" || /^BedrockAC\b/i.test(raw);
  if (!isAuto) return raw || "未填写原因";
  const cats = [];
  const add = (c) => { if (c && cats.indexOf(c) < 0) cats.push(c); };
  const re = /\b(move|combat|packet|use|replay|fp|env|root|emu|dbg|hook|proc|ace|mem|desk|sig|client)\.[a-z0-9_]+/gi;
  let m;
  while ((m = re.exec(raw))) {
    const pf = m[1].toLowerCase();
    if (pf === "move") add("移动异常");
    else if (pf === "combat") add("战斗异常");
    else if (pf === "packet") add("数据包异常");
    else if (pf === "use" || pf === "replay") add("交互异常");
    else if (pf === "fp" || pf === "env") add("操作特征异常");
    else add("客户端环境异常");
  }
  return "检测到违规行为" + (cats.length ? "（" + cats.slice(0, 2).join("、") + "）" : "");
}

function fmtBeijing(ts) {
  const d = new Date(Number(ts) + 8 * 3600 * 1000);
  const p2 = (n) => String(n).padStart(2, "0");
  return d.getUTCFullYear() + "-" + p2(d.getUTCMonth() + 1) + "-" + p2(d.getUTCDate()) + " " +
    p2(d.getUTCHours()) + ":" + p2(d.getUTCMinutes());
}

// fzbop：OP 豁免任何封禁（桥脚本在 world 动态属性写 on/off，默认 on）
const OP_NAMES = []; // OP 判定兜底名单（isOp() 旧 BDS 有恒 false bug）
function isOperator(player) {
  try {
    if (typeof player.isOp === "function" && player.isOp() === true) return true;
  } catch (e) { }
  try {
    const lv = player.playerPermissionLevel;
    if (typeof lv === "number" && lv >= 2) return true;
    if (lv && typeof lv === "object" && /Operator/i.test(String(lv))) return true;
  } catch (e) { }
  return OP_NAMES.indexOf(String(player.name).toLowerCase()) >= 0;
}

function checkPlayers() {
  if (bans.size === 0) return;
  let fzbopOn = true;
  try {
    const v = world.getDynamicProperty("fzbop");
    if (typeof v === "boolean") fzbopOn = v;
  } catch (e) { }
  const now = Date.now();
  for (const p of world.getAllPlayers()) {
    const low = String(p.name).toLowerCase();
    if (fzbopOn && isOperator(p)) {
      if (kicked.get(low) !== "op-exempt") {
        kicked.set(low, "op-exempt");
        console.warn("[BedrockBans] skip " + p.name + "（fzbop on：OP 豁免任何封禁）");
      }
      continue;
    }
    const b = bans.get(low);
    if (!b) continue;
    if (b.expiresAt && b.expiresAt <= now) continue;
    const until = b.expiresAt
      ? ("，解封时间 " + fmtBeijing(b.expiresAt) + "（北京时间）")
      : "，永久封禁";
    const res = kickNow(p, "§c[BedrockAC] 你已被封禁：" + vagueBanReason(b) + until);
    const tag = (b.id || "") + "|" + res;
    if (kicked.get(low) !== tag) {
      kicked.set(low, tag);
      console.warn("[BedrockBans] kick " + p.name + " -> " + res + " ban=" + (b.id || "?"));
    }
  }
}

// 新玩家进入时立刻拉一次最新封禁列表，不等 15s 轮询窗口
try {
  if (world.afterEvents && world.afterEvents.playerSpawn && typeof world.afterEvents.playerSpawn.subscribe === "function") {
    world.afterEvents.playerSpawn.subscribe((ev) => {
      try { if (ev && ev.initialSpawn) refresh(); } catch (e) { }
    });
  } else {
    console.warn("[BedrockBans] playerSpawn event unavailable (skip)");
  }
} catch (e) { console.warn("[BedrockBans] playerSpawn hook fail=" + e); }

refresh();
lastFetch = Date.now();

system.runInterval(() => {
  const now = Date.now();
  if (now - lastFetch >= REFRESH_MS) {
    lastFetch = now;
    refresh();
  }
  checkPlayers();
}, 20);
