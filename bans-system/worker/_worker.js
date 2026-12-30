// BedrockBans Worker - LiteBans-style ban store + admin panel for Minecraft Bedrock (BDS).
// Bindings: KV `BANS`; secrets: `ADMIN_KEY` (panel), `BDS_KEY` (server script).
//
// ★ 存储刻意不调用 KV list：Cloudflare 免费额度 list 只有 1000 次/天，BDS 每 5s 轮询一轮
//   几十小时就能打爆（实测报 10048 → 所有接口 1101，面板列表整个空白）。
//   KV 布局（全部单 key 读/写/删）：
//     `bans`       = 全部封禁记录 JSON 数组（按 createdAt 倒序，上限 MAX_HISTORY 条）
//     `cmds`       = 待执行命令 JSON 数组（BDS 桥 5s 读一次）
//     `cmd:<id>`   = 单条命令记录（面板轮询 /api/command?id= 用）
//     `beacon:<名>`= 心跳单点（/api/beacons 按固定名单读 ac / bans）
//     `del:<id>`   = 删除墓碑（供 migrate_kv.mjs 不从旧 `ban:<id>` 复活已删记录）
const PANEL_HTML = __PANEL_HTML__;
const HELP_HTML = __HELP_HTML__;
const HELP_V2_HTML = __HELP_V2_HTML__;
const PANEL_APP_JS = __PANEL_APP_JS__;
const PANEL_APP_VER = __PANEL_APP_JS_VER__;
const PANEL_V2_HTML = __PANEL_V2_HTML__;
function panelHtml(html) { return PANEL_APP_VER ? html.replace('src="/panel-app.js"', 'src="/panel-app.js?v=' + PANEL_APP_VER + '"') : html; }
const MAX_HISTORY = 600;

// ── 梯度处罚规则目录：面板「梯度处罚」页的唯一数据源（全部中文名/说明 + 默认分值 + 默认处罚）──
// action: auto=沿用原规则(高危自动封禁60分/其余提示) none=不处罚 notice=仅提示 kick=踢出 ban=封禁N分钟 banperm=永久封禁 tiered=梯度升级
const RULE_CATALOG = [
  // 开源框架占位规则目录：真实检测规则 ID / 名称 / 权重由私有检测核心与部署者配置提供
  { id: "rule.001", group: "通用检测", label: "检测项 01", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.002", group: "通用检测", label: "检测项 02", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.003", group: "通用检测", label: "检测项 03", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.004", group: "通用检测", label: "检测项 04", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.005", group: "通用检测", label: "检测项 05", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.006", group: "通用检测", label: "检测项 06", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.007", group: "通用检测", label: "检测项 07", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.008", group: "通用检测", label: "检测项 08", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.009", group: "通用检测", label: "检测项 09", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.010", group: "通用检测", label: "检测项 10", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.011", group: "通用检测", label: "检测项 11", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.012", group: "通用检测", label: "检测项 12", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.013", group: "通用检测", label: "检测项 13", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.014", group: "通用检测", label: "检测项 14", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.015", group: "通用检测", label: "检测项 15", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.016", group: "通用检测", label: "检测项 16", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.017", group: "通用检测", label: "检测项 17", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.018", group: "通用检测", label: "检测项 18", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.019", group: "通用检测", label: "检测项 19", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.020", group: "通用检测", label: "检测项 20", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.021", group: "通用检测", label: "检测项 21", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.022", group: "通用检测", label: "检测项 22", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.023", group: "通用检测", label: "检测项 23", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.024", group: "通用检测", label: "检测项 24", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.025", group: "通用检测", label: "检测项 25", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.026", group: "通用检测", label: "检测项 26", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.027", group: "通用检测", label: "检测项 27", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.028", group: "通用检测", label: "检测项 28", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.029", group: "通用检测", label: "检测项 29", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.030", group: "通用检测", label: "检测项 30", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.031", group: "通用检测", label: "检测项 31", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.032", group: "通用检测", label: "检测项 32", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.033", group: "通用检测", label: "检测项 33", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.034", group: "通用检测", label: "检测项 34", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.035", group: "通用检测", label: "检测项 35", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.036", group: "通用检测", label: "检测项 36", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.037", group: "通用检测", label: "检测项 37", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.038", group: "通用检测", label: "检测项 38", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.039", group: "通用检测", label: "检测项 39", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.040", group: "通用检测", label: "检测项 40", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.041", group: "通用检测", label: "检测项 41", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.042", group: "通用检测", label: "检测项 42", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.043", group: "通用检测", label: "检测项 43", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.044", group: "通用检测", label: "检测项 44", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.045", group: "通用检测", label: "检测项 45", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.046", group: "通用检测", label: "检测项 46", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.047", group: "通用检测", label: "检测项 47", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.048", group: "通用检测", label: "检测项 48", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.049", group: "通用检测", label: "检测项 49", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.050", group: "通用检测", label: "检测项 50", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.051", group: "通用检测", label: "检测项 51", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.052", group: "通用检测", label: "检测项 52", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.053", group: "通用检测", label: "检测项 53", desc: "由私有检测核心提供", weight: 10 },
  { id: "rule.054", group: "通用检测", label: "检测项 54", desc: "由私有检测核心提供", weight: 10 }
];
const PUNISH_ACTIONS = ["auto", "none", "notice", "kick", "ban", "banperm", "tiered"];

function defaultPunishRules() {
  return RULE_CATALOG.map((r) => ({ id: r.id, group: r.group, label: r.label, desc: r.desc, weight: r.weight, action: "auto", banMinutes: 60 }));
}

function mergePunish(saved) {
  const rules = defaultPunishRules();
  const byId = new Map(rules.map((r) => [r.id, r]));
  const list = Array.isArray(saved) ? saved : (saved && Array.isArray(saved.rules) ? saved.rules : []);
  for (const s of list) {
    const base = s && byId.get(String(s.id || ""));
    if (!base) continue;
    if (s.weight != null && Number.isFinite(Number(s.weight))) base.weight = Math.max(0, Math.min(100, Math.round(Number(s.weight))));
    if (PUNISH_ACTIONS.includes(s.action)) base.action = s.action;
    if (s.banMinutes != null && Number.isFinite(Number(s.banMinutes))) base.banMinutes = Math.max(0, Math.min(525600, Math.round(Number(s.banMinutes))));
    if (s.autoDowngraded && typeof s.autoDowngraded === "object") base.autoDowngraded = s.autoDowngraded;
  }
  return rules;
}

async function loadPunish(env) {
  const raw = await env.BANS.get("punish", "json");
  const updatedAt = raw && raw.updatedAt ? raw.updatedAt : 0;
  return { rules: mergePunish(raw), updatedAt };
}


export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;

    if (path === "/" || path === "/index.html") {
      return new Response(panelHtml(PANEL_HTML), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
    }
    // 新版界面（/v2，Simpfun Console 风格）：旧版界面保留在 /，两套界面共用 /panel-app.js
    if (path === "/v2" || path === "/v2/" || path === "/v2/index.html") {
      return new Response(panelHtml(PANEL_V2_HTML), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
    }
    if (path === "/panel-app.js" && (method === "GET" || method === "HEAD")) {
      // URL 带内容版本号（?v=hash），内容不变时可长期强缓存：刷新不再重新校验 185KB 脚本
      return new Response(PANEL_APP_JS, { headers: { "content-type": "application/javascript; charset=utf-8", "cache-control": PANEL_APP_VER ? "public, max-age=31536000, immutable" : "no-cache" } });
    }
    // 在线帮助中心（帮助库 help/index.html 由部署脚本内联；页面内「返回面板」指向 /）
    if (path === "/help" || path === "/help/" || path === "/help/index.html") {
      return new Response(HELP_HTML, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=300" } });
    }
    // 新版帮助页（/help/v2，Simpfun Console 风格）：旧版 /help 保留，两版互有切换入口
    if (path === "/help/v2" || path === "/help/v2/" || path === "/help/v2/index.html") {
      return new Response(HELP_V2_HTML, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
    }
    // ── 巡查 / 举报 / 网页账号 / 外挂进程特征码（账号不与 Minecraft 账号绑定）──
    if (path === "/api/auth/register" && method === "POST") return await authRegister(env, request);
    if (path === "/api/auth/login" && method === "POST") return await authLogin(env, request);
    if (path === "/api/auth/me" && method === "GET") return await authMe(env, request);
    if (path === "/api/report" && method === "POST") return await patrolReport(env, request);
    if (path === "/api/patrol/list" && method === "GET") return await patrolList(env, request);
    if (path === "/api/patrol/watch" && method === "POST") return await patrolWatch(env, request);
    if (path === "/api/patrol/live" && method === "GET") return await patrolLive(env, request, url);
    if (path === "/api/patrol/verdict" && method === "POST") return await patrolVerdict(env, request);
    if (path === "/api/patrol/types" && method === "GET") return await patrolTypes(env, request);
    if (path === "/api/patrol/review/list" && method === "GET") return await patrolReviewList(env, request);
    if (path === "/api/patrol/review/video" && method === "POST") return await patrolReviewVideoUpload(env, request);
    if (path === "/api/patrol/review/video" && method === "GET") return await patrolReviewVideoGet(env, request, url);
    if (path === "/api/patrol/review/decide" && method === "POST") return await patrolReviewDecide(env, request);
    if (path === "/api/bds/live" && method === "POST") return await bdsLive(env, request);
    if (path === "/api/admin/cheatsigs" && method === "GET") return await adminCheatSigs(env, request);
    if (path === "/api/admin/client-reviews" && method === "GET") return await adminClientReviews(env, request);
    if (path === "/api/admin/client-reviews/decide" && method === "POST") return await adminClientReviewDecide(env, request);
    if (path === "/api/admin/cheatsigs/remove" && method === "POST") return await adminCheatSigRemove(env, request);
    if (path === "/api/status") {
      const list = await loadBans(env);
      const now = Date.now();
      return json({ ok: true, activeBans: list.filter((b) => stateOf(b, now) === "active").length, total: list.length });
    }
    // ── 帮助中心「客户端下载」：公开下载（KV 分块存储，/dl/<channel>/<id>）──
    if (path.indexOf("/dl/") === 0 && (method === "GET" || method === "HEAD")) {
      try { return await serveClientDownload(env, request, url); }
      catch (e) { return json({ ok: false, error: String((e && e.message) || e) }, 500); }
    }
    if (path === "/api/public/client/files" && method === "GET") {
      try { return await publicClientFiles(env, url); }
      catch (e) { return json({ ok: false, error: String((e && e.message) || e) }, 500); }
    }
    // ── 公开服务器状态监控（无需管理员登录；只给数量/版本/时间，不暴露玩家名）──
    if (path === "/api/public/status" && method === "GET") {
      try { return await publicStatus(env, false); } // 对外只保留 state/online，防版本指纹与运营踩点
      catch (e) { return json({ ok: false, error: String((e && e.message) || e) }, 500); }
    }
    if (path === "/api/status/detail" && method === "GET") {
      const okKey = safeEq(request.headers.get("x-admin-key") || "", env.ADMIN_KEY || "") || safeEq(request.headers.get("x-api-key") || "", env.BDS_KEY || "");
      if (!okKey) return json({ ok: false, error: "unauthorized" }, 401);
      try { return await publicStatus(env, true); }
      catch (e) { return json({ ok: false, error: String((e && e.message) || e) }, 500); }
    }
    // ── 专用客户端在线握手（clientSessions 单 key；心跳 5 分钟，TTL 8 分钟；零 KV list）──
    if (path === "/api/client/heartbeat" && method === "POST") {
      if (!clientGateEnabled(env)) return json({ error: "client gate not configured" }, 403);
      if (!clientAuth(request, env)) return json({ error: "unauthorized" }, 401);
      try { return await clientHeartbeat(env, request); }
      catch (e) { return json({ error: String((e && e.message) || e) }, 400); }
    }
    if (path === "/api/client/enroll" && method === "POST") {
      if (!clientGateEnabled(env)) return json({ error: "client gate not configured" }, 403);
      if (!clientAuth(request, env)) return json({ error: "unauthorized" }, 401);
      try { return await clientEnroll(env, request); }
      catch (e) { return json({ error: String((e && e.message) || e) }, 400); }
    }
    if (path === "/api/client/challenge" && method === "GET") {
      if (!clientGateEnabled(env)) return json({ error: "client gate not configured" }, 403);
      if (!clientAuth(request, env)) return json({ error: "unauthorized" }, 401);
      try { return await clientChallenge(env, url); }
      catch (e) { return json({ error: String((e && e.message) || e) }, 400); }
    }
    if (path === "/api/client/offline" && method === "POST") {
      if (!clientGateEnabled(env)) return json({ error: "client gate not configured" }, 403);
      if (!clientAuth(request, env)) return json({ error: "unauthorized" }, 401);
      try { return await clientOffline(env, request); }
      catch (e) { return json({ error: String((e && e.message) || e) }, 400); }
    }
    // ── 客户端热更新（按渠道 public / personal 存 KV：meta + base64 APK；需 X-Client-Key）──
    if (path === "/api/client/update" && method === "GET") {
      if (!clientGateEnabled(env)) return json({ error: "client gate not configured" }, 403);
      if (!clientAuth(request, env)) return json({ error: "unauthorized" }, 401);
      try { return await clientUpdateInfo(env, url); }
      catch (e) { return json({ error: String((e && e.message) || e) }, 400); }
    }
    if (path === "/api/client/update/apk" && method === "GET") {
      if (!clientGateEnabled(env)) return json({ error: "client gate not configured" }, 403);
      if (!clientAuth(request, env)) return json({ error: "unauthorized" }, 401);
      try { return await clientUpdateApk(env, url); }
      catch (e) { return json({ error: String((e && e.message) || e) }, 400); }
    }
    if (path === "/api/bds/evidence" && method === "POST") {
      if (!safeEq(request.headers.get("x-api-key") || "", env.BDS_KEY || "")) return json({ error: "unauthorized" }, 401);
      try { return await bdsAttachEvidence(env, request); }
      catch (e) { return json({ ok: false, error: String((e && e.message) || e) }, 400); }
    }
    if (path === "/api/bds/evidence-video" && method === "POST") {
      try { return await uploadEvidenceVideo(env, request, url); }
      catch (e) { return json({ ok: false, error: String((e && e.message) || e) }, 400); }
    }
    if (path === "/api/evidence/video" && method === "GET") {
      try { return await getEvidenceVideo(env, request, url); }
      catch (e) { return json({ error: String((e && e.message) || e) }, 400); }
    }
    if (path === "/api/bds/attest" && method === "POST") {
      if (!safeEq(request.headers.get("x-api-key") || "", env.BDS_KEY || "")) return json({ error: "unauthorized" }, 401);
      try { return await bdsAttest(env, request); }
      catch (e) { return json({ ok: false, error: String((e && e.message) || e) }, 400); }
    }
    if (path === "/api/clients" && method === "GET") {
      if (!safeEq(request.headers.get("x-api-key") || "", env.BDS_KEY || "")) return json({ error: "unauthorized" }, 401);
      const sessions = await loadClientSessions(env);
      const now = Date.now();
      return json({ ok: true, clients: activeClients(sessions, now), now });
    }
    if (path === "/api/public/announce" && method === "GET") {
      return await publicAnnounceInfo(env, request);
    }
    if (path === "/api/public/client/version" && method === "GET") {
      return await publicClientVersion(env, url);
    }
    if (path === "/api/public/client/jar" && method === "GET") {
      try { return await publicClientJar(env, request, url); }
      catch (e) { return json({ ok: false, error: String((e && e.message) || e) }, 400); }
    }
    if (path === "/api/public/list" && method === "GET") {
      return await publicList(env, url);
    }
    if (path === "/api/punish" && method === "GET") {
      if (!safeEq(request.headers.get("x-api-key") || "", env.BDS_KEY || "")) return json({ error: "unauthorized" }, 401);
      const p = await loadPunish(env);
      return json({ ok: true, rules: p.rules, updatedAt: p.updatedAt });
    }
    // ── 申诉工单（公开：仅对生效中的封禁开放；已解封/已过期不可提交）──
    if (path === "/api/appeal" && method === "POST") {
      try { return await createAppeal(env, request); }
      catch (e) { return json({ error: String((e && e.message) || e) }, 400); }
    }
    if (path === "/api/bans" && method === "GET") {
      if (!safeEq(request.headers.get("x-api-key") || "", env.BDS_KEY || "")) return json({ error: "unauthorized" }, 401);
      const list = await loadBans(env);
      const now = Date.now();
      const active = list.filter((b) => stateOf(b, now) === "active")
        .map((b) => ({ id: b.id, name: b.name, xuid: b.xuid || "", reason: b.reason, displayReason: playerBanReasonOf(b), expiresAt: b.expiresAt || null }));
      return json({ bans: active, now });
    }
    if (path === "/api/auto-ban" && method === "POST") {
      if (!safeEq(request.headers.get("x-api-key") || "", env.BDS_KEY || "")) return json({ error: "unauthorized" }, 401);
      try {
        const body = await request.json();
        return await createBan(env, body, "BedrockAC 自动");
      } catch (e) {
        return json({ error: String((e && e.message) || e) }, 400);
      }
    }
    if (path === "/api/beacon" && method === "POST") {
      if (!safeEq(request.headers.get("x-api-key") || "", env.BDS_KEY || "")) return json({ error: "unauthorized" }, 401);
      try {
        const b = await request.json();
        const name = String(b.name || "ac").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 32) || "ac";
        const rec = { name, ver: String(b.ver || "").slice(0, 64), note: String(b.note || "").slice(0, 200), time: Date.now() };
        // 可选遥测（公开状态页用）：在线人数 / TPS / 本次运行时长；非数值忽略并夹紧范围，防脏数据
        const num = (v, min, max) => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : null);
        const pv = num(b.players, 0, 10000); if (pv != null) rec.players = Math.round(pv);
        const tv = num(b.tps, 0, 100); if (tv != null) rec.tps = Math.round(tv * 10) / 10;
        const uv = num(b.uptimeSec, 0, 1e9); if (uv != null) rec.uptimeSec = Math.round(uv);
        await env.BANS.put("beacon:" + name, JSON.stringify(rec));
        if (rec.note === "boot") await qqNotify(env, `【服务端】${rec.name} 已启动：${rec.ver}`);
        return json({ ok: true });
      } catch (e) {
        return json({ error: String((e && e.message) || e) }, 400);
      }
    }
    if (path === "/api/beacons" && method === "GET") {
      const names = (url.searchParams.get("names") || "ac,bans").split(",").map((s) => s.trim()).filter(Boolean).slice(0, 8);
      const list = [];
      for (const name of names) {
        const v = await env.BANS.get("beacon:" + name.replace(/[^a-zA-Z0-9_-]/g, ""), "json");
        if (v) list.push(v);
      }
      return json({ beacons: list });
    }
    // ── QQ 官方机器人回调（纯 CF 运行，无本地进程；签名校验用 QQ_BOT_SECRET）──
    if (path === "/api/qq/official" && method === "POST") {
      try { return await qqOfficialWebhook(env, request, url); }
      catch (e) { return json({ error: String((e && e.message) || e) }, 400); }
    }
    if (path === "/api/qq/debug" && method === "GET") {
      if (!safeEq(request.headers.get("x-admin-key") || "", env.ADMIN_KEY || "")) return json({ error: "unauthorized" }, 401);
      return await qqDebug(env);
    }
    // ── QQ 机器人（OneBot v11 兼容模式）：事件上报 + 出站队列（需 secret QQ_TOKEN）──
    if (path === "/api/qq/event" && method === "POST") {
      if (!qqEnabled(env)) return json({ error: "qq not configured" }, 403);
      if (!qqAuth(request, env)) return json({ error: "unauthorized" }, 401);
      try { return await qqHandleEvent(env, request); }
      catch (e) { return json({ error: String((e && e.message) || e) }, 400); }
    }
    if (path === "/api/qq/outbox" && method === "GET") {
      if (!qqEnabled(env)) return json({ error: "qq not configured" }, 403);
      if (!qqAuth(request, env)) return json({ error: "unauthorized" }, 401);
      return json({ ok: true, items: await kvArr(env, "qqout") });
    }
    if (path === "/api/qq/outbox/ack" && method === "POST") {
      if (!qqEnabled(env)) return json({ error: "qq not configured" }, 403);
      if (!qqAuth(request, env)) return json({ error: "unauthorized" }, 401);
      try {
        const b = await request.json();
        const ids = new Set((Array.isArray(b.ids) ? b.ids : (b.id ? [b.id] : [])).map(String));
        const out = await kvArr(env, "qqout");
        const next = out.filter((x) => x && !ids.has(String(x.id)));
        if (next.length !== out.length) await kvPut(env, "qqout", next);
        return json({ ok: true, removed: out.length - next.length });
      } catch (e) { return json({ error: String((e && e.message) || e) }, 400); }
    }
    // ── 反作弊自检：命令队列（工具/面板 POST，BDS 脚本轮询执行并 ack）──
    if (path === "/api/command" && method === "POST") {
      if (!safeEq(request.headers.get("x-admin-key") || "", env.ADMIN_KEY || "")) return json({ error: "unauthorized" }, 401);
      try {
        const body = await request.json();
        const id = "c" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 6);
        const cmd = {
          id, type: String(body.type || "kick").slice(0, 12), player: String(body.player || "").trim().slice(0, 24),
          reason: String(body.reason || "").trim().slice(0, 120), minutes: Number(body.minutes || 0),
          createdAt: Date.now(), done: false, doneAt: 0,
        };
        if (!cmd.player) return json({ error: "player required" }, 400);
        await putCommand(env, cmd);
        return json({ ok: true, id, cmd });
      } catch (e) { return json({ error: String((e && e.message) || e) }, 400); }
    }
    if (path === "/api/command" && method === "GET") {
      if (!safeEq(request.headers.get("x-admin-key") || "", env.ADMIN_KEY || "")) return json({ error: "unauthorized" }, 401);
      const c = await env.BANS.get("cmd:" + (url.searchParams.get("id") || ""), "json");
      return c ? json({ ok: true, cmd: c }) : json({ error: "not found" }, 404);
    }
    if (path === "/api/commands" && method === "GET") {
      if (!safeEq(request.headers.get("x-api-key") || "", env.BDS_KEY || "")) return json({ error: "unauthorized" }, 401);
      const cmds = await loadCmds(env);
      const out = cmds.filter((c) => c && !c.done).sort((a, b) => a.createdAt - b.createdAt);
      let patrol = [];
      try {
        const w = await loadObjKey(env, WATCH_KEY);
        patrol = (Number(w.until || 0) > Date.now() && Array.isArray(w.targets)) ? w.targets : [];
      } catch (eW) { }
      return json({ commands: out, patrol });
    }
    if (path === "/api/command/ack" && method === "POST") {
      if (!safeEq(request.headers.get("x-api-key") || "", env.BDS_KEY || "")) return json({ error: "unauthorized" }, 401);
      try {
        const b = await request.json();
        const c = await env.BANS.get("cmd:" + b.id, "json");
        if (!c) return json({ error: "not found" }, 404);
        c.done = true; c.doneAt = Date.now(); c.by = String(b.by || "").slice(0, 32);
        await env.BANS.put("cmd:" + c.id, JSON.stringify(c));
        const cmds = await loadCmds(env);
        const next = cmds.filter((x) => x && x.id !== c.id);
        if (next.length !== cmds.length) await env.BANS.put("cmds", JSON.stringify(next));
        return json({ ok: true });
      } catch (e) { return json({ error: String((e && e.message) || e) }, 400); }
    }
    if (path.startsWith("/api/admin/")) {
      if (!safeEq(request.headers.get("x-admin-key") || "", env.ADMIN_KEY || "")) return json({ error: "unauthorized" }, 401);
      try {
        if (path === "/api/admin/list" && method === "GET") return await adminList(env, url);
        if (path === "/api/admin/ban" && method === "POST") return await adminBan(env, request);
        if (path === "/api/admin/unban" && method === "POST") return await adminUnban(env, request);
        if (path === "/api/admin/delete" && method === "POST") return await adminDelete(env, request);
        if (path === "/api/admin/device/reset" && method === "POST") return await adminDeviceReset(env, request);
        if (path === "/api/admin/users" && method === "GET") return await adminUsers(env);
        if (path === "/api/admin/hwid" && method === "GET") return await adminHwidList(env, url);
        if (path === "/api/admin/hwid/ban" && method === "POST") return await adminHwidBan(env, request);
        if (path === "/api/admin/hwid/unban" && method === "POST") return await adminHwidUnban(env, request);
        if (path === "/api/admin/hwid/duration" && method === "POST") return await adminHwidSetDuration(env, request);
        if (path === "/api/admin/device/unbind" && method === "POST") return await adminDeviceUnbind(env, request);
        if (path === "/api/admin/device/setcode" && method === "POST") return await adminDeviceSetCode(env, request);
        if (path === "/api/admin/client/version" && method === "POST") return await adminSetClientVersion(env, request);
        if (path === "/api/admin/announce" && method === "GET") return await adminAnnounceList(env);
        if (path === "/api/admin/announce" && method === "POST") return await adminPublishAnnounce(env, request);
        if (path === "/api/admin/announce/clear" && method === "POST") return await adminClearAnnounce(env);
        if (path === "/api/admin/client/update" && method === "POST") return await adminPublishClientUpdate(env, request);
        if (path === "/api/admin/client/jar" && method === "POST") return await adminPublishClientJar(env, request);
        if (path === "/api/admin/appeals" && method === "GET") return await adminAppeals(env, url);
        if (path === "/api/admin/evidence" && method === "GET") return await adminEvidence(env, url);
        if (path === "/api/admin/evidence/pending" && method === "GET") return await adminEvidencePending(env);
        if (path === "/api/admin/appeals" && method === "POST") return await adminAppealAction(env, request);
        if (path === "/api/admin/punish" && method === "GET") {
          const p = await loadPunish(env);
          return json({ ok: true, rules: p.rules, updatedAt: p.updatedAt, actions: PUNISH_ACTIONS });
        }
        if (path === "/api/admin/punish" && method === "POST") return await adminSavePunish(env, request);
        if (path === "/api/admin/review" && method === "GET") return await adminReview(env, url);
        if (path === "/api/admin/review" && method === "POST") return await adminReviewAction(env, request);
      } catch (e) {
        return json({ error: String(e && e.message || e) }, 400);
      }
      return json({ error: "not found" }, 404);
    }
    return json({ error: "not found" }, 404);
  },
};

// ------------------------------------------------------------ 桌面客户端版本（windows / jar 检查更新；仅元数据，二进制由服主分发）
const DESKTOP_PLATFORMS = ["windows", "jar"];
async function publicClientVersion(env, url) {
  const platform = String(url.searchParams.get("platform") || "windows").toLowerCase();
  if (!DESKTOP_PLATFORMS.includes(platform)) return json({ ok: false, error: "platform 仅支持 windows / jar" }, 400);
  const channel = normUpdateChannel(url.searchParams.get("channel"));
  let meta = null;
  try { meta = await env.BANS.get("clientVer:" + platform + ":" + channel, "json"); } catch (e) { meta = null; }
  return json({
    ok: true, platform, channel,
    version: (meta && meta.version) || "", notes: (meta && meta.notes) || "",
    updatedAt: (meta && meta.updatedAt) || 0,
  }, 200, { "access-control-allow-origin": "*" });
}
async function adminSetClientVersion(env, request) {
  const b = await request.json();
  const platform = String(b.platform || "").toLowerCase();
  if (!DESKTOP_PLATFORMS.includes(platform)) throw new Error("platform 仅支持 windows / jar");
  if (!["personal", "server", "public"].includes(String(b.channel || ""))) throw new Error("channel 仅支持 personal / server / public");
  const version = String(b.version || "").trim().slice(0, 30);
  if (!version) throw new Error("version 必填");
  const notes = String(b.notes || "").slice(0, 500);
  const meta = { platform, channel: String(b.channel), version, notes, updatedAt: Date.now() };
  await env.BANS.put("clientVer:" + platform + ":" + meta.channel, JSON.stringify(meta));
  return json({ ok: true, ...meta });
}

// 桌面 jar 客户端自动更新包（KV：clientJarB64:<channel> 原始 jar base64 + clientJarMeta:<channel>；并同步 clientVer:jar:<channel>）
async function adminPublishClientJar(env, request) {
  const b = await request.json();
  const channel = String(b.channel || "public");
  if (!["personal", "server", "public"].includes(channel)) throw new Error("channel 仅支持 personal / server / public");
  const version = String(b.version || "").trim().slice(0, 30);
  if (!version) throw new Error("version 必填");
  const jarBase64 = String(b.jarBase64 || "");
  if (!jarBase64) throw new Error("jarBase64 必填");
  if (jarBase64.length > 20 * 1024 * 1024) throw new Error("jar 过大（base64 上限 20MB）");
  const notes = String(b.notes || "").slice(0, 500);
  const now = Date.now();
  const meta = { channel, version, notes, size: Number(b.size) || 0, updatedAt: now };
  await env.BANS.put("clientJarB64:" + channel, jarBase64);
  await env.BANS.put("clientJarMeta:" + channel, JSON.stringify(meta));
  // 同步桌面端版本元数据，供客户端检查更新（/api/public/client/version?platform=jar&channel=）
  await env.BANS.put("clientVer:jar:" + channel, JSON.stringify({ platform: "jar", channel, version, notes, updatedAt: now }));
  return json({ ok: true, ...meta });
}
async function publicClientJar(env, request, url) {
  const channel = normUpdateChannel(url.searchParams.get("channel"));
  // 个人版 jar 内含预置配置：下载需客户端密钥；公开/服务器版可直接下载
  if (channel === "personal") {
    if (!clientGateEnabled(env)) return json({ error: "client gate not configured" }, 403);
    if (!clientAuth(request, env)) return json({ error: "unauthorized" }, 401);
  }
  const b64 = await env.BANS.get("clientJarB64:" + channel);
  if (!b64) return json({ ok: false, error: "jar_not_found" }, 404);
  const bytes = b64ToBytes(b64);
  return new Response(bytes, {
    status: 200,
    headers: {
      "content-type": "application/java-archive",
      "content-length": String(bytes.length),
      "content-disposition": 'attachment; filename="BedrockAC-Client-' + channel + '.jar"',
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}

// ------------------------------------------------------------ 公告（多端：面板/客户端/QQ；KV 单 key announce + announceHist）
const ANNOUNCE_LEVELS = ["info", "important", "urgent"];
const ANNOUNCE_TARGETS = ["panel", "client", "qq"];
async function loadAnnounce(env) {
  let a = null;
  try { a = await env.BANS.get("announce", "json"); } catch (e) { a = null; }
  if (!a || !a.id) return null;
  if (a.expiresAt && Date.now() > Number(a.expiresAt)) return null;
  return a;
}
function publicAnnounce(a) {
  if (!a || !a.id) return null;
  return {
    id: a.id, title: String(a.title || ""), content: String(a.content || ""),
    level: ANNOUNCE_LEVELS.includes(a.level) ? a.level : "info",
    createdAt: Number(a.createdAt) || 0, expiresAt: a.expiresAt ? Number(a.expiresAt) : null,
    publisher: String(a.publisher || "管理员"),
  };
}
const PUBLIC_RATE = new Map();
function publicRateLimited(key, limit, windowMs) {
  const now = Date.now();
  if (PUBLIC_RATE.size > 8000) PUBLIC_RATE.clear();
  let e = PUBLIC_RATE.get(key);
  if (!e || now - e.t > windowMs) { e = { t: now, n: 0 }; PUBLIC_RATE.set(key, e); }
  e.n++;
  return e.n > limit;
}
async function publicAnnounceInfo(env, request) {
  const ip = (request && request.headers && request.headers.get("cf-connecting-ip")) || "local";
  if (publicRateLimited("ann:" + ip, 120, 60000)) {
    return json({ ok: false, error: "rate_limited" }, 429, { "access-control-allow-origin": "*" });
  }
  const a = await loadAnnounce(env);
  return json({ ok: true, announce: publicAnnounce(a) }, 200, { "access-control-allow-origin": "*", "cache-control": "no-store" });
}
async function adminAnnounceList(env) {
  const a = await loadAnnounce(env);
  let hist = [];
  try { hist = (await env.BANS.get("announceHist", "json")) || []; } catch (e) { hist = []; }
  if (!Array.isArray(hist)) hist = [];
  return json({ ok: true, announce: publicAnnounce(a), history: hist.slice(0, 20) });
}
async function adminPublishAnnounce(env, request) {
  const b = await request.json();
  const title = String(b.title || "").trim().slice(0, 60);
  const content = String(b.content || "").trim().slice(0, 2000);
  if (!title) throw new Error("公告标题必填");
  if (!content) throw new Error("公告内容必填");
  const level = ANNOUNCE_LEVELS.includes(b.level) ? b.level : "info";
  const mins = Number(b.durationMinutes);
  const now = Date.now();
  const expiresAt = Number.isFinite(mins) && mins > 0 ? now + mins * 60000 : null;
  let targets = Array.isArray(b.targets) ? b.targets.filter((t) => ANNOUNCE_TARGETS.includes(t)) : ANNOUNCE_TARGETS.slice();
  if (!targets.length) targets = ANNOUNCE_TARGETS.slice();
  const publisher = String(b.publisher || "管理员").trim().slice(0, 32) || "管理员";
  const id = "an-" + now.toString(36) + "-" + Math.random().toString(36).slice(2, 6);
  const a = { id, title, content, level, createdAt: now, expiresAt, targets, publisher };
  await env.BANS.put("announce", JSON.stringify(a));
  let hist = [];
  try { hist = (await env.BANS.get("announceHist", "json")) || []; } catch (e) { hist = []; }
  if (!Array.isArray(hist)) hist = [];
  hist.unshift({ id, title, content, level, createdAt: now, expiresAt, targets, publisher, cleared: false });
  await env.BANS.put("announceHist", JSON.stringify(hist.slice(0, 20)));
  let qqSent = false;
  const qqOn = (typeof qqEnabled === "function" && qqEnabled(env)) || (typeof qqOfficialEnabled === "function" && qqOfficialEnabled(env));
  if (targets.includes("qq") && qqOn) {
    try { await qqNotify(env, "【公告】" + title + "\n" + content); qqSent = true; } catch (e) { qqSent = false; }
  }
  return json({ ok: true, announce: publicAnnounce(a), qqSent });
}
async function adminClearAnnounce(env) {
  await env.BANS.put("announce", "null");
  return json({ ok: true, cleared: true });
}

function json(obj, status = 200, extraHeaders) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: Object.assign({ "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }, extraHeaders || {}),
  });
}

function safeEq(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function stateOf(b, now) {
  if (b.active === false) return "unbanned";
  if (b.expiresAt && b.expiresAt <= now) return "expired";
  return "active";
}

/** 到期时间统一按北京时间（UTC+8）显示（toISOString() 是 UTC，直出少 8 小时） */
function fmtBeijing(ts) {
  const d = new Date(Number(ts) + 8 * 3600 * 1000);
  const p2 = (n) => String(n).padStart(2, "0");
  return d.getUTCFullYear() + "-" + p2(d.getUTCMonth() + 1) + "-" + p2(d.getUTCDate()) + " " +
    p2(d.getUTCHours()) + ":" + p2(d.getUTCMinutes());
}

// ------------------------------------------------------------ 存储（单 key，不 list）

async function loadBans(env) {
  const raw = await env.BANS.get("bans", "json");
  const list = Array.isArray(raw) ? raw : [];
  list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  return list;
}

async function saveBans(env, list) {
  list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  await env.BANS.put("bans", JSON.stringify(list.slice(0, MAX_HISTORY)));
}

async function loadCmds(env) {
  const raw = await env.BANS.get("cmds", "json");
  return Array.isArray(raw) ? raw : [];
}

async function putCommand(env, cmd) {
  await env.BANS.put("cmd:" + cmd.id, JSON.stringify(cmd));
  const cmds = await loadCmds(env);
  if (!cmds.some((c) => c && c.id === cmd.id)) {
    cmds.push(cmd);
    await env.BANS.put("cmds", JSON.stringify(cmds));
  }
}

// ------------------------------------------------------------ 视图

/** 对外公开的模糊违规分类（不暴露规则 ID / 具体判据 / 分数 / 阈值） */
function publicRuleCategory(rule) {
  // 开源框架版：具体规则到模糊分类的映射由私有检测核心/部署者配置，这里统一归为通用分类
  return "异常行为";
}
function publicReasonOf(b) {
  const raw = String((b && b.reason) || "");
  const by = String((b && b.by) || "");
  const isAuto = by === "BedrockAC 自动" || /^BedrockAC\b/i.test(raw);
  if (!isAuto) return raw; // 管理员手写原因原样；自动封禁原因做模糊化
  // 自动封禁 reason 形如：BedrockAC review(40): move.flight,move.speed - 详情…   或 BedrockAC block(85): ... / BedrockAC 自动
  const m = /^BedrockAC[^:]*:\s*([^\-|（(]*)/i.exec(raw);
  const cats = [];
  if (m) {
    for (const tok of m[1].split(/[,，\s]+/)) {
      const id = tok.trim();
      if (!/^[a-z][a-z0-9_]*\.[a-z0-9_]+$/i.test(id)) continue;
      const c = publicRuleCategory(id);
      if (!cats.includes(c)) cats.push(c);
    }
  }
  const vague = cats.length ? cats.join("、") : "反作弊检测";
  return "使用外挂/违规客户端（" + vague + "）";
}
/** 玩家端可见的封禁原因（模糊）：自动封禁只给模糊分类，不暴露规则 ID / 分数 / 阈值 / 判据；管理员手写原因原样 */
function playerBanReasonOf(b) {
  const raw = String((b && b.reason) || "");
  const by = String((b && b.by) || "");
  const isAuto = by === "BedrockAC 自动" || /^BedrockAC\b/i.test(raw);
  if (!isAuto) return raw || "未填写原因";
  const m = /^BedrockAC[^:]*:\s*([^\-|（(]*)/i.exec(raw);
  const cats = [];
  if (m) {
    for (const tok of m[1].split(/[,，\s]+/)) {
      const id = tok.trim();
      if (!/^[a-z][a-z0-9_]*\.[a-z0-9_]+$/i.test(id)) continue;
      const c = publicRuleCategory(id);
      if (!cats.includes(c)) cats.push(c);
    }
  }
  return "检测到违规行为" + (cats.length ? "（" + cats.slice(0, 2).join("、") + "）" : "");
}
async function publicList(env, url) {
  const q = (url.searchParams.get("q") || "").trim().toLowerCase();
  const now = Date.now();
  const all = await loadBans(env);
  const items = all
    .filter((b) => !q || (b.name || "").toLowerCase().includes(q))
    .map((b) => ({ id: b.id, name: b.name, reason: publicReasonOf(b), by: b.by, createdAt: b.createdAt, expiresAt: b.expiresAt || null, state: stateOf(b, now) }));
  return json({ items, counts: { active: all.filter((b) => stateOf(b, now) === "active").length, total: all.length } });
}

// ── 公开服务器状态监控（无鉴权）────────────────────────────────────────────
const STATUS_ONLINE_MS = 20 * 60 * 1000; // 心跳 15 分钟一次 + 5 分钟余量
const STATUS_STALE_MS = 45 * 60 * 1000;  // 45 分钟无心跳算离线（中间为「不稳定/延迟」）
const STATUS_PLATFORMS = ["Android", "AndroidHarmonyOS", "HarmonyOS", "iOS", "Windows", "macOS", "Linux", "Unknown"];
async function publicStatus(env, detailed = true) {
  const now = Date.now();
  if (!detailed) {
    const acRec0 = await env.BANS.get("beacon:ac", "json");
    const t0 = Number(acRec0 && acRec0.time) || 0;
    const age0 = t0 > 0 ? Math.max(0, now - t0) : null;
    const state0 = age0 == null ? "unknown" : (age0 <= STATUS_ONLINE_MS ? "online" : (age0 <= STATUS_STALE_MS ? "degraded" : "offline"));
    return json({ ok: true, now, server: { state: state0, online: state0 === "online" } });
  }
  const [acRec, sessions, list, appealsList, punish] = await Promise.all([
    env.BANS.get("beacon:ac", "json"),
    loadClientSessions(env),
    loadBans(env),
    loadAppeals(env),
    loadPunish(env),
  ]);
  const clients = activeClients(sessions, now);
  const platforms = {};
  for (const c of clients) {
    const p = STATUS_PLATFORMS.includes(c.platform) ? c.platform : "Unknown";
    platforms[p] = (platforms[p] || 0) + 1;
  }
  const t = Number(acRec && acRec.time) || 0;
  const ageMs = t > 0 ? Math.max(0, now - t) : null;
  const state = ageMs == null ? "unknown" : (ageMs <= STATUS_ONLINE_MS ? "online" : (ageMs <= STATUS_STALE_MS ? "degraded" : "offline"));
  let activeBans = 0, permanent = 0, temporary = 0;
  for (const b of list) {
    if (stateOf(b, now) === "active") { activeBans++; if (!b.expiresAt) permanent++; else temporary++; }
  }
  const appeals = Array.isArray(appealsList) ? appealsList : [];
  const openAppeals = appeals.filter((a) => a && (a.status || "open") === "open").length;
  return json({
    ok: true,
    now,
    server: {
      state,
      online: state === "online",
      lastSeen: t || null,
      ageMs,
      ver: acRec ? String(acRec.ver || "") : "",
      note: acRec ? String(acRec.note || "") : "",
      players: acRec && typeof acRec.players === "number" ? acRec.players : null,
      tps: acRec && typeof acRec.tps === "number" ? acRec.tps : null,
      uptimeSec: acRec && typeof acRec.uptimeSec === "number" ? acRec.uptimeSec : null,
      heartbeatSec: 900,
      offlineAfterSec: Math.round(STATUS_ONLINE_MS / 1000),
    },
    clients: { online: clients.length, platforms },
    bans: { active: activeBans, permanent, temporary, total: list.length },
    appeals: { open: openAppeals, total: appeals.length },
    rules: { count: Array.isArray(punish.rules) ? punish.rules.length : 0, updatedAt: punish.updatedAt || 0 },
  });
}

async function adminList(env, url) {
  const q = (url.searchParams.get("q") || "").trim().toLowerCase();
  const now = Date.now();
  const all = await loadBans(env);
  const items = all
    .filter((b) => !q || (b.name || "").toLowerCase().includes(q))
    .map((b) => ({ id: b.id, name: b.name, reason: b.reason, by: b.by, createdAt: b.createdAt, expiresAt: b.expiresAt || null, state: stateOf(b, now),
      machineCode: b.machineCode || "", hasEvidence: !!b.evidenceBrief, evidenceBrief: b.evidenceBrief || null, hasVideo: b.hasVideo === true, videoAt: b.videoAt || 0 }));
  return json({ items, counts: { active: all.filter((b) => stateOf(b, now) === "active").length, total: all.length } });
}

// ------------------------------------------------------------ 机器码封禁 + 客户端上报校验（单 key，不 list）
const HWID_RE = /^[0-9A-F]{16,64}$/;
function normHwid(v) {
  const s = String(v == null ? "" : v).trim().toUpperCase();
  return HWID_RE.test(s) ? s : "";
}
async function loadMachineBans(env) {
  const raw = await env.BANS.get("machineBans", "json");
  return Array.isArray(raw) ? raw : [];
}
function hwidBanActive(b, now) {
  if (!b || !b.code || b.active === false) return false;
  if (b.expiresAt && Number(b.expiresAt) <= now) return false;
  return true;
}
async function findActiveHwidBan(env, code, now) {
  const c = normHwid(code);
  if (!c) return null;
  const list = await loadMachineBans(env);
  return list.find((b) => b && b.code === c && hwidBanActive(b, now)) || null;
}
async function saveMachineBans(env, list) {
  await env.BANS.put("machineBans", JSON.stringify((Array.isArray(list) ? list : []).slice(-800)));
}
async function addMachineBan(env, rec) {
  const code = normHwid(rec && rec.code);
  if (!code) return null;
  const list = await loadMachineBans(env);
  const now = Date.now();
  const entry = {
    code, banId: String(rec.banId || ""), player: String(rec.player || "").slice(0, 24),
    reason: String(rec.reason || "设备封禁").slice(0, 200), by: String(rec.by || "").slice(0, 40),
    createdAt: now, expiresAt: rec.expiresAt || null, active: true,
  };
  // 同一设备已有生效封禁：保留可直接覆盖为更长/新的封禁（按新记录走）
  const idx = list.findIndex((b) => b && b.code === code && hwidBanActive(b, now));
  if (idx >= 0) list[idx] = entry; else list.push(entry);
  await saveMachineBans(env, list);
  return entry;
}
/** 解除设备封禁后，立刻清掉 clientSessions 里的 blocked 标记（否则 BDS 下次轮询仍按“此设备已被封禁”踢人，直到 8 分钟 TTL/下一次心跳） */
async function clearBlockedSessions(env, banId, codes) {
  try {
    const raw = await env.BANS.get("clientSessions", "json");
    const sessions = raw && typeof raw === "object" ? raw : {};
    const codeSet = new Set();
    for (const c of (codes || [])) { const u = normHwid(c); if (u) codeSet.add(u); }
    let changed = 0;
    for (const key of Object.keys(sessions)) {
      const s = sessions[key];
      if (!s || typeof s !== "object" || !s.blocked) continue;
      const byId = banId && s.blockBanId && s.blockBanId === banId;
      const byCode = s.machineCode && codeSet.has(normHwid(s.machineCode));
      if (!byId && !byCode) continue;
      delete s.blocked; delete s.blockCode; delete s.blockReason; delete s.blockBanId;
      changed++;
    }
    if (changed) await env.BANS.put("clientSessions", JSON.stringify(sessions));
    return changed;
  } catch (e) { return 0; }
}
async function revokeMachineBan(env, banId, machineCode) {
  const list = await loadMachineBans(env);
  const wantCode = normHwid(machineCode || "");
  const codes = new Set();
  if (wantCode) codes.add(wantCode);
  let n = 0;
  for (const b of list) {
    if (!b || b.active === false) continue;
    const hit = (banId && b.banId === banId) || (wantCode && normHwid(b.code) === wantCode);
    if (!hit) continue;
    b.active = false; b.revokedAt = Date.now(); n++;
    if (b.code) codes.add(normHwid(b.code));
  }
  if (n) await saveMachineBans(env, list);
  try { await clearBlockedSessions(env, banId, Array.from(codes)); } catch (e) { }
  return n;
}
/** 管理员按机器码直接封禁：登记会话 blocked（BDS 5 秒内按设备封禁踢出） */
async function blockSessionsForCode(env, code, reason, banId) {
  try {
    const want = normHwid(code);
    if (!want) return 0;
    const raw = await env.BANS.get("clientSessions", "json");
    const sessions = raw && typeof raw === "object" ? raw : {};
    let changed = 0;
    for (const key of Object.keys(sessions)) {
      const s = sessions[key];
      if (!s || typeof s !== "object") continue;
      if (normHwid(s.machineCode) !== want) continue;
      s.blocked = true;
      s.blockCode = "HWID_BANNED";
      s.blockReason = String(reason || "管理员手动封禁机器码").slice(0, 160);
      s.blockBanId = String(banId || "");
      changed++;
    }
    if (changed) await env.BANS.put("clientSessions", JSON.stringify(sessions));
    return changed;
  } catch (e) { return 0; }
}
function hwidAdminState(b, now) {
  if (!b) return "unknown";
  if (b.active === false) return "revoked";
  if (b.expiresAt && Number(b.expiresAt) <= now) return "expired";
  return "active";
}
async function adminHwidList(env, url) {
  const q = String((url && url.searchParams.get("q")) || "").trim().toLowerCase();
  const now = Date.now();
  const list = await loadMachineBans(env);
  const items = list
    .filter((b) => b && b.code)
    .filter((b) => !q || String(b.code).toLowerCase().includes(q) || String(b.player || "").toLowerCase().includes(q) || String(b.reason || "").toLowerCase().includes(q))
    .slice()
    .sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0))
    .slice(0, 200)
    .map((b) => ({
      code: b.code, banId: b.banId || "", player: b.player || "", reason: b.reason || "", by: b.by || "",
      createdAt: Number(b.createdAt) || 0, expiresAt: b.expiresAt || null,
      revokedAt: Number(b.revokedAt) || 0, active: b.active !== false, state: hwidAdminState(b, now),
    }));
  return json({ ok: true, items, now });
}
async function adminHwidBan(env, request) {
  const body = await request.json();
  const code = normHwid(body && body.code);
  if (!code) throw new Error("机器码格式非法（需 16~64 位十六进制）");
  const minsRaw = body && body.minutes != null && body.minutes !== "" ? Number(body.minutes) : 0;
  const minutes = Number.isFinite(minsRaw) && minsRaw > 0 ? Math.min(525600 * 10, Math.round(minsRaw)) : 0;
  const now = Date.now();
  const reason = String((body && body.reason) || "").trim().slice(0, 200) || "管理员手动封禁机器码";
  const by = String((body && body.by) || "面板管理").slice(0, 40);
  const player = String((body && body.player) || "").trim().slice(0, 24);
  const entry = await addMachineBan(env, { code, player, reason, by, banId: "hwadmin-" + now.toString(36), expiresAt: minutes > 0 ? now + minutes * 60000 : null });
  if (!entry) throw new Error("写入机器码封禁失败");
  const marked = await blockSessionsForCode(env, code, reason, entry.banId);
  return json({ ok: true, item: entry, sessionsBlocked: marked, note: "已封禁；BDS 5 秒内按设备封禁踢出" });
}
async function adminHwidUnban(env, request) {
  const body = await request.json();
  const code = normHwid(body && body.code);
  if (!code) throw new Error("机器码格式非法（需 16~64 位十六进制）");
  const list = await loadMachineBans(env);
  const now = Date.now();
  let n = 0;
  for (const b of list) {
    if (b && normHwid(b.code) === code && b.active !== false) { b.active = false; b.revokedAt = now; n++; }
  }
  if (n) await saveMachineBans(env, list);
  const cleared = await clearBlockedSessions(env, "", [code]);
  return json({ ok: true, code, revoked: n, sessionsCleared: cleared });
}

/** 修改生效中的机器码封禁时长（0 = 永久；分钟 > 0 从现在起算），保留原原因/操作者 */
async function adminHwidSetDuration(env, request) {
  const body = await request.json();
  const code = normHwid(body && body.code);
  if (!code) throw new Error("机器码格式非法（需 16~64 位十六进制）");
  const minsRaw = body && body.minutes != null && body.minutes !== "" ? Number(body.minutes) : 0;
  if (!Number.isFinite(minsRaw) || minsRaw < 0) throw new Error("时长非法");
  const minutes = minsRaw > 0 ? Math.min(525600 * 10, Math.round(minsRaw)) : 0;
  const now = Date.now();
  const list = await loadMachineBans(env);
  let n = 0, newExp = null;
  for (const b of list) {
    if (!b || normHwid(b.code) !== code || !hwidBanActive(b, now)) continue;
    b.expiresAt = minutes === 0 ? null : now + minutes * 60000;
    b.updatedAt = now;
    newExp = b.expiresAt;
    n++;
  }
  if (!n) throw new Error("该机器码当前没有生效中的封禁");
  await saveMachineBans(env, list);
  return json({ ok: true, code, minutes, expiresAt: newExp, updated: n });
}

/** 设备绑定统一结构：{ devices: [{code, kind: mobile|desktop, at}], changes: [ts...] }；兼容旧的 {code, at, changes} */
function normDeviceBind(rec) {
  if (!rec || typeof rec !== "object") return { devices: [], changes: [] };
  const changes = (Array.isArray(rec.changes) ? rec.changes : []).map(Number).filter((t) => Number.isFinite(t));
  if (Array.isArray(rec.devices)) {
    const devices = rec.devices.filter((d) => d && d.code).map((d) => ({
      code: normHwid(d.code), kind: d.kind === "mobile" ? "mobile" : "desktop", at: Number(d.at) || 0,
    })).filter((d) => d.code);
    return { devices, changes };
  }
  if (rec.code) {
    const code = normHwid(rec.code);
    return { devices: code ? [{ code, kind: "", at: Number(rec.at) || 0 }] : [], changes };
  }
  return { devices: [], changes };
}
function deviceKindOf(platform) {
  const p = String(platform || "").toLowerCase();
  if (p.includes("android") || p.includes("harmony") || p.includes("ios")) return "mobile";
  return "desktop";
}
function deviceKindLabel(kind) { return kind === "mobile" ? "手机" : "电脑"; }
/** 旧数据只有 code 没有 kind：按已注册密钥/在线会话里的 platform 推断是手机还是电脑，避免占错槽位 */
async function inferLegacyKinds(env, nameKey, b) {
  if (!b || !Array.isArray(b.devices) || !b.devices.some((d) => !d.kind)) return b;
  try {
    const secrets = await loadDeviceSecrets(env);
    for (const d of b.devices) {
      if (d.kind) continue;
      const rec = secrets[nameKey + "|" + d.code];
      if (rec && rec.platform) d.kind = deviceKindOf(rec.platform);
    }
  } catch (e) { }
  if (b.devices.some((d) => !d.kind)) {
    try {
      const sessions = await loadClientSessions(env);
      const sv = sessions[nameKey];
      if (sv && sv.machineCode) {
        for (const d of b.devices) if (!d.kind && normHwid(sv.machineCode) === d.code) d.kind = deviceKindOf(sv.platform);
      }
    } catch (e) { }
  }
  for (const d of b.devices) if (!d.kind) d.kind = "desktop";
  return b;
}

async function resolvePlayerMachineCode(env, name, now) {
  const key = String(name || "").toLowerCase();
  if (!key) return "";
  try {
    const sessions = await loadClientSessions(env);
    const cur = sessions[key];
    if (cur && cur.machineCode) {
      const until = Number(cur.expiresAt) || ((Number(cur.at) || 0) + CLIENT_TTL_MS);
      if (until > now) return normHwid(cur.machineCode);
    }
  } catch (e) { }
  try {
    const bind = await env.BANS.get("deviceBind", "json");
    if (bind && bind[key]) {
      const b = normDeviceBind(bind[key]);
      if (b.devices.length) return normHwid(b.devices[b.devices.length - 1].code);
    }
  } catch (e) { }
  return "";
}

// ── 服务端校验客户端上报（防篡改扫描结果/伪造设备码；校验失败 400 拒绝登记会话）──
const CLIENT_PLATFORM_SET = ["Android", "AndroidHarmonyOS", "HarmonyOS", "iOS", "Windows", "macOS", "Linux", "Unknown"];
const CLIENT_RULE_WEIGHTS = new Map(RULE_CATALOG.map((r) => [r.id, Number(r.weight) || 0]));
function clientLevelForScore(score) {
  return score >= 70 ? "block" : score >= 40 ? "review" : score >= 15 ? "notice" : "clean";
}
function validateClientHeartbeat(b) {
  if (!b || typeof b !== "object") return { error: "请求体非法" };
  const name = String(b.name || "").trim().slice(0, 24);
  if (!name) return { error: "玩家名必填" };
  const machineCode = normHwid(b.machineCode);
  if (!machineCode) return { error: "machineCode 缺失或格式非法（需 16~64 位十六进制设备码）" };
  const platformRaw = String(b.platform || "Unknown").trim();
  if (platformRaw && !CLIENT_PLATFORM_SET.includes(platformRaw)) return { error: "platform 非法（不在 8 类平台内）" };
  const platform = platformRaw || "Unknown";
  const version = String(b.version || "").trim().slice(0, 30);
  if (!/^dedicated\/\d+\.\d+\.\d+/.test(version)) return { error: "version 非法（需 dedicated/x.y.z）" };
  const scoreRaw = Number(b.score);
  if (!Number.isFinite(scoreRaw) || scoreRaw < 0 || scoreRaw > 100) return { error: "score 非法（需 0~100）" };
  const score = Math.round(scoreRaw);
  if (!Array.isArray(b.rules)) return { error: "rules 需为数组" };
  if (b.rules.length > 12) return { error: "rules 过多（最多 12 条）" };
  const rules = [];
  let minSum = 0;
  for (const r of b.rules) {
    const id = String(r || "").trim();
    if (!CLIENT_RULE_WEIGHTS.has(id)) return { error: "未知规则: " + id.slice(0, 40) };
    if (!rules.includes(id)) { rules.push(id); minSum += CLIENT_RULE_WEIGHTS.get(id) || 0; }
  }
  const level = String(b.level || "").trim();
  if (!["clean", "notice", "review", "block"].includes(level)) return { error: "level 非法" };
  if (level !== clientLevelForScore(score)) return { error: "level 与 score 不一致（score=" + score + " 应为 " + clientLevelForScore(score) + "）" };
  if (score === 0 && rules.length > 0) return { error: "score=0 但携带 rules" };
  if (score > 0 && rules.length > 0 && score < Math.min(100, minSum)) {
    return { error: "score 低于所报规则最小权重和（疑似篡改扫描结果：score=" + score + " min=" + Math.min(100, minSum) + "）" };
  }
  if (score > 0 && rules.length === 0) return { error: "score>0 但 rules 为空" };
  const dcRaw = String(b.deviceClass || "ANDROID").trim();
  if (!["ANDROID", "AOSP_COMPAT", "PURE_HARMONYOS"].includes(dcRaw)) return { error: "deviceClass 非法" };
  const spRaw = String(b.scanPolicy || (dcRaw === "PURE_HARMONYOS" ? "skip" : dcRaw === "AOSP_COMPAT" ? "no_memory" : "full")).trim();
  if (!["full", "no_memory", "skip"].includes(spRaw)) return { error: "scanPolicy 非法" };
  // 不允许客户端自报与平台矛盾的 deviceClass/scanPolicy（如 Windows 声称 PURE_HARMONYOS / Android 声称 skip）
  const expectClass = platform === "AndroidHarmonyOS" ? "AOSP_COMPAT"
    : platform === "HarmonyOS" ? "PURE_HARMONYOS" : "ANDROID";
  const expectPolicy = expectClass === "PURE_HARMONYOS" ? "skip" : expectClass === "AOSP_COMPAT" ? "no_memory" : "full";
  if (dcRaw !== expectClass || spRaw !== expectPolicy) {
    return { error: "packet.invalid: deviceClass/scanPolicy 与 platform 不一致" };
  }
  return { data: { name, machineCode, platform, version, score, level, rules, deviceClass: dcRaw, scanPolicy: spRaw } };
}

// ── 设备注册 + 挑战-应答（HMAC-SHA256）：首次注册发设备密钥；心跳必须携带服务端签发的 challenge + 设备签名，防伪造/重放 ──
function deviceKeyOf(name, machineCode) { return String(name || "").toLowerCase() + "|" + normHwid(machineCode); }
function randHexBytes(n) {
  const a = new Uint8Array(n);
  try { crypto.getRandomValues(a); } catch (e) { for (let i = 0; i < n; i++) a[i] = Math.floor(Math.random() * 256); }
  return Array.from(a).map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function hmacSha256Hex(secret, msg) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(String(secret)), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(String(msg)));
  return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
function challengeServerKey(env) {
  // challenge 专用密钥：必须独立配置（>=32 字符），绝不回退到 BDS_KEY/ADMIN_KEY/硬编码默认值
  const k = String(env.CHALLENGE_KEY || "");
  return k.length >= 32 ? k : "";
}
function validateClientIdentity(b) {
  if (!b || typeof b !== "object") return { error: "请求体非法" };
  const name = String(b.name || "").trim().slice(0, 24);
  if (!name) return { error: "玩家名必填" };
  const machineCode = normHwid(b.machineCode);
  if (!machineCode) return { error: "machineCode 缺失或格式非法（需 16~64 位十六进制设备码）" };
  const platform = String(b.platform || "Unknown").trim() || "Unknown";
  if (!CLIENT_PLATFORM_SET.includes(platform)) return { error: "platform 非法（不在 8 类平台内）" };
  const version = String(b.version || "").trim().slice(0, 30);
  if (!/^dedicated\/\d+\.\d+\.\d+/.test(version)) return { error: "version 非法（需 dedicated/x.y.z）" };
  return { data: { name, machineCode, platform, version } };
}
async function loadDeviceSecrets(env) {
  const raw = await env.BANS.get("deviceSecrets", "json");
  return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
}
async function saveDeviceSecrets(env, obj) {
  const keys = Object.keys(obj);
  if (keys.length > 1000) {
    keys.sort((a, b) => (Number(obj[a].at) || 0) - (Number(obj[b].at) || 0));
    for (const k of keys.slice(0, keys.length - 1000)) delete obj[k];
  }
  await env.BANS.put("deviceSecrets", JSON.stringify(obj));
}
/** 挑战令牌（无状态，不写 KV）：exp.nonce.mac，mac=HMAC(serverKey, exp|nonce|nameLower|machineCode)，60 秒有效 */
async function clientChallenge(env, url) {
  const ck = challengeServerKey(env);
  if (!ck) return json({ ok: false, error: "challenge_unavailable" }, 503);
  const id = validateClientIdentity({ name: url.searchParams.get("name"), machineCode: url.searchParams.get("machineCode"), platform: "Unknown", version: "dedicated/0.0.0" });
  if (id.error && !String(url.searchParams.get("name") || "").trim()) throw new Error(id.error);
  const name = String(url.searchParams.get("name") || "").trim().slice(0, 24);
  const machineCode = normHwid(url.searchParams.get("machineCode"));
  if (!name || !machineCode) throw new Error("name / machineCode 缺失或非法");
  const secrets = await loadDeviceSecrets(env);
  // 错误码同构：未注册与其他失败统一 403 {"ok":false,"error":"forbidden"}，避免枚举设备注册状态
  if (!secrets[deviceKeyOf(name, machineCode)]) return json({ ok: false, error: "forbidden" }, 403);
  const exp = Date.now() + 60000;
  const nonce = randHexBytes(16);
  const payload = exp + "|" + nonce + "|" + name.toLowerCase() + "|" + machineCode;
  const mac = await hmacSha256Hex(ck, payload);
  return json({ ok: true, challenge: exp + "." + nonce + "." + mac, alg: "HMAC-SHA256", ttlSec: 60, exp });
}
async function verifyClientChallengeAndSig(env, b, d) {
  const ck = challengeServerKey(env);
  if (!ck) return { error: "challenge_unavailable", code: "CHALLENGE_UNAVAILABLE", status: 503 };
  const challenge = String(b.challenge || "").trim();
  if (!challenge) return { error: "缺少 challenge（请先 GET /api/client/challenge）", code: "CHALLENGE_REQUIRED", status: 401 };
  const parts = challenge.split(".");
  if (parts.length !== 3) return { error: "challenge 格式非法", code: "BAD_CHALLENGE", status: 401 };
  const exp = Number(parts[0]), nonce = parts[1], mac = parts[2];
  const now = Date.now();
  if (!Number.isFinite(exp) || exp < now || exp > now + 120000) return { error: "challenge 已过期或不合法（60 秒内有效）", code: "BAD_CHALLENGE", status: 401 };
  if (!/^[0-9a-f]{16,64}$/i.test(nonce) || !/^[0-9a-f]{64}$/i.test(mac)) return { error: "challenge 格式非法", code: "BAD_CHALLENGE", status: 401 };
  const expectMac = await hmacSha256Hex(ck, exp + "|" + nonce + "|" + d.name.toLowerCase() + "|" + d.machineCode);
  if (!safeEq(mac.toLowerCase(), expectMac)) return { error: "challenge 与玩家/设备不匹配", code: "BAD_CHALLENGE", status: 401 };
  const ts = Number(b.ts);
  if (!Number.isFinite(ts) || Math.abs(now - ts * 1000) > 120000) return { error: "ts 超出允许时间窗（±120 秒）", code: "BAD_TS", status: 401 };
  const sig = String(b.sig || "").trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(sig)) return { error: "缺少或非法的设备签名 sig", code: "BAD_SIGNATURE", status: 401 };
  const secrets = await loadDeviceSecrets(env);
  const rec = secrets[deviceKeyOf(d.name, d.machineCode)];
  if (!rec || !rec.secret) return { error: "forbidden", code: "FORBIDDEN", status: 403 };
  const msg = [nonce, d.name, d.machineCode, d.score, d.level, d.rules.join(","), d.platform, d.deviceClass, d.scanPolicy, Math.floor(ts)].join("|");
  const expected = await hmacSha256Hex(rec.secret, msg);
  if (!safeEq(sig, expected)) return { error: "设备签名校验失败（心跳内容被篡改或设备密钥不符）", code: "BAD_SIGNATURE", status: 401 };
  return { ok: true };
}
async function clientEnroll(env, request) {
  const b = await request.json();
  const id = validateClientIdentity(b);
  if (id.error) return json({ ok: false, error: id.error }, 400);
  const d = id.data;
  const now = Date.now();
  const secrets = await loadDeviceSecrets(env);
  const key = deviceKeyOf(d.name, d.machineCode);
  if (secrets[key] && secrets[key].secret) {
    return json({ ok: false, code: "DEVICE_ALREADY_ENROLLED", error: "该玩家与该设备已注册；重装/换机请联系服主重置设备密钥（/api/admin/device/reset）" }, 409);
  }
  // 每玩家可绑 2 台（手机 mobile + 电脑 desktop 各 1 台）；同类型设备 30 天内禁止更换
  let bind = {};
  try { bind = (await env.BANS.get("deviceBind", "json")) || {}; } catch (e) { bind = {}; }
  if (typeof bind !== "object" || Array.isArray(bind)) bind = {};
  const prevB = await inferLegacyKinds(env, d.name.toLowerCase(), normDeviceBind(bind[d.name.toLowerCase()]));
  const kind = deviceKindOf(d.platform);
  if (!prevB.devices.some((x) => x.code === d.machineCode)) {
    const slot = prevB.devices.find((x) => x.kind === kind || !x.kind);
    if (slot && slot.at && now - Number(slot.at) < 30 * 24 * 3600 * 1000) {
      return json({ ok: false, code: "HWID_MISMATCH", error: "该类型设备已绑定其它机器码（30 天内禁止更换；每玩家可绑手机+电脑各一台）" }, 409);
    }
    if (prevB.devices.length >= 2 && !slot) {
      return json({ ok: false, code: "HWID_LIMIT", error: "该玩家已绑定 2 台设备（手机 + 电脑上限）" }, 409);
    }
  }
  const secret = randHexBytes(32);
  secrets[key] = { name: d.name, machineCode: d.machineCode, platform: d.platform, version: d.version, secret, at: now };
  await saveDeviceSecrets(env, secrets);
  return json({ ok: true, name: d.name, machineCode: d.machineCode, deviceSecret: secret, alg: "HMAC-SHA256" });
}

// ------------------------------------------------------------ 专用客户端在线会话（单 key clientSessions，不 list）
const CLIENT_TTL_MS = 8 * 60 * 1000;
const CLIENT_HEARTBEAT_SEC = 300;
function clientGateEnabled(env) { return !!(env && env.CLIENT_KEY); }
function clientAuth(request, env) {
  if (!clientGateEnabled(env)) return false;
  return safeEq(String(request.headers.get("x-client-key") || ""), String(env.CLIENT_KEY));
}
async function loadClientSessions(env) {
  const raw = await env.BANS.get("clientSessions", "json");
  return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
}
function activeClients(sessions, now) {
  const out = [];
  for (const k of Object.keys(sessions || {})) {
    const v = sessions[k];
    if (!v || !v.name) continue;
    const until = Number(v.expiresAt) || ((Number(v.at) || 0) + CLIENT_TTL_MS);
    if (until > now) out.push({
      name: v.name, at: Number(v.at) || 0, expiresAt: until,
      platform: v.platform || "Unknown", version: v.version || "",
      score: Number(v.score) || 0, level: v.level || "clean",
      machineCode: v.machineCode || "", blocked: v.blocked === true,
      blockCode: v.blockCode || "", blockReason: v.blockReason || "", blockBanId: v.blockBanId || "",
      deviceClass: v.deviceClass || "ANDROID", scanPolicy: v.scanPolicy || "full",
    });
  }
  return out;
}
/** BDS 回传人工封禁的服务端证据：写入 ev:<banId> 并回填封禁记录摘要（清除 evidencePending） */
async function bdsAttachEvidence(env, request) {
  const b = await request.json();
  const banId = String((b && b.banId) || "").trim();
  if (!banId) throw new Error("需要 banId");
  let ev = null;
  try { ev = normEvidence(b.evidence); } catch (e) { ev = null; }
  if (!ev) throw new Error("evidence 非法");
  if (!ev.rule) ev.rule = "manual.ban";
  if (!ev.action) ev.action = "manual-ban";
  const all = await loadBans(env);
  const ban = all.find((x) => x && x.id === banId);
  if (!ban) return json({ ok: false, error: "找不到对应封禁记录" }, 404);
  // 已有更完整的封禁时证据（如 BDS 自动封禁随封禁包上传的轨迹/方块）→ 不被后到的通用抓取覆盖
  if (ban.evidenceBrief) return json({ ok: true, banId, skipped: true, brief: ban.evidenceBrief });
  await env.BANS.put("ev:" + banId, JSON.stringify(ev));
  ban.evidenceBrief = evidenceBriefOf(ev);
  ban.ruleId = ev.rule || ban.ruleId || "";
  delete ban.evidencePending;
  await saveBans(env, all);
  return json({ ok: true, banId, brief: ban.evidenceBrief });
}

const BDS_ATTEST_TTL_MS = 15 * 60 * 1000;
/** BDS 侧服务端检测结果签收（X-API-Key=BDS_KEY 认证）：按玩家记录近期最高分与命中规则，用于给客户端心跳二次背书 */
async function bdsAttest(env, request) {
  const b = await request.json();
  const list = Array.isArray(b && b.players) ? b.players : [];
  if (!list.length) return json({ ok: true, count: 0 });
  let store = {};
  try { store = (await env.BANS.get("bdsAttest", "json")) || {}; } catch (e) { store = {}; }
  if (typeof store !== "object" || Array.isArray(store)) store = {};
  const now = Date.now();
  for (const k of Object.keys(store)) {
    if (now - Number((store[k] || {}).at || 0) > BDS_ATTEST_TTL_MS) delete store[k];
  }
  let n = 0;
  for (const item of list.slice(0, 200)) {
    if (!item || typeof item !== "object") continue;
    const name = String(item.name || "").trim().slice(0, 24);
    if (!name) continue;
    const score = Math.max(0, Math.min(100, Math.round(Number(item.score) || 0)));
    const rules = (Array.isArray(item.rules) ? item.rules : []).map((r) => String(r || "").trim())
      .filter((r) => CLIENT_RULE_WEIGHTS.has(r)).slice(0, 12);
    if (score <= 0 && !rules.length) continue;
    const key = name.toLowerCase();
    const prev = store[key] || {};
    const at = Math.min(now, Math.max(0, Number(item.at) || now));
    const keepRules = [...new Set([...(prev.rules || []), ...rules])].slice(0, 12);
    store[key] = { name, score: Math.max(Number(prev.score) || 0, score), rules: keepRules, at: Math.max(Number(prev.at) || 0, at), recv: now };
    n++;
  }
  const keys = Object.keys(store);
  if (keys.length > 200) {
    keys.sort((a, b2) => Number(store[a].at || 0) - Number(store[b2].at || 0));
    for (const k of keys.slice(0, keys.length - 200)) delete store[k];
  }
  await env.BANS.put("bdsAttest", JSON.stringify(store));
  return json({ ok: true, count: n });
}

// ══ 巡查 / 举报 / 网页账号 / 外挂进程特征码（账号密码登录，不与 Minecraft 账号绑定）══════════
const PATROL_KEY = "patrol", WATCH_KEY = "patrolWatch", LIVE_KEY = "bdsLive", CHEATSIG_KEY = "cheatSigs";
const ACCOUNTS_KEY = "webAccounts", WSESS_KEY = "webSessions";

async function webSha256Hex(str) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(str));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
function randWebToken() {
  const b = new Uint8Array(24); crypto.getRandomValues(b);
  return Array.from(b).map((x) => x.toString(16).padStart(2, "0")).join("");
}
async function loadObjKey(env, key) {
  try { const v = await env.BANS.get(key, "json"); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; }
  catch (e) { return {}; }
}
async function saveObjKey(env, key, o) { await env.BANS.put(key, JSON.stringify(o)); }
function reqUserToken(request) { return String(request.headers.get("x-user-token") || "").replace(/^Bearer\s+/i, "").trim(); }
function isAdminKeyReq(request, env) { return safeEq(request.headers.get("x-admin-key") || "", env.ADMIN_KEY || ""); }
async function webUserOf(env, request) {
  const t = reqUserToken(request); if (!t) return null;
  const sess = await loadObjKey(env, WSESS_KEY); const s = sess[t];
  if (!s || !s.user || Number(s.exp || 0) < Date.now()) return null;
  const accs = await loadObjKey(env, ACCOUNTS_KEY); const acc = accs[String(s.user).toLowerCase()];
  if (!acc) return null;
  return {
    user: acc.user, role: acc.role === "admin" ? "admin" : "player",
    weight: accountWeight(acc), streak: Number(acc.streak) || 0,
    correct: Number(acc.correct) || 0, wrong: Number(acc.wrong) || 0,
    promotions: Number(acc.promotions) || 0, demotions: Number(acc.demotions) || 0,
  };
}
const VOTE_PROMOTE_STREAK = 3, VOTE_DEMOTE_STREAK = 3, VOTE_WEIGHT_MIN = 0, VOTE_WEIGHT_MAX = 5;
function accountWeight(acc) {
  const w = Number(acc && acc.weight);
  return Number.isFinite(w) ? Math.max(VOTE_WEIGHT_MIN, Math.min(VOTE_WEIGHT_MAX, w)) : 1;
}
/** 巡查复核定案后更新普通玩家战绩：连续正确 3 次权重 +1（上限 5）；连续错误 3 次权重 -1（下限 0）。 */
async function accountApplyOutcome(env, user, correct) {
  try {
    const accs = await loadObjKey(env, ACCOUNTS_KEY);
    const k = String(user || "").toLowerCase(); const acc = accs[k];
    if (!acc) return;
    let st = Number(acc.streak) || 0;
    acc.weight = accountWeight(acc);
    if (correct) { acc.correct = (Number(acc.correct) || 0) + 1; st = st >= 0 ? st + 1 : 1; }
    else { acc.wrong = (Number(acc.wrong) || 0) + 1; st = st <= 0 ? st - 1 : -1; }
    if (st >= VOTE_PROMOTE_STREAK) { acc.weight = Math.min(VOTE_WEIGHT_MAX, acc.weight + 1); st = 0; acc.promotions = (Number(acc.promotions) || 0) + 1; }
    else if (st <= -VOTE_DEMOTE_STREAK) { acc.weight = Math.max(VOTE_WEIGHT_MIN, acc.weight - 1); st = 0; acc.demotions = (Number(acc.demotions) || 0) + 1; }
    acc.streak = st;
    accs[k] = acc; await saveObjKey(env, ACCOUNTS_KEY, accs);
  } catch (e) { }
}
function mapDetailToCat(name) {
  for (const c of PATROL_PUB_TYPES) { if ((PATROL_ADMIN_TYPES[c] || []).includes(name)) return c; }
  return "";
}
async function newWebSession(env, user) {
  const sess = await loadObjKey(env, WSESS_KEY); const now = Date.now();
  for (const k of Object.keys(sess)) { if (Number(sess[k].exp || 0) < now) delete sess[k]; }
  const ks = Object.keys(sess);
  if (ks.length > 200) { ks.sort((a, b) => Number(sess[a].at || 0) - Number(sess[b].at || 0)); for (const k of ks.slice(0, ks.length - 200)) delete sess[k]; }
  const token = randWebToken(); sess[token] = { user, at: now, exp: now + 7 * 86400000 };
  await saveObjKey(env, WSESS_KEY, sess); return token;
}
async function authRegister(env, request) {
  let b = {}; try { b = await request.json(); } catch (e) { return json({ ok: false, error: "请求体非法" }, 400); }
  const user = String(b.user || "").trim(), pass = String(b.pass || "");
  if (!/^[A-Za-z0-9_\u4e00-\u9fa5]{2,16}$/.test(user)) return json({ ok: false, error: "用户名需 2~16 位字母 / 数字 / 下划线 / 中文" }, 400);
  if (pass.length < 6 || pass.length > 64) return json({ ok: false, error: "密码需 6~64 位" }, 400);
  const accs = await loadObjKey(env, ACCOUNTS_KEY); const k = user.toLowerCase();
  if (accs[k]) return json({ ok: false, error: "用户名已存在" }, 409);
  if (Object.keys(accs).length >= 500) return json({ ok: false, error: "账号数量已达上限" }, 400);
  const salt = randWebToken();
  accs[k] = { user, salt, ph: await webSha256Hex(salt + ":" + pass + ":BedrockAC"), role: "player", at: Date.now() };
  await saveObjKey(env, ACCOUNTS_KEY, accs);
  const token = await newWebSession(env, user);
  return json({ ok: true, user, role: "player", token, weight: 1 });
}
async function authLogin(env, request) {
  let b = {}; try { b = await request.json(); } catch (e) { return json({ ok: false, error: "请求体非法" }, 400); }
  const user = String(b.user || "").trim(), pass = String(b.pass || ""); const k = user.toLowerCase();
  const accs = await loadObjKey(env, ACCOUNTS_KEY); const acc = accs[k];
  if (!acc || (await webSha256Hex(acc.salt + ":" + pass + ":BedrockAC")) !== acc.ph) return json({ ok: false, error: "账号或密码错误" }, 401);
  const token = await newWebSession(env, acc.user);
  return json({ ok: true, user: acc.user, role: acc.role === "admin" ? "admin" : "player", token, weight: accountWeight(acc) });
}
async function authMe(env, request) {
  const u = await webUserOf(env, request);
  return u ? json({ ok: true, logged: true, user: u.user, role: u.role, weight: u.weight, streak: u.streak, correct: u.correct, wrong: u.wrong, promotions: u.promotions, demotions: u.demotions }) : json({ ok: true, logged: false });
}
async function patrolUpsert(env, name, kind, by, reason) {
  const nm = String(name || "").trim().slice(0, 24); if (!nm) return null;
  const k = nm.toLowerCase(); const pat = await loadObjKey(env, PATROL_KEY); const now = Date.now();
  let e = pat[k];
  if (!e) e = { name: nm, reports: [], systemRules: [], weights: { system: 0, admin: 0, player: 0 }, verdicts: { cheat: 0, clean: 0 }, addedAt: now, updatedAt: now };
  if (kind === "system") {
    const rs = String(reason || "").slice(0, 140);
    if (rs && !e.systemRules.includes(rs)) e.systemRules.push(rs);
    e.systemRules = e.systemRules.slice(-8);
    e.weights.system = 10;
  } else if (kind === "admin" || kind === "player") {
    const txt = String(reason || "").slice(0, 120);
    if (txt) {
      if (e.reports.length >= 30) e.reports.shift();
      e.reports.push({ by: String(by || "").slice(0, 24), role: kind, reason: txt, at: now });
    }
    if (txt !== "发起第一视角巡查") {
      const wk = kind === "admin" ? "admin" : "player";
      e.weights[wk] = Math.min(999, (Number(e.weights[wk]) || 0) + (kind === "admin" ? 5 : 1));
    }
  }
  e.updatedAt = now;
  e.totalWeight = (Number(e.weights.system) || 0) + (Number(e.weights.admin) || 0) + (Number(e.weights.player) || 0);
  pat[k] = e;
  const keys = Object.keys(pat);
  if (keys.length > 300) { keys.sort((a, b) => Number(pat[a].updatedAt || 0) - Number(pat[b].updatedAt || 0)); for (const kk of keys.slice(0, keys.length - 300)) delete pat[kk]; }
  await saveObjKey(env, PATROL_KEY, pat);
  return e;
}
async function patrolReport(env, request) {
  const admin = isAdminKeyReq(request, env);
  const u = admin ? { user: "管理员", role: "admin" } : await webUserOf(env, request);
  if (!u) return json({ ok: false, error: "请先登录巡查账号" }, 401);
  let b = {}; try { b = await request.json(); } catch (e) { return json({ ok: false, error: "请求体非法" }, 400); }
  const name = String(b.player || "").trim(), reason = String(b.reason || "").trim().slice(0, 120);
  if (!/^[A-Za-z0-9_ ]{1,24}$/.test(name)) return json({ ok: false, error: "玩家名非法" }, 400);
  if (reason.length < 2) return json({ ok: false, error: "请填写举报原因（至少 2 个字）" }, 400);
  const kind = u.role === "admin" ? "admin" : "player";
  const e = await patrolUpsert(env, name, kind, u.user, reason);
  return json({ ok: true, entry: e, weight: kind === "admin" ? 5 : 1 });
}
async function patrolList(env, request) {
  const admin = isAdminKeyReq(request, env);
  const u = admin ? { user: "管理员", role: "admin" } : await webUserOf(env, request);
  if (!u) return json({ ok: false, error: "请先登录巡查账号" }, 401);
  const pat = await loadObjKey(env, PATROL_KEY);
  let items = Object.values(pat).sort((a, b) => (Number(b.totalWeight) || 0) - (Number(a.totalWeight) || 0)).slice(0, 100);
  const isAdmin = u.role === "admin";
  if (!isAdmin) {
    // 普通玩家看不到细节违规类型（细节权重 + 管理员记录的细节标签全部剥离）
    items = items.map((e) => {
      const c = Object.assign({}, e);
      delete c.detailWeights;
      if (c.catVoters) { const cnt = {}; Object.keys(c.catVoters).forEach((kk) => { cnt[kk] = Array.isArray(c.catVoters[kk]) ? c.catVoters[kk].length : 0; }); c.playerVoteCounts = cnt; delete c.catVoters; }
      if (c.catVotes) { const cnt = {}; Object.keys(c.catVotes).forEach((kk) => { const vv = c.catVotes[kk] || {}; let sum = 0; Object.keys(vv).forEach((uk) => { sum += Number(vv[uk]) || 0; }); cnt[kk] = sum; }); c.playerVoteCounts = cnt; delete c.catVotes; }
      if (Array.isArray(c.recentVerdicts)) c.recentVerdicts = c.recentVerdicts.map((r) => { const x = Object.assign({}, r); delete x.detail; delete x.details; return x; });
      return c;
    });
  }
  const w = await loadObjKey(env, WATCH_KEY);
  const watch = (Number(w.until || 0) > Date.now() && Array.isArray(w.targets)) ? w.targets : [];
  return json({ ok: true, items, me: u, watch, canSeeDetail: isAdmin });
}
async function patrolWatch(env, request) {
  const admin = isAdminKeyReq(request, env);
  const u = admin ? { user: "管理员", role: "admin" } : await webUserOf(env, request);
  if (!u) return json({ ok: false, error: "请先登录巡查账号" }, 401);
  let b = {}; try { b = await request.json(); } catch (e) { return json({ ok: false, error: "请求体非法" }, 400); }
  const target = String(b.player || "").trim();
  if (!target) { await saveObjKey(env, WATCH_KEY, { targets: [], by: u.user, at: Date.now(), until: 0 }); return json({ ok: true, targets: [] }); }
  if (!/^[A-Za-z0-9_ ]{1,24}$/.test(target)) return json({ ok: false, error: "玩家名非法" }, 400);
  const w = { targets: [target], by: u.user, role: u.role, at: Date.now(), until: Date.now() + 5 * 60000 };
  await saveObjKey(env, WATCH_KEY, w);
  return json({ ok: true, targets: w.targets, until: w.until });
}
async function patrolLive(env, request, url) {
  const admin = isAdminKeyReq(request, env);
  const u = admin ? { user: "管理员", role: "admin" } : await webUserOf(env, request);
  if (!u) return json({ ok: false, error: "请先登录巡查账号" }, 401);
  const want = String(url.searchParams.get("player") || "").trim().toLowerCase();
  const live = await loadObjKey(env, LIVE_KEY), w = await loadObjKey(env, WATCH_KEY);
  const targets = (Number(w.until || 0) > Date.now() && Array.isArray(w.targets)) ? w.targets : [];
  const liveAt = Number(live.at || 0);
  let player = null;
  if (want && Array.isArray(live.players)) player = live.players.find((p) => String(p.n || "").toLowerCase() === want) || null;
  return json({ ok: true, active: targets.length > 0, targets, fresh: !!liveAt && (Date.now() - liveAt) < 8000, liveAt, player });
}
// 违规类型：普通玩家只能看到/选择 7 类模糊分类；细节类型仅管理员可见可选
const PATROL_PUB_TYPES = ["移动异常", "战斗异常", "数据包异常", "交互异常", "操作特征异常", "客户端环境异常", "异常行为"];
const PATROL_ADMIN_TYPES = {
  "移动异常": ["飞行 / 悬停", "移动速度异常", "跳跃高度异常", "单步抬升异常", "瞬移 / 超远位移", "穿墙（卡进实心方块）", "视角瞬移"],
  "战斗异常": ["攻击距离超限", "瞄准辅助（KillAura）", "多目标攻击", "自动连点", "机械点击间隔", "反击退 / 无击退"],
  "数据包异常": ["移动包频率过高", "非法坐标 / 朝向", "客户端握手/签名校验失败"],
  "交互异常": ["自动搭桥 / 自动垫脚", "异常放置 / 破坏方块"],
  "操作特征异常": ["机械点击节律", "固定步长转向", "多类机械特征叠加"],
  "客户端环境异常": ["调试器附加", "Java 代理 / 调试参数", "内存映射含注入框架", "私有 RWX / 内存加载模块", "内存命中外挂特征", "隐藏模块 / 代理 DLL", "外挂进程特征码", "桌面调试/修改工具运行中", "设备 root / 模拟器检测"],
  "异常行为": ["其他异常行为", "人工巡查确认异常"],
};
const REVIEW_KEY = "patrolReview";

async function patrolReviewList(env, request) {
  if (!isAdminKeyReq(request, env)) return json({ error: "unauthorized" }, 401);
  const rv = await loadObjKey(env, REVIEW_KEY);
  const items = Object.values(rv).map((x) => Object.assign({}, x, { hasVideo: Number(x.videoAt || 0) > 0 }))
    .sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0)).slice(0, 100);
  const summary = { pending: items.filter((x) => x.status === "pending").length, upheld: items.filter((x) => x.status === "upheld").length, rejected: items.filter((x) => x.status === "rejected").length };
  return json({ ok: true, items, summary });
}
async function patrolReviewVideoUpload(env, request) {
  const admin = isAdminKeyReq(request, env);
  const u = admin ? { user: "管理员", role: "admin" } : await webUserOf(env, request);
  if (!u) return json({ ok: false, error: "请先登录巡查账号" }, 401);
  let b = {}; try { b = await request.json(); } catch (e) { return json({ ok: false, error: "请求体非法" }, 400); }
  const id = String(b.id || "").trim(); if (!/^rv[a-z0-9-]{4,40}$/.test(id)) return json({ ok: false, error: "复核单号非法" }, 400);
  const b64 = String(b.videoBase64 || "");
  if (b64.length < 100 || b64.length > 6500000) return json({ ok: false, error: "录像大小需在 ~50KB~4.8MB 之间" }, 400);
  if (!/^[A-Za-z0-9+/=]+$/.test(b64.slice(0, 200))) return json({ ok: false, error: "录像编码非法" }, 400);
  const rv = await loadObjKey(env, REVIEW_KEY); const item = rv[id];
  if (!item) return json({ ok: false, error: "复核单不存在" }, 404);
  const now = Date.now();
  await env.BANS.put("pm:" + id, JSON.stringify({ b64, by: u.user, role: u.role, at: now }));
  item.videoAt = now; item.videoBy = u.user; item.updatedAt = now; rv[id] = item;
  await saveObjKey(env, REVIEW_KEY, rv);
  return json({ ok: true, id, videoAt: now, size: b64.length });
}
async function patrolReviewVideoGet(env, request, url) {
  if (!isAdminKeyReq(request, env)) return json({ error: "unauthorized" }, 401);
  const id = String(url.searchParams.get("id") || "").trim();
  if (!/^rv[a-z0-9-]{4,40}$/.test(id)) return json({ ok: false, error: "复核单号非法" }, 400);
  const raw = await env.BANS.get("pm:" + id, "json");
  if (!raw || !raw.b64) return json({ ok: false, error: "该复核单还没有巡查 MP4 录像" }, 404);
  return json({ ok: true, id, b64: raw.b64, at: raw.at, by: raw.by });
}
async function patrolReviewDecide(env, request) {
  if (!isAdminKeyReq(request, env)) return json({ error: "unauthorized" }, 401);
  let b = {}; try { b = await request.json(); } catch (e) { return json({ ok: false, error: "请求体非法" }, 400); }
  const id = String(b.id || "").trim(), action = String(b.action || "").trim();
  if (!/^rv[a-z0-9-]{4,40}$/.test(id)) return json({ ok: false, error: "复核单号非法" }, 400);
  if (action !== "uphold" && action !== "reject") return json({ ok: false, error: "action 非法" }, 400);
  const rv = await loadObjKey(env, REVIEW_KEY); const item = rv[id];
  if (!item) return json({ ok: false, error: "复核单不存在" }, 404);
  if (item.status !== "pending") return json({ ok: false, error: "该复核单已处理" }, 400);
  if (!Number(item.videoAt || 0)) return json({ ok: false, error: "请先完成巡查并上传巡查 MP4，管理员观看后再判定" }, 400);
  if (b.watched !== true) return json({ ok: false, error: "需确认已观看巡查 MP4" }, 400);
  const now = Date.now(); let banId = "";
  if (action === "uphold") {
    try {
      const types = Object.keys(item.catWeights || {});
      const details = Object.keys(item.detailWeights || {});
      const why = "巡查复核成立：" + (types.join("/") || "异常行为") + (details.length ? "（" + details.slice(0, 3).join("、") + "）" : "") + (b.note ? " · " + String(b.note).slice(0, 80) : "");
      const cRes = await createBan(env, { name: item.player, reason: why, durationMinutes: 0, by: "巡查复核" }, "巡查复核");
      try { const cj = await cRes.json(); banId = String((cj && cj.id) || ""); } catch (eId) { }
    } catch (eBan) { }
    item.status = "upheld"; item.banId = banId;
  } else {
    item.status = "rejected";
  }
  item.decidedAt = now; item.decidedBy = "管理员"; item.note = String(b.note || "").slice(0, 120);
  rv[id] = item; await saveObjKey(env, REVIEW_KEY, rv);
  // 普通玩家战绩：复核成立 → 投票判违规的普通玩家记「正确」；驳回（不成立）→ 记「错误」；连续 3 次正确权重 +1，连续 3 次错误权重 -1
  try {
    const correct = (action === "uphold");
    const voters = new Set();
    for (const vv of (Array.isArray(item.verdicts) ? item.verdicts : [])) {
      if (vv && vv.role === "player" && vv.by) voters.add(String(vv.by));
    }
    for (const uname of voters) await accountApplyOutcome(env, uname, correct);
  } catch (eRep) { }
  return json({ ok: true, id, status: item.status, banId: banId || undefined });
}

async function patrolTypes(env, request) {
  const admin = isAdminKeyReq(request, env);
  const u = admin ? { user: "管理员", role: "admin" } : await webUserOf(env, request);
  if (!u) return json({ ok: false, error: "请先登录巡查账号" }, 401);
  if (u.role === "admin") {
    return json({ ok: true, role: "admin", categories: PATROL_PUB_TYPES.map((cat) => ({ cat, details: PATROL_ADMIN_TYPES[cat] || [] })) });
  }
  return json({ ok: true, role: "player", categories: PATROL_PUB_TYPES.map((cat) => ({ cat })) });
}
async function patrolVerdict(env, request) {
  const admin = isAdminKeyReq(request, env);
  const u = admin ? { user: "管理员", role: "admin", weight: 5 } : await webUserOf(env, request);
  if (!u) return json({ ok: false, error: "请先登录巡查账号" }, 401);
  let b = {}; try { b = await request.json(); } catch (e) { return json({ ok: false, error: "请求体非法" }, 400); }
  const name = String(b.player || "").trim(), v = String(b.verdict || "");
  if (!name || (v !== "cheat" && v !== "clean")) return json({ ok: false, error: "参数非法" }, 400);
  const now = Date.now(); const k = name.toLowerCase();
  const pat = await loadObjKey(env, PATROL_KEY); let e = pat[k];
  if (!e) e = await patrolUpsert(env, name, u.role, u.user, "");
  e.verdicts = e.verdicts || { cheat: 0, clean: 0 };
  const w = admin ? 5 : Math.max(0, Number(u.weight == null ? 1 : u.weight));
  e.verdicts[v] = Math.min(999, (Number(e.verdicts[v]) || 0) + w);

  // 多选违规类型：picks = [{cat, detail}]；普通玩家只接受 7 类模糊分类（detail 丢弃），管理员可选细节
  let picks = [];
  if (v === "cheat") {
    const rawList = Array.isArray(b.picks) ? b.picks : (Array.isArray(b.types) ? b.types : null);
    const pushPick = (catIn, detailIn) => {
      let cat = String(catIn || "").trim(), detail = String(detailIn || "").trim();
      if (admin && cat && !PATROL_PUB_TYPES.includes(cat)) {
        const mapped = mapDetailToCat(cat);
        if (mapped) { detail = cat; cat = mapped; }
      }
      if (!PATROL_PUB_TYPES.includes(cat)) cat = "异常行为";
      if (!admin) detail = "";
      else if (detail && !(PATROL_ADMIN_TYPES[cat] || []).includes(detail)) detail = "";
      if (!picks.some((p) => p.cat === cat && p.detail === detail)) picks.push({ cat: cat, detail: detail });
    };
    if (rawList && rawList.length) {
      for (const raw of rawList.slice(0, 12)) {
        if (raw && typeof raw === "object") pushPick(raw.cat || raw.type, raw.detail);
        else { const parts = String(raw || "").split("|"); pushPick(parts[0], parts[1]); }
      }
    }
    if (!picks.length) pushPick(b.type || b.cat || "", b.detail || "");
    e.typeWeights = e.typeWeights || {}; e.detailWeights = e.detailWeights || {};
    for (const pp of picks) {
      e.typeWeights[pp.cat] = Math.min(999, (Number(e.typeWeights[pp.cat]) || 0) + w);
      if (pp.detail) e.detailWeights[pp.detail] = Math.min(999, (Number(e.detailWeights[pp.detail]) || 0) + w);
    }
  }
  e.recentVerdicts = Array.isArray(e.recentVerdicts) ? e.recentVerdicts : [];
  const rec = { by: u.user, role: u.role, verdict: v, at: now };
  if (v === "cheat") {
    rec.cats = picks.map((p) => p.cat);
    rec.cat = picks[0].cat;
    if (picks.some((p) => p.detail)) { rec.details = picks.filter((p) => p.detail).map((p) => p.detail); rec.detail = picks[0].detail || ""; }
  }
  e.recentVerdicts.push(rec);
  e.recentVerdicts = e.recentVerdicts.slice(-30);
  e.updatedAt = now; pat[k] = e;
  await saveObjKey(env, PATROL_KEY, pat);

  let reviewId = "", kicked = false, banned = false, triggered = false, needVotes = 0;
  if (v === "cheat") {
    const upsertReview = async (status, extra) => {
      const rv = await loadObjKey(env, REVIEW_KEY);
      let item = Object.values(rv).find((x) => x && x.playerLower === k && x.status === "pending");
      if (!item) {
        const rid = "rv" + now.toString(36) + "-" + Math.random().toString(36).slice(2, 6);
        item = { id: rid, player: name, playerLower: k, createdAt: now, updatedAt: now, status: status === "upheld" ? "upheld" : "pending", catWeights: {}, detailWeights: {}, verdicts: [], videoAt: 0, videoBy: "", decidedAt: 0, decidedBy: "", note: "", banId: "" };
        rv[rid] = item;
      }
      item.catWeights = item.catWeights || {}; item.detailWeights = item.detailWeights || {};
      for (const pp of picks) {
        const addW = (extra && extra.crossedSum && extra.crossedSum[pp.cat] != null) ? Number(extra.crossedSum[pp.cat]) : w;
        if (addW > 0) item.catWeights[pp.cat] = Math.min(999, (Number(item.catWeights[pp.cat]) || 0) + addW);
        if (pp.detail && addW > 0) item.detailWeights[pp.detail] = Math.min(999, (Number(item.detailWeights[pp.detail]) || 0) + addW);
      }
      item.verdicts = Array.isArray(item.verdicts) ? item.verdicts : [];
      item.verdicts.push({ by: u.user, role: u.role, cats: picks.map((p) => p.cat), cat: picks[0].cat, details: picks.filter((p) => p.detail).map((p) => p.detail), detail: picks[0].detail || "", at: now, weight: w });
      // 触发复核时，把此前同一分类已投票的普通玩家也记入本复核单（用于复核后统一更新战绩）
      if (extra && Array.isArray(extra.extraVoters)) {
        for (const eu of extra.extraVoters) {
          const eul = String(eu || "").toLowerCase();
          if (!eul || eul === String(u.user || "").toLowerCase()) continue;
          if (!item.verdicts.some((v) => String((v && v.by) || "").toLowerCase() === eul)) {
            item.verdicts.push({ by: eul, role: "player", cats: Object.keys(extra.crossedSum || {}), cat: Object.keys(extra.crossedSum || {})[0] || "", at: now, weight: Number((extra.crossedSum && extra.crossedSum[Object.keys(extra.crossedSum || {})[0]]) || 1) || 1 });
          }
        }
      }
      item.verdicts = item.verdicts.slice(-30);
      if (status === "upheld") {
        item.status = "upheld"; item.decidedAt = now; item.decidedBy = u.user;
        if (extra && extra.banId) item.banId = extra.banId;
        if (extra && extra.note) item.note = extra.note;
      }
      item.updatedAt = now;
      const rkeys = Object.keys(rv);
      if (rkeys.length > 200) { rkeys.sort((a, b) => Number(rv[a].updatedAt || 0) - Number(rv[b].updatedAt || 0)); for (const kk of rkeys.slice(0, rkeys.length - 200)) delete rv[kk]; }
      await saveObjKey(env, REVIEW_KEY, rv);
      return item;
    };
    const enqueueKick = async (reason) => {
      try {
        const cmds = await loadCmds(env);
        const dup = cmds.some((c) => c && !c.done && c.type === "kick" && String(c.player || "").toLowerCase() === k);
        if (dup) return false;
        const cid = "c" + now.toString(36) + "-" + Math.random().toString(36).slice(2, 6);
        await putCommand(env, { id: cid, type: "kick", player: name, reason: reason, minutes: 0, createdAt: now, done: false, doneAt: 0, by: u.user });
        return true;
      } catch (eK) { return false; }
    };

    if (u.role === "admin") {
      // 管理员权重最高：一次判违规（可多选类型）即直接永久封禁 + 踢出，复核单记为成立留档
      let banId = "";
      try {
        const allBans = await loadBans(env);
        const existing = allBans.find((bb) => bb && bb.state !== "unbanned" && bb.nameLower === k && (bb.expiresAt === null || Number(bb.expiresAt) > now));
        if (existing) { banId = existing.id || ""; }
        else {
          const why = "巡查管理员判定违规：" + picks.map((p) => p.cat + (p.detail ? "（" + p.detail + "）" : "")).join("、");
          const cRes = await createBan(env, { name: name, reason: why, durationMinutes: 0, by: "巡查管理员" }, "巡查管理员");
          try { const cj = await cRes.json(); banId = String((cj && cj.id) || ""); } catch (eId) { }
          banned = true;
        }
      } catch (eBan) { }
      const queuedKick = await enqueueKick("巡查判定违规（管理员直接封禁）");
      kicked = banned || queuedKick;
      try { const it = await upsertReview("upheld", { banId: banId }); if (it) reviewId = it.id; } catch (eRv) { }
    } else {
      // 普通玩家：每个分类累计「不同账号的权重和」；同一分类权重和 ≥3 才触发踢出并进入复核
      e.catVotes = (e.catVotes && typeof e.catVotes === "object") ? e.catVotes : {};
      const ukey = String(u.user || "").toLowerCase();
      const crossedSum = {};
      let needMax = 0;
      for (const pp of picks) {
        const votes = (e.catVotes[pp.cat] && typeof e.catVotes[pp.cat] === "object") ? e.catVotes[pp.cat] : {};
        if (ukey) votes[ukey] = Math.max(0, w);
        e.catVotes[pp.cat] = votes;
        let sum = 0; for (const vk of Object.keys(votes)) sum += Number(votes[vk]) || 0;
        if (w > 0 && sum >= 3) crossedSum[pp.cat] = sum;
        else needMax = Math.max(needMax, Math.max(0, 3 - sum));
      }
      pat[k] = e;
      await saveObjKey(env, PATROL_KEY, pat);
      const crossedCats = Object.keys(crossedSum);
      if (crossedCats.length) {
        const rvNow = await loadObjKey(env, REVIEW_KEY);
        const pendingItem = Object.values(rvNow).find((x) => x && x.playerLower === k && x.status === "pending");
        if (pendingItem) {
          triggered = true; reviewId = pendingItem.id;
          try {
            pendingItem.catWeights = pendingItem.catWeights || {};
            for (const cc of crossedCats) pendingItem.catWeights[cc] = Math.max(Number(pendingItem.catWeights[cc]) || 0, Number(crossedSum[cc]) || 0);
            pendingItem.verdicts = Array.isArray(pendingItem.verdicts) ? pendingItem.verdicts : [];
            pendingItem.verdicts.push({ by: u.user, role: u.role, cats: picks.map((p) => p.cat), at: now, weight: w });
            pendingItem.verdicts = pendingItem.verdicts.slice(-30);
            pendingItem.updatedAt = now; rvNow[pendingItem.id] = pendingItem;
            await saveObjKey(env, REVIEW_KEY, rvNow);
          } catch (eRv0) { }
        } else {
          try {
            const allVoters = [];
            for (const cc of crossedCats) { const vv = e.catVotes[cc] || {}; for (const uv of Object.keys(vv)) { if (w > 0 && !allVoters.includes(uv)) allVoters.push(uv); } }
            const it = await upsertReview("pending", { crossedSum: crossedSum, extraVoters: allVoters });
            if (it) reviewId = it.id;
          } catch (eRv) { }
          kicked = await enqueueKick("巡查判定违规（3 位玩家一致判定，待复核）");
          triggered = true;
        }
      } else {
        needVotes = needMax;
      }
    }
  }
  return json({
    ok: true, verdicts: e.verdicts, weight: w, weightUsed: w,
    type: picks[0] ? picks[0].cat : undefined,
    detail: (admin && picks[0] && picks[0].detail) ? picks[0].detail : undefined,
    picks: picks.length ? picks : undefined,
    reviewId: reviewId || undefined, kicked, banned, triggered, needVotes: needVotes || undefined,
  });
}

async function bdsLive(env, request) {
  if (!safeEq(request.headers.get("x-api-key") || "", env.BDS_KEY || "")) return json({ error: "unauthorized" }, 401);
  let b = {}; try { b = await request.json(); } catch (e) { return json({ ok: false, error: "bad json" }, 400); }
  const list = Array.isArray(b.players) ? b.players.slice(0, 30).map((p) => ({
    n: String((p && p.n) || "").slice(0, 24), x: Number(p && p.x) || 0, y: Number(p && p.y) || 0, z: Number(p && p.z) || 0,
    yaw: Number(p && p.yaw) || 0, pitch: Number(p && p.pitch) || 0, g: !!(p && p.g),
  })).filter((p) => p.n) : [];
  await saveObjKey(env, LIVE_KEY, { at: Date.now(), players: list });
  const w = await loadObjKey(env, WATCH_KEY);
  const patrol = (Number(w.until || 0) > Date.now() && Array.isArray(w.targets)) ? w.targets : [];
  return json({ ok: true, active: patrol.length > 0, patrol });
}
// 合法 OEM 游戏控制中心 / 显卡 / 录屏 / 外设 / 语音叠层软件：可能对游戏进程持有 VM 权限句柄（如 HP Omen 的性能/灯效叠层），
// 绝不能当作「外挂进程」拉黑特征码（客户端 2.0.7 起也会跳过这些进程；服务端双重兜底，兼容旧客户端）。
const BENIGN_PROC_TOKENS = [
  "omencommand", "omencc", "omen", "nahimic", "nvcontainer", "nvsphelper", "nvshare", "nvidia",
  "radeonsoftware", "amdsoftware", "amdrsserv", "amdow", "gamebar", "xboxgamebar", "discord",
  "overwolf", "rtss", "afterburner", "msiab", "armoury", "aicli", "aurora", "vantage", "alienware",
  "icue", "lghub", "logitech", "razer", "synapse", "corsair", "steelseries", "gamefirst", "msi",
];
function isBenignProcName(name) {
  const n = String(name || "").toLowerCase();
  if (!n) return false;
  return BENIGN_PROC_TOKENS.some((t) => n.includes(t));
}
const CLIENT_REVIEW_KEY = "clientReviews";

/** 管理员已忽略的合法进程 -> 后续不再重复送审（存 ignoredProcs，键为进程名小写） */
async function addIgnoredProcNames(env, names) {
  const store = await loadObjKey(env, "ignoredProcs");
  const now = Date.now();
  for (const n of (names || [])) { const k = String(n || "").trim().toLowerCase().slice(0, 64); if (k) store[k] = now; }
  const keys = Object.keys(store);
  if (keys.length > 500) { keys.sort((a, b) => Number(store[a] || 0) - Number(store[b] || 0)); for (const k of keys.slice(0, keys.length - 500)) delete store[k]; }
  await saveObjKey(env, "ignoredProcs", store);
}

/** 客户端上报的「违规修改 Minecraft 的进程」进入管理员审核队列（同一玩家+机器码合并为一张待审核单）。 */
async function upsertClientReview(env, d, procs, rules, now) {
  const store = await loadObjKey(env, CLIENT_REVIEW_KEY);
  const kl = String(d.name || "").toLowerCase(), mc = String(d.machineCode || "");
  let item = Object.values(store).find((x) => x && x.status === "pending" && x.playerLower === kl && x.machineCode === mc);
  if (!item) {
    const id = "cr" + now.toString(36) + "-" + Math.random().toString(36).slice(2, 6);
    item = { id, player: d.name, playerLower: kl, machineCode: mc, platform: d.platform || "Unknown", version: d.version || "", rules: [], processes: [], status: "pending", createdAt: now, updatedAt: now, count: 0, decidedAt: 0, decidedBy: "", decision: "", banId: "" };
    store[id] = item;
  }
  item.count = (Number(item.count) || 0) + 1;
  item.updatedAt = now;
  item.rules = Array.from(new Set([...(item.rules || []), ...(rules || [])])).slice(0, 12);
  for (const p of (procs || [])) {
    const name = String((p && p.name) || "").trim().slice(0, 64);
    const sha = String((p && p.sha256) || "").trim().toLowerCase();
    if (!name && !sha) continue;
    if (!item.processes.some((x) => x.name === name && x.sha256 === sha)) item.processes.push({ name, sha256: sha });
  }
  item.processes = item.processes.slice(0, 12);
  store[item.id] = item;
  const ks = Object.keys(store);
  if (ks.length > 200) { ks.sort((a, b) => Number(store[a].updatedAt || 0) - Number(store[b].updatedAt || 0)); for (const kk of ks.slice(0, ks.length - 200)) delete store[kk]; }
  await saveObjKey(env, CLIENT_REVIEW_KEY, store);
  return item;
}
async function adminClientReviews(env, request) {
  if (!isAdminKeyReq(request, env)) return json({ error: "unauthorized" }, 401);
  const store = await loadObjKey(env, CLIENT_REVIEW_KEY);
  const items = Object.values(store).sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0)).slice(0, 200);
  const summary = { pending: items.filter((x) => x.status === "pending").length, confirmed: items.filter((x) => x.status === "confirmed").length, ignored: items.filter((x) => x.status === "ignored").length };
  return json({ ok: true, items, summary });
}
async function adminClientReviewDecide(env, request) {
  if (!isAdminKeyReq(request, env)) return json({ error: "unauthorized" }, 401);
  let b = {}; try { b = await request.json(); } catch (e) { return json({ ok: false, error: "请求体非法" }, 400); }
  const id = String(b.id || "").trim(), action = String(b.action || "").trim();
  if (!id || (action !== "confirm" && action !== "ignore")) return json({ ok: false, error: "参数非法" }, 400);
  const store = await loadObjKey(env, CLIENT_REVIEW_KEY);
  const item = store[id];
  if (!item) return json({ ok: false, error: "审核单不存在" }, 404);
  if (item.status !== "pending") return json({ ok: false, error: "该审核单已处理" }, 400);
  const now = Date.now(); let banId = "";
  const names = (item.processes || []).map((p) => p.name).filter(Boolean);
  if (action === "confirm") {
    try {
      const why = "客户端上报外挂进程审核成立：" + (names.slice(0, 3).join("、") || "可疑进程") + (b.note ? " · " + String(b.note).slice(0, 80) : "");
      const cRes = await createBan(env, { name: item.player, reason: why, durationMinutes: 0, by: "管理员审核", banMachine: true, machineCode: item.machineCode }, "管理员审核");
      try { const cj = await cRes.json(); banId = String((cj && cj.id) || ""); } catch (eId) { }
    } catch (eBan) { }
    // 审核成立才把进程 sha256 写入外挂特征码库（跨账号/设备命中即云拉黑）
    try {
      const sigs = await loadObjKey(env, CHEATSIG_KEY);
      for (const p of (item.processes || [])) {
        const sha = String((p && p.sha256) || "").trim().toLowerCase();
        if (!/^[a-f0-9]{16,64}$/.test(sha)) continue;
        const nm = String((p && p.name) || "").trim().slice(0, 64);
        if (sigs[sha]) { sigs[sha].lastAt = now; sigs[sha].count = (Number(sigs[sha].count) || 1) + 1; }
        else sigs[sha] = { name: nm, names: nm ? [nm] : [], firstAt: now, lastAt: now, count: 1 };
      }
      await saveObjKey(env, CHEATSIG_KEY, sigs);
    } catch (eSig) { }
    item.status = "confirmed"; item.banId = banId; item.decision = "confirm";
  } else {
    try { await addIgnoredProcNames(env, names); } catch (eIg) { }
    item.status = "ignored"; item.decision = "ignore";
  }
  item.decidedAt = now; item.decidedBy = "管理员"; item.note = String(b.note || "").slice(0, 120);
  store[id] = item; await saveObjKey(env, CLIENT_REVIEW_KEY, store);
  return json({ ok: true, id, status: item.status, banId: banId || undefined, sigsAdded: action === "confirm" ? (item.processes || []).length : 0 });
}

async function adminCheatSigRemove(env, request) {
  if (!isAdminKeyReq(request, env)) return json({ error: "unauthorized" }, 401);
  let b = {}; try { b = await request.json(); } catch (e) { return json({ ok: false, error: "请求体非法" }, 400); }
  const sha = String(b.sha256 || "").trim().toLowerCase();
  if (!/^[a-f0-9]{16,64}$/.test(sha)) return json({ ok: false, error: "sha256 非法" }, 400);
  const sigs = await loadObjKey(env, CHEATSIG_KEY);
  let removed = false;
  for (const k of Object.keys(sigs)) {
    if (k.toLowerCase() === sha || (k.length >= 16 && sha.startsWith(k.toLowerCase()))) { delete sigs[k]; removed = true; }
  }
  if (removed) await saveObjKey(env, CHEATSIG_KEY, sigs);
  return json({ ok: true, removed, remaining: Object.keys(sigs).length });
}
async function adminCheatSigs(env, request) {
  if (!isAdminKeyReq(request, env)) return json({ error: "unauthorized" }, 401);
  const sigs = await loadObjKey(env, CHEATSIG_KEY);
  const items = Object.entries(sigs).map(([sha256, v]) => Object.assign({ sha256 }, v)).sort((a, b) => Number(b.lastAt || 0) - Number(a.lastAt || 0)).slice(0, 200);
  return json({ ok: true, items });
}

async function clientHeartbeat(env, request) {
  const b = await request.json();
  const v = validateClientHeartbeat(b);
  if (v.error) return json({ ok: false, error: v.error }, 400); // 服务端校验客户端上报：字段/分数/等级/规则/机器码
  const d = v.data;
  const sigCheck = await verifyClientChallengeAndSig(env, b, d);
  if (sigCheck.error) return json({ ok: false, code: sigCheck.code || "BAD_SIGNATURE", error: sigCheck.error }, sigCheck.status || 401);
  const now = Date.now();
  const key = d.name.toLowerCase();
  // BDS 二次背书：客户端自报 score/rules 不能低于 BDS 侧近期服务端检测结果（避免客户端报 score=0 自我豁免）
  let bdsAttested = false;
  const clientScoreClaim = d.score;
  try {
    const attAll = (await env.BANS.get("bdsAttest", "json")) || {};
    const att = attAll && typeof attAll === "object" && !Array.isArray(attAll) ? attAll[key] : null;
    if (att && now - Number(att.at || 0) <= BDS_ATTEST_TTL_MS) {
      const merged = d.rules.slice();
      for (const r of (Array.isArray(att.rules) ? att.rules : [])) {
        if (CLIENT_RULE_WEIGHTS.has(r) && !merged.includes(r) && merged.length < 12) merged.push(r);
      }
      let ms = Math.max(d.score, Math.min(100, Number(att.score) || 0));
      let minSum = 0;
      for (const r of merged) minSum += CLIENT_RULE_WEIGHTS.get(r) || 0;
      ms = Math.max(ms, Math.min(100, minSum));
      if (ms !== d.score || merged.length !== d.rules.length) bdsAttested = true;
      d.rules = merged;
      d.score = Math.min(100, ms);
      d.level = clientLevelForScore(d.score);
    }
  } catch (eAtt) { }
  const sessions = await loadClientSessions(env);
  for (const k of Object.keys(sessions)) {
    const sv = sessions[k] || {};
    const until = Number(sv.expiresAt) || ((Number(sv.at) || 0) + CLIENT_TTL_MS);
    if (until <= now) delete sessions[k];
  }

  // 设备绑定（最多 2 台：手机 mobile + 电脑 desktop 各 1 台）：
  //   同设备码刷新 at；同类型换码沿用 30 分钟内禁止 / 24h >3 次限制；不同平台类型（手机+电脑）可同时绑定互不影响
  let bind = {};
  try { bind = (await env.BANS.get("deviceBind", "json")) || {}; } catch (e) { bind = {}; }
  if (typeof bind !== "object" || Array.isArray(bind)) bind = {};
  const prevB = await inferLegacyKinds(env, key, normDeviceBind(bind[key]));
  const kind = deviceKindOf(d.platform);
  let bindChanged = false;
  const same = prevB.devices.find((x) => x.code === d.machineCode);
  if (same) {
    const oldAt = Number(same.at) || 0;
    same.kind = kind;
    if (now - oldAt > 24 * 3600 * 1000) {
      same.at = now;
      prevB.changes = prevB.changes.filter((t) => now - Number(t) < 24 * 3600 * 1000);
      bindChanged = true;
    } else if (same.kind !== kind) {
      bindChanged = true;
    }
  } else {
    const slot = prevB.devices.find((x) => x.kind === kind || !x.kind);
    if (slot) {
      const changes = prevB.changes.filter((t) => now - Number(t) < 24 * 3600 * 1000);
      if (slot.at && now - Number(slot.at) < 30 * 60 * 1000) {
        return json({ ok: false, code: "HWID_MISMATCH", error: "机器码与最近绑定不一致（30 分钟内禁止更换该类型设备）" }, 409);
      }
      if (changes.length >= 3) {
        return json({ ok: false, code: "HWID_ABUSE", error: "机器码频繁变化（24 小时内超过 3 次），已拒绝登记" }, 409);
      }
      changes.push(now);
      slot.code = d.machineCode; slot.kind = kind; slot.at = now;
      prevB.changes = changes;
      bindChanged = true;
    } else {
      if (prevB.devices.length >= 2) {
        return json({ ok: false, code: "HWID_LIMIT", error: "最多绑定 2 台设备（手机 + 电脑各一台）" }, 409);
      }
      prevB.devices.push({ code: d.machineCode, kind, at: now });
      prevB.changes = prevB.changes.filter((t) => now - Number(t) < 24 * 3600 * 1000);
      bindChanged = true;
    }
  }
  if (bindChanged) {
    bind[key] = { devices: prevB.devices, changes: prevB.changes };
    try { await env.BANS.put("deviceBind", JSON.stringify(bind)); } catch (e) { }
  }

  // 云端自动拉黑：客户端扫描（已通过服务端校验）检出高置信外挂/注入特征 → 自动永久封禁 + 机器码封禁（云拉黑，无需人工）
  // 客户端上报规则判定：进入上报名单即按外挂作弊处理 → 直接云端拉黑（永久封禁 + 机器码封禁），不看分数档位
  // 仅排除「纯辅助信息 / 低权环境噪声」（这些规则不构成外挂判据，不参与拉黑）
  const CLIENT_NOT_CHEAT_RULES = new Set([
    "fp.click", "fp.look", "fp.combo", "env.clientinfo",
    "sensor.flat", "cpu.bound", "clock.skew",
  ]);
  // 只看「客户端自己上报的」规则（b.rules 原始名单），不含 BDS 二次背书合并进来的服务端规则
  const reportedRules = (Array.isArray(b.rules) ? b.rules : []).map((r) => String(r || "").trim()).filter((r) => CLIENT_RULE_WEIGHTS.has(r));
  // 违规修改 Minecraft 的进程 / 句柄类 desk.tool：误报风险高 → 不自动封禁，必须上传管理员审核（/api/admin/client-reviews）
  const rawProcsAll = Array.isArray(b.cheatProcesses) ? b.cheatProcesses.filter((p) => p && (p.name || p.sha256)).slice(0, 12) : [];
  let sigHits = [];        // 已由管理员确认过的外挂进程特征码（命中即云拉黑）
  try {
    if (rawProcsAll.length) {
      const sigs = await loadObjKey(env, CHEATSIG_KEY);
      const ignored = await loadObjKey(env, "ignoredProcs");
      const known = [], unknown = [];
      for (const p of rawProcsAll) {
        const pname = String(p.name || "").trim().slice(0, 64);
        const sha = String(p.sha256 || "").trim().toLowerCase();
        if (/^[a-f0-9]{16,64}$/.test(sha) && sigs[sha]) { known.push((sigs[sha] && sigs[sha].name) || pname || sha.slice(0, 12)); continue; }
        if (pname && ignored[pname.toLowerCase()]) continue; // 管理员已忽略的合法进程不再重复审核
        if (pname || sha) unknown.push({ name: pname, sha256: sha });
      }
      sigHits = known;
      if (!known.length && unknown.length) {
        try { await upsertClientReview(env, d, unknown, reportedRules.filter((r) => r === "desk.tool" || r.startsWith("mem.")), now); } catch (eCr) { }
      }
    }
  } catch (eSig) { }
  // 句柄类 desk.tool（伴随 cheatProcesses 上报）一律走管理员审核，不参与自动云拉黑
  const cloudHits = reportedRules.filter((r) => !CLIENT_NOT_CHEAT_RULES.has(r) && !(rawProcsAll.length > 0 && r === "desk.tool"));
  // 系统认为有问题的玩家自动进入巡查队列（system 权重 10）
  try {
    const patrolRules = rawProcsAll.length > 0 ? reportedRules.filter((r) => r !== "desk.tool") : reportedRules;
    const onlyHandleDetection = rawProcsAll.length > 0 && patrolRules.length === 0 && sigHits.length === 0;
    if (patrolRules.length || sigHits.length || (!onlyHandleDetection && d.score >= 15)) {
      const why = "系统检测: " + [...patrolRules, ...sigHits].slice(0, 6).join(", ") + (d.score && patrolRules.length ? " (score=" + d.score + ")" : "");
      await patrolUpsert(env, d.name, "system", "系统", why);
    }
  } catch (ePat) { }

  let cloudBanId = "";
  if (cloudHits.length > 0 || sigHits.length > 0) {
    try {
      const activeHwid = await findActiveHwidBan(env, d.machineCode, now);
      const allBans = await loadBans(env);
      const activeName = allBans.some((b) => stateOf(b, now) === "active" && (b.nameLower === key || b.machineCode === d.machineCode));
      if (!activeHwid && !activeName) {
        const hitBits = [];
        if (cloudHits.length) hitBits.push("规则 " + cloudHits.slice(0, 4).join(", "));
        if (sigHits.length) hitBits.push("外挂进程特征码 " + sigHits.slice(0, 3).join(", "));
        const totalHits = cloudHits.length + sigHits.length;
        const cRes = await createBan(env, {
          name: d.name, durationMinutes: 0, by: "客户端扫描云端拉黑",
          reason: "客户端扫描云端拉黑：上报外挂特征（" + totalHits + " 项：" + hitBits.join("；") + "）",
          banMachine: true, machineCode: d.machineCode,
        }, "客户端扫描云端拉黑");
        try { const cj = await cRes.json(); cloudBanId = String((cj && cj.id) || ""); } catch (eId) { }
        try {
          const intel = await kvArr(env, "cheatIntel");
          intel.push({ at: now, name: d.name, machineCode: d.machineCode, rules: [...cloudHits, ...sigHits.map((x) => "proc:" + x)], platform: d.platform, version: d.version });
          await kvPut(env, "cheatIntel", intel.slice(-300));
        } catch (eInt) { }
      }
    } catch (eCloud) { }
    sessions[key] = {
      name: d.name, at: now, expiresAt: now + CLIENT_TTL_MS,
      platform: d.platform, version: d.version, score: d.score, level: d.level,
      rules: d.rules, machineCode: d.machineCode, deviceClass: d.deviceClass, scanPolicy: d.scanPolicy,
      blocked: true, blockCode: "CLOUD_BANNED",
      blockReason: "客户端扫描检出外挂/注入环境，已云端拉黑（永久封禁 + 机器码封禁）",
      blockBanId: cloudBanId,
    };
    await env.BANS.put("clientSessions", JSON.stringify(sessions));
    return json({ ok: false, code: "CLOUD_BANNED", error: "客户端扫描检出外挂/注入环境，已云端拉黑（永久封禁 + 机器码封禁）" }, 403);
  }

  // 机器码封禁：登记为 blocked 会话（BDS 拉到后按「设备封禁」踢出），并 403 告知客户端
  const hwidBan = await findActiveHwidBan(env, d.machineCode, now);
  if (hwidBan) {
    sessions[key] = {
      name: d.name, at: now, expiresAt: now + CLIENT_TTL_MS,
      platform: d.platform, version: d.version, score: d.score, level: d.level,
      rules: d.rules, machineCode: d.machineCode, deviceClass: d.deviceClass, scanPolicy: d.scanPolicy,
      blocked: true, blockCode: "HWID_BANNED",
      blockReason: (hwidBan.reason || "设备封禁") + (hwidBan.expiresAt ? "（解封 " + fmtBeijing(hwidBan.expiresAt) + " 北京时间）" : "（永久）"),
      blockBanId: hwidBan.banId || "",
    };
    await env.BANS.put("clientSessions", JSON.stringify(sessions));
    return json({ ok: false, code: "HWID_BANNED", error: "此设备已被封禁：" + (hwidBan.reason || "机器码封禁"), banId: hwidBan.banId || "" }, 403);
  }

  sessions[key] = {
    name: d.name, at: now, expiresAt: now + CLIENT_TTL_MS,
    platform: d.platform, version: d.version,
    score: d.score, level: d.level, rules: d.rules.slice(0, 12),
    machineCode: d.machineCode, deviceClass: d.deviceClass, scanPolicy: d.scanPolicy,
  };
  const keys = Object.keys(sessions);
  if (keys.length > 40) {
    keys.sort((a, c) => (Number(sessions[a].at) || 0) - (Number(sessions[c].at) || 0));
    for (const k of keys.slice(0, keys.length - 40)) delete sessions[k];
  }
  await env.BANS.put("clientSessions", JSON.stringify(sessions));
  let ann = null;
  try { ann = publicAnnounce(await loadAnnounce(env)); } catch (eA) { ann = null; }
  return json({ ok: true, name: d.name, ttlMs: CLIENT_TTL_MS, until: sessions[key].expiresAt, nextMs: CLIENT_HEARTBEAT_SEC * 1000, machineCode: d.machineCode, validated: true, bdsAttested, clientScore: clientScoreClaim, effectiveScore: d.score, announce: ann });
}
async function clientOffline(env, request) {
  const b = await request.json();
  const name = String((b && b.name) || "").trim().slice(0, 24).toLowerCase();
  if (!name) return json({ ok: true, removed: false });
  const sessions = await loadClientSessions(env);
  let removed = false;
  for (const k of Object.keys(sessions)) {
    const v = sessions[k] || {};
    if (String(k).toLowerCase() === name || String(v.name || "").toLowerCase() === name) { delete sessions[k]; removed = true; }
  }
  if (removed) await env.BANS.put("clientSessions", JSON.stringify(sessions));
  return json({ ok: true, removed });
}

// ------------------------------------------------------------ 客户端热更新（KV 单 key：clientUpdate:<channel> / clientApk:<channel>）
const CLIENT_UPDATE_CHANNELS = ["personal", "server", "public"];
function normUpdateChannel(v) { const c = String(v || "public"); return CLIENT_UPDATE_CHANNELS.includes(c) ? c : "public"; }
async function adminPublishClientUpdate(env, request) {
  const b = await request.json();
  const rawChannel = String(b.channel || "public");
  if (!CLIENT_UPDATE_CHANNELS.includes(rawChannel)) throw new Error("channel 仅支持 personal / server / public");
  const channel = rawChannel;
  const version = String(b.version || "").trim();
  const versionCode = Number(b.versionCode);
  const sha256 = String(b.sha256 || "").trim().toLowerCase();
  const size = Number(b.size) || 0;
  const notes = String(b.notes || "").slice(0, 500);
  const apkBase64 = String(b.apkBase64 || "");
  if (!version) throw new Error("version 必填");
  if (!Number.isFinite(versionCode) || versionCode <= 0) throw new Error("versionCode 非法");
  if (!/^[0-9a-f]{64}$/.test(sha256)) throw new Error("sha256 非法（需 64 位 hex）");
  if (!apkBase64) throw new Error("apkBase64 必填");
  if (apkBase64.length > 20 * 1024 * 1024) throw new Error("APK 过大（base64 上限 20MB，KV 单值上限 25MB）");
  const meta = { channel, version, versionCode, sha256, size, notes, updatedAt: Date.now() };
  await env.BANS.put("clientUpdate:" + channel, JSON.stringify(meta));
  await env.BANS.put("clientApk:" + channel, apkBase64);
  return json({ ok: true, channel, version, versionCode, sha256, size });
}
async function clientUpdateInfo(env, url) {
  const channel = normUpdateChannel(url.searchParams.get("channel"));
  const raw = await env.BANS.get("clientUpdate:" + channel, "json");
  if (!raw || !raw.version) return json({ ok: false, error: "no_update" }, 404);
  return json({
    ok: true, channel, version: raw.version, versionCode: Number(raw.versionCode) || 0,
    sha256: raw.sha256 || "", size: Number(raw.size) || 0, notes: raw.notes || "",
    url: "/api/client/update/apk?channel=" + channel, updatedAt: Number(raw.updatedAt) || 0,
  });
}
function b64ToBytes(b64) {
  if (typeof atob !== "function") throw new Error("atob unavailable");
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
async function clientUpdateApk(env, url) {
  const channel = normUpdateChannel(url.searchParams.get("channel"));
  const b64 = await env.BANS.get("clientApk:" + channel);
  if (!b64) return json({ ok: false, error: "apk_not_found" }, 404);
  const bytes = b64ToBytes(b64);
  return new Response(bytes, {
    status: 200,
    headers: {
      "content-type": "application/vnd.android.package-archive",
      "content-length": String(bytes.length),
      "content-disposition": 'attachment; filename="BedrockAC-Client-' + channel + '.apk"',
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}

// ------------------------------------------------------------ 帮助中心客户端下载（dlIndex + dlMeta:<ch>:<id> + 分块 dl:<ch>:<id>:<idx>）
/**
 * 读取一个下载分块：优先命中 Cloudflare 边缘 Cache API（按块缓存，首次读 KV 后写入 24h），
 * 未命中再读 KV。大 JSON/二进制放 KV 的冷读慢，边缘缓存后下载速度明显提升。
 */
async function readDlChunk(env, reqUrl, kvKey) {
  return await env.BANS.get(kvKey, "arrayBuffer");
}

async function serveClientDownload(env, request, url) {
  const parts = url.pathname.split("/").filter(Boolean);
  if (parts.length !== 3) return json({ ok: false, error: "bad_request" }, 400);
  const channel = parts[1], id = parts[2];
  if ((channel !== "public" && channel !== "server") || !/^[a-z0-9-]{1,32}$/.test(id)) {
    if (channel === "personal") return json({ ok: false, error: "not_published" }, 404);
    return json({ ok: false, error: "bad_request" }, 400);
  }
  const meta = await env.BANS.get("dlMeta:" + channel + ":" + id, "json");
  if (!meta || !meta.size) return json({ ok: false, error: "not_published" }, 404);
  const filename = String(meta.filename || (channel + "-" + id + ".bin")).replace(/[\r\n"\\]/g, "_");
  const headers = {
    "content-type": String(meta.contentType || "application/octet-stream"),
    "content-disposition": "attachment; filename=\"download.bin\"; filename*=UTF-8''" + encodeURIComponent(filename),
    "content-length": String(meta.size),
    "accept-ranges": "bytes",
    "cache-control": "public, max-age=3600",
    "x-content-type-options": "nosniff",
  };
  if (request.method === "HEAD") return new Response(null, { status: 200, headers });
  const chunks = Math.max(1, Number(meta.chunks) || 1);
  const prefix = "dl:" + channel + ":" + id + ":";
  const totalSize = Number(meta.size) || 0;
  const CHUNK_BYTES = 4 * 1024 * 1024;
  const chunkBytes = chunks === 1 ? totalSize : CHUNK_BYTES;
  // Range 请求（支持浏览器/更新器多线程分片并发下载）：只读覆盖到的那几个 KV 分块并切片返回 206
  const rangeHdr = request.headers.get("range") || "";
  const rm = /^bytes=(\d+)-(\d*)$/.exec(rangeHdr.trim());
  if (rm) {
    const start = Number(rm[1]);
    let end = rm[2] === "" ? totalSize - 1 : Number(rm[2]);
    if (!Number.isFinite(start) || start < 0 || start >= totalSize) {
      return new Response(null, { status: 416, headers: { "content-range": "bytes */" + totalSize } });
    }
    if (!Number.isFinite(end) || end >= totalSize) end = totalSize - 1;
    if (end < start) end = start;
    const want = end - start + 1;
    try {
      const c0 = Math.floor(start / chunkBytes), c1 = Math.floor(end / chunkBytes);
      const bufs = [];
      for (let ci = c0; ci <= c1; ci++) {
        const b = await readDlChunk(env, url, prefix + ci);
        if (!b) return json({ ok: false, error: "file_missing" }, 404);
        bufs.push(b);
      }
      const out = new Uint8Array(want);
      let off = 0;
      for (let ci = c0; ci <= c1; ci++) {
        const chunkStart = ci * chunkBytes;
        const b = new Uint8Array(bufs[ci - c0]);
        const from = Math.max(0, start - chunkStart);
        const to = Math.min(b.length, end - chunkStart + 1);
        if (to > from) { out.set(b.subarray(from, to), off); off += (to - from); }
      }
      const rh = Object.assign({}, headers, {
        "content-length": String(want),
        "content-range": "bytes " + start + "-" + end + "/" + totalSize,
        "accept-ranges": "bytes",
      });
      return new Response(out, { status: 206, headers: rh });
    } catch (eR) {
      return json({ ok: false, error: "range_failed" }, 500);
    }
  }
  if (chunks === 1) {
    const buf = await readDlChunk(env, url, prefix + "0");
    if (!buf) return json({ ok: false, error: "file_missing" }, 404);
    return new Response(buf, { status: 200, headers });
  }
  // 多分块：并发预取（6 路，隐藏 KV 读延迟）
  const PREFETCH = 6;
  const inflight = new Map();
  const kick = (i) => {
    if (i < chunks && !inflight.has(i)) {
      inflight.set(i, readDlChunk(env, url, prefix + i).catch(() => null));
    }
  };
  for (let k = 0; k < Math.min(PREFETCH, chunks); k++) kick(k);
  let cur = 0;
  const stream = new ReadableStream({
    async pull(controller) {
      if (cur >= chunks) { controller.close(); return; }
      const i = cur++;
      kick(i + PREFETCH);
      try {
        const buf = await inflight.get(i);
        inflight.delete(i);
        if (!buf) { controller.error(new Error("chunk_missing")); return; }
        controller.enqueue(new Uint8Array(buf));
      } catch (e) { controller.error(e); }
    },
  });
  return new Response(stream, { status: 200, headers });
}
async function publicClientFiles(env, url) {
  const raw = await env.BANS.get("dlIndex", "json");
  let files = raw && Array.isArray(raw.files) ? raw.files : [];
  const ch = String((url && url.searchParams.get("channel")) || "public");
  // 服务器版：公开文档需填本服务器客户端密钥（CLIENT_KEY）验证后「生成」专属下载列表
  if (ch === "server") {
    const key = String((url && url.searchParams.get("key")) || "");
    const want = String(env.CLIENT_KEY || "");
    if (!want || !safeEq(key, want)) return json({ ok: false, error: "bad_key" }, 403);
    files = files.filter((f) => f && f.channel === "server");
    return json({ ok: true, files }, 200, { "cache-control": "no-store" });
  }
  if (ch !== "public") return json({ ok: false, error: "bad_channel" }, 400);
  files = files.filter((f) => f && f.channel === "public");
  return json({ ok: true, updatedAt: Number(raw && raw.updatedAt) || 0, files }, 200, { "cache-control": "public, max-age=60" });
}

// ------------------------------------------------------------ 申诉证据（单 key ev:<id>，不 list）
const EVIDENCE_MAX_TRACE = 150; // 150 点 = 2.5 分钟 × 1s（控制内存/证据体积）
function evStr(v, n) { return String(v == null ? "" : v).slice(0, n); }
function normEvidence(raw) {
  if (!raw || typeof raw !== "object") return null;
  const trace = Array.isArray(raw.trace)
    ? raw.trace.slice(-EVIDENCE_MAX_TRACE).filter(Array.isArray)
        .map((p) => p.slice(0, 9).map((v) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v * 100) / 100 : 0)))
    : [];
  const blockSnapshots = Array.isArray(raw.blockSnapshots)
    ? raw.blockSnapshots.slice(-12).filter((s) => s && typeof s === "object").map((s) => ({
        at: Number(s.at) || 0, cx: Number(s.cx) || 0, cy: Number(s.cy) || 0, cz: Number(s.cz) || 0,
        x: Number(s.x) || 0, y: Number(s.y) || 0, z: Number(s.z) || 0,
        radius: s.radius && typeof s.radius === "object" ? { xz: Number(s.radius.xz) || 0, y: Number(s.radius.y) || 0 } : { xz: 2, y: 2 },
        rule: evStr(s.rule, 60), score: Number(s.score) || 0,
        blocks: Array.isArray(s.blocks) ? s.blocks.slice(0, 200).map((b) => evStr(b, 90)) : [],
      }))
    : [];
  const evidence = Array.isArray(raw.evidence)
    ? raw.evidence.slice(0, 20).filter(Boolean).map((e) => ({
        rule: evStr(e.rule, 40), weight: Number(e.weight) || 0, detail: evStr(e.detail, 200),
      }))
    : [];
  const rawCaps = raw.caps && typeof raw.caps === "object" ? raw.caps : null;
  const caps = rawCaps ? {
    serverDetect: rawCaps.serverDetect !== false,
    deviceDetect: rawCaps.deviceDetect === true,
    desktopProbe: rawCaps.desktopProbe === true,
    injectionOk: rawCaps.injectionOk === true,
    harmonyGray: rawCaps.harmonyGray === true,
    allowedDeviceRules: Array.isArray(rawCaps.allowedDeviceRules) ? rawCaps.allowedDeviceRules.slice(0, 40).map((r) => evStr(r, 40)) : [],
  } : null;
  const po = raw.panelOverride && typeof raw.panelOverride === "object" ? {
    rule: evStr(raw.panelOverride.rule, 40), action: evStr(raw.panelOverride.action, 20),
    weight: raw.panelOverride.weight == null ? null : Number(raw.panelOverride.weight),
    banMinutes: raw.panelOverride.banMinutes == null ? null : Number(raw.panelOverride.banMinutes),
  } : null;
  return {
    v: 1, capturedAt: Number(raw.capturedAt) || Date.now(),
    manual: raw.manual === true, auto: raw.auto === true, manualBy: evStr(raw.manualBy || "", 40),
    rule: evStr(raw.rule, 40), action: evStr(raw.action, 20), tier: evStr(raw.tier, 16),
    reviewRequired: raw.reviewRequired === true, lagDegraded: raw.lagDegraded === true,
    policyBranch: evStr(raw.policyBranch, 200),
    score: Number(raw.score) || 0, level: evStr(raw.level, 20), evidence,
    platform: evStr(raw.platform || "Unknown", 30),
    caps,
    ping: Number(raw.ping) || 0,
    op: raw.op === true,
    panelOverride: po,
    clientInfo: raw.clientInfo && typeof raw.clientInfo === "object" ? {
      platformType: evStr(raw.clientInfo.platformType, 60),
      memoryTier: evStr(raw.clientInfo.memoryTier, 40),
      maxRenderDistance: Number(raw.clientInfo.maxRenderDistance) || 0,
    } : null,
    server: raw.server && typeof raw.server === "object" ? {
      tps: Number(raw.server.tps) || 0, perfTier: evStr(raw.server.perfTier, 20),
      verifyLevel: evStr(raw.server.verifyLevel, 20), sampleTicks: Number(raw.server.sampleTicks) || 0,
    } : null,
    window: raw.window && typeof raw.window === "object" ? {
      from: Number(raw.window.from) || 0, to: Number(raw.window.to) || 0, samples: trace.length,
      maxMinutes: Math.round(EVIDENCE_MAX_TRACE * (Number(raw.window.sampleMs) || 1000) / 600) / 100, sampleMs: Number(raw.window.sampleMs) || 1000,
    } : null,
    traceFormat: ["ts", "x", "y", "z", "hSpeed", "vy", "yaw", "pitch", "flags"],
    trace, blockShape: evStr(raw.blockShape || "", 80), blockSnapshots,
  };
}
function evidenceBriefOf(ev) {
  if (!ev) return null;
  const rules = [...new Set((ev.evidence || []).map((e) => e.rule).filter(Boolean))].slice(0, 6);
  return {
    capturedAt: ev.capturedAt, rule: ev.rule, action: ev.action, tier: ev.tier,
    reviewRequired: ev.reviewRequired === true, lagDegraded: ev.lagDegraded === true,
    score: ev.score, level: ev.level, platform: ev.platform, ping: ev.ping || 0, op: ev.op === true,
    capsDeviceDetect: !!(ev.caps && ev.caps.deviceDetect),
    tps: (ev.server && ev.server.tps) || 0, tracePoints: (ev.trace || []).length,
    blockSnapshots: (ev.blockSnapshots || []).length, topRules: rules,
  };
}
async function adminEvidence(env, url) {
  const banId = String(url.searchParams.get("banId") || url.searchParams.get("id") || "").trim();
  if (!banId) return json({ error: "缺少 banId" }, 400);
  const ev = await env.BANS.get("ev:" + banId, "json");
  if (!ev) return json({ error: "该封禁记录没有留存服务端证据" }, 404);
  const bans = await loadBans(env);
  const ban = bans.find((b) => b.id === banId);
  return json({
    ok: true, banId,
    ban: ban ? {
      id: ban.id, name: ban.name, reason: ban.reason, by: ban.by, createdAt: ban.createdAt,
      expiresAt: ban.expiresAt || null, state: stateOf(ban, Date.now()), evidenceBrief: ban.evidenceBrief || null,
      hasVideo: ban.hasVideo === true, videoAt: ban.videoAt || 0, videoSize: ban.videoSize || 0,
    } : null,
    evidence: ev,
  });
}

// ------------------------------------------------------------ 封禁回放视频（MC3D 3D 回放 MP4，单 key evVid:<banId>）
const EVIDENCE_VIDEO_MAX = 20 * 1024 * 1024;
function videoAuthed(env, request, url) {
  const key = String(url.searchParams.get("key") || request.headers.get("x-admin-key") || "");
  return safeEq(key, env.ADMIN_KEY || "");
}
async function getEvidenceVideo(env, request, url) {
  if (!videoAuthed(env, request, url)) return json({ error: "unauthorized" }, 401);
  const banId = String(url.searchParams.get("banId") || "").trim();
  if (!banId) return json({ error: "缺少 banId" }, 400);
  const data = await env.BANS.get("evVid:" + banId, "arrayBuffer");
  if (!data) return json({ error: "该封禁还没有生成回放视频" }, 404);
  const u8 = new Uint8Array(data);
  const total = u8.byteLength;
  const rm = /^bytes=(\d*)-(\d*)$/.exec(String(request.headers.get("range") || ""));
  const baseH = { "content-type": "video/mp4", "accept-ranges": "bytes", "cache-control": "no-store" };
  if (rm && (rm[1] || rm[2])) {
    let start, end;
    if (rm[1]) { start = parseInt(rm[1], 10); end = rm[2] ? parseInt(rm[2], 10) : total - 1; }
    else { const n = parseInt(rm[2], 10); end = total - 1; start = Math.max(0, total - n); }
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= total || start > end) {
      return new Response("range not satisfiable", { status: 416, headers: { "content-range": "bytes */" + total } });
    }
    end = Math.min(end, total - 1);
    const part = u8.slice(start, end + 1);
    return new Response(part, { status: 206, headers: Object.assign({}, baseH, { "content-range": "bytes " + start + "-" + end + "/" + total, "content-length": String(part.byteLength) }) });
  }
  return new Response(u8, { status: 200, headers: Object.assign({}, baseH, { "content-length": String(total) }) });
}
async function uploadEvidenceVideo(env, request, url) {
  const okAdmin = safeEq(request.headers.get("x-admin-key") || "", env.ADMIN_KEY || "");
  const okBds = safeEq(request.headers.get("x-api-key") || "", env.BDS_KEY || "");
  if (!okAdmin && !okBds) return json({ error: "unauthorized" }, 401);
  const banId = String(url.searchParams.get("banId") || "").trim();
  if (!banId) return json({ error: "缺少 banId" }, 400);
  let buf = null;
  try { buf = await request.arrayBuffer(); } catch (e) { buf = null; }
  if (!buf || buf.byteLength < 1000) return json({ error: "视频为空或过小" }, 400);
  if (buf.byteLength > EVIDENCE_VIDEO_MAX) return json({ error: "视频过大（上限 20MB）" }, 413);
  const u8 = new Uint8Array(buf);
  if (!(u8.length > 12 && u8[4] === 0x66 && u8[5] === 0x74 && u8[6] === 0x79 && u8[7] === 0x70)) {
    return json({ error: "不是有效的 MP4 文件（缺少 ftyp）" }, 400);
  }
  const all = await loadBans(env);
  const ban = all.find((b) => b && b.id === banId);
  if (!ban) return json({ error: "找不到对应封禁记录" }, 404);
  await env.BANS.put("evVid:" + banId, buf);
  ban.hasVideo = true; ban.videoAt = Date.now(); ban.videoSize = buf.byteLength;
  await saveBans(env, all);
  return json({ ok: true, banId: banId, size: buf.byteLength });
}
/** 待生成回放视频队列：有服务端证据、还没有视频的封禁（按创建时间从旧到新） */
async function adminEvidencePending(env) {
  const all = await loadBans(env);
  const out = [];
  for (const b of all) {
    if (!b || !b.id || !b.evidenceBrief || b.hasVideo === true) continue;
    let ev = null;
    try { ev = await env.BANS.get("ev:" + b.id); } catch (e) { ev = null; }
    if (!ev) continue;
    out.push({ banId: b.id, name: b.name, createdAt: b.createdAt || 0, rule: (b.evidenceBrief && b.evidenceBrief.rule) || "" });
  }
  out.sort((a, b) => a.createdAt - b.createdAt);
  return json({ ok: true, items: out.slice(0, 12) });
}

// ------------------------------------------------------------ 误报反哺 / 自动降级（单 key，不 list）
const POLICY_STATS_KEY = "policyStats";
// 申诉/误报反哺「自动降级」开关：本服务器默认关闭（同规则 7 天内申诉通过 ≥3 次 / 误报率 >5% 不再自动把规则降级为仅提示）；
// 公开版默认开启（交接包生成时替换为 true）；部署时也可用 Worker 变量 APPEAL_AUTO_DOWNGRADE=1/0 覆盖。
const APPEAL_AUTO_DOWNGRADE_DEFAULT = false;
function appealAutoDowngradeEnabled(env) {
  const v = env && env.APPEAL_AUTO_DOWNGRADE;
  if (v === "1" || v === 1 || v === true) return true;
  if (v === "0" || v === 0 || v === false) return false;
  return APPEAL_AUTO_DOWNGRADE_DEFAULT;
}
const POLICY_STATS_WINDOW_MS = 7 * 24 * 3600 * 1000;
async function loadPolicyStats(env) {
  const raw = await env.BANS.get(POLICY_STATS_KEY, "json");
  return Array.isArray(raw) ? raw : [];
}
async function recordPolicyStat(env, rule, type) {
  const r = String(rule || "").trim().slice(0, 40);
  if (!r) return;
  try {
    const list = await loadPolicyStats(env);
    list.push({ at: Date.now(), rule: r, type: String(type || "").slice(0, 20) });
    await env.BANS.put(POLICY_STATS_KEY, JSON.stringify(list.slice(-400)));
  } catch (e) { }
}
/** 同一规则 7 天内申诉通过 ≥3 次，或误报率（标记误报/封禁案件）>5% → 自动降级默认处罚（action=notice, banMinutes=0）。 */
async function maybeAutoDowngrade(env, rule) {
  if (!appealAutoDowngradeEnabled(env)) return null;
  const rid = String(rule || "").trim();
  if (!rid) return null;
  try {
    const now = Date.now();
    const list = (await loadPolicyStats(env)).filter((x) => x && x.rule === rid && now - (Number(x.at) || 0) <= POLICY_STATS_WINDOW_MS);
    const passed = list.filter((x) => x.type === "appeal_passed").length;
    const fpCount = list.filter((x) => x.type === "false_positive").length;
    const cases = list.filter((x) => x.type === "case").length;
    const fpRate = cases > 0 ? fpCount / cases : 0;
    let reason = "";
    if (passed >= 3) reason = `同规则 7 天内申诉通过 ${passed} 次`;
    else if (cases > 0 && fpCount > 0 && fpRate > 0.05) reason = `同规则 7 天内误报率 ${(fpRate * 100).toFixed(1)}% > 5%（${fpCount}/${cases}）`;
    if (!reason) return null;
    const p = await loadPunish(env);
    const idx = p.rules.findIndex((r) => r.id === rid);
    if (idx < 0) return null;
    if (p.rules[idx].action === "notice" && p.rules[idx].banMinutes === 0 && p.rules[idx].autoDowngraded) return p.rules[idx].autoDowngraded;
    const prev = { action: p.rules[idx].action, banMinutes: p.rules[idx].banMinutes };
    p.rules[idx].action = "notice";
    p.rules[idx].banMinutes = 0;
    p.rules[idx].autoDowngraded = {
      at: now, reason, prev, appealPassed: passed,
      falsePositive: fpCount, cases, fpRate: Number(fpRate.toFixed(4)),
    };
    await env.BANS.put("punish", JSON.stringify({ rules: p.rules, updatedAt: now }));
    console.log("[BedrockBans] autoDowngrade rule=" + rid + " " + reason);
    return p.rules[idx].autoDowngraded;
  } catch (e) { return null; }
}

// ------------------------------------------------------------ 复核队列（永久/1年 24h 优先人工复核）
async function adminReview(env, url) {
  const now = Date.now();
  const all = await loadBans(env);
  const pending = all.filter((b) => b && b.review && b.review.status === "pending");
  pending.sort((a, b) => {
    const pa = (a.review.priority === "high" ? 0 : 1), pb = (b.review.priority === "high" ? 0 : 1);
    if (pa !== pb) return pa - pb;
    return (a.review.deadlineAt || 0) - (b.review.deadlineAt || 0);
  });
  const items = pending.map((b) => ({
    id: b.id, name: b.name, reason: b.reason, by: b.by, createdAt: b.createdAt,
    expiresAt: b.expiresAt || null, state: stateOf(b, now),
    ruleId: b.ruleId || (b.evidenceBrief && b.evidenceBrief.rule) || "",
    evidenceBrief: b.evidenceBrief || null, hasEvidence: !!b.evidenceBrief,
    review: b.review, overdue: now > (b.review.deadlineAt || 0),
  }));
  const high = items.filter((x) => x.review.priority === "high").length;
  const overdue = items.filter((x) => x.overdue).length;
  return json({ ok: true, items, summary: { pending: items.length, high, normal: items.length - high, overdue }, now });
}

async function adminReviewAction(env, request) {
  const body = await request.json();
  const id = String(body.id || "");
  const action = String(body.action || "");
  const by = String(body.by || "控制台").slice(0, 40);
  const all = await loadBans(env);
  const b = all.find((x) => x && x.id === id);
  if (!b) throw new Error("找不到该封禁记录");
  if (!b.review) {
    b.review = {
      status: "pending", createdAt: b.createdAt || Date.now(), deadlineAt: (b.createdAt || Date.now()) + 24 * 3600 * 1000,
      priority: (b.expiresAt == null || ((b.expiresAt || 0) - (b.createdAt || 0)) >= 525600 * 60000) ? "high" : "normal",
      ruleId: b.ruleId || (b.evidenceBrief && b.evidenceBrief.rule) || "",
    };
  }
  const now = Date.now();
  const rule = String(body.rule || b.ruleId || (b.evidenceBrief && b.evidenceBrief.rule) || "").trim().slice(0, 40);
  let downgraded = null;
  if (action === "maintain") {
    b.review.status = "maintained"; b.review.decidedAt = now; b.review.decidedBy = by;
  } else if (action === "unban") {
    b.active = false; b.unbanAt = now; b.unbanBy = by;
    b.review.status = "unbanned"; b.review.decidedAt = now; b.review.decidedBy = by;
  } else if (action === "downgrade") {
    const mins = Math.round(Number(body.minutes));
    if (!Number.isFinite(mins) || mins <= 0) throw new Error("降级需要填写正整数分钟");
    const clamped = Math.min(525600, mins);
    b.expiresAt = now + clamped * 60000;
    b.active = true;
    b.review.status = "downgraded"; b.review.decidedAt = now; b.review.decidedBy = by;
    b.review.downgradeMinutes = clamped;
  } else if (action === "change_rule") {
    if (!rule) throw new Error("请填写改判后的规则 id");
    b.ruleId = rule;
    b.reviewRule = rule;
    b.review.status = "rule_changed"; b.review.decidedAt = now; b.review.decidedBy = by; b.review.rule = rule;
  } else if (action === "false_positive") {
    b.falsePositive = true;
    b.review.status = "false_positive"; b.review.decidedAt = now; b.review.decidedBy = by;
    if (rule) { await recordPolicyStat(env, rule, "false_positive"); downgraded = await maybeAutoDowngrade(env, rule); }
  } else {
    throw new Error("未知复核操作: " + action);
  }
  await saveBans(env, all);
  if (action === "unban" || action === "false_positive") { try { await revokeMachineBan(env, b.id, b.machineCode); } catch (eRev) { } }
  return json({ ok: true, id, action, review: b.review, downgraded });
}

// ------------------------------------------------------------ 写操作

async function adminUsers(env) {
  const bind = (await env.BANS.get("deviceBind", "json")) || {};
  const secrets = await loadDeviceSecrets(env);
  const sessions = await loadClientSessions(env);
  const mbs = await loadMachineBans(env);
  const now = Date.now();
  const hwidInfo = (code) => {
    const c = normHwid(code);
    const hit = c ? mbs.find((b) => b && normHwid(b.code) === c && hwidBanActive(b, now)) : null;
    return hit ? { banned: true, banExpiresAt: hit.expiresAt || null, banReason: hit.reason || "" } : { banned: false };
  };
  const kindByCode = new Map();
  for (const k of Object.keys(secrets)) {
    const r = secrets[k] || {};
    if (r.name && r.machineCode) kindByCode.set(String(r.name).toLowerCase() + "|" + normHwid(r.machineCode), deviceKindOf(r.platform));
  }
  for (const k of Object.keys(sessions)) {
    const sv = sessions[k] || {};
    if (sv.name && sv.machineCode) kindByCode.set(String(sv.name).toLowerCase() + "|" + normHwid(sv.machineCode), deviceKindOf(sv.platform));
  }
  const names = new Map();
  const touch = (n) => {
    const k = String(n || "").trim().toLowerCase();
    if (!k) return null;
    if (!names.has(k)) names.set(k, { name: "", devices: [], enrolled: 0, session: null, lastAt: 0 });
    return names.get(k);
  };
  if (bind && typeof bind === "object" && !Array.isArray(bind)) {
    for (const k of Object.keys(bind)) {
      const b = normDeviceBind(bind[k]);
      if (!b.devices.length) continue;
      const u = touch(k);
      if (!u) continue;
      if (!u.name) u.name = String(k);
      for (const d of b.devices) {
        const kk = kindByCode.get(k + "|" + d.code) || (d.kind === "mobile" ? "mobile" : "desktop");
        u.devices.push(Object.assign({ code: d.code, kind: kk, kindLabel: deviceKindLabel(kk), at: d.at || 0 }, hwidInfo(d.code)));
        u.lastAt = Math.max(u.lastAt, d.at || 0);
      }
    }
  }
  for (const k of Object.keys(secrets)) {
    const r = secrets[k] || {};
    const nm = String(r.name || "").toLowerCase();
    if (!nm) continue;
    const u = touch(nm);
    if (!u) continue;
    if (r.name) u.name = r.name;
    u.enrolled++;
    u.lastAt = Math.max(u.lastAt, Number(r.at) || 0);
  }
  for (const k of Object.keys(sessions)) {
    const sv = sessions[k] || {};
    const until = Number(sv.expiresAt) || ((Number(sv.at) || 0) + CLIENT_TTL_MS);
    if (until <= now) continue;
    const u = touch(k) || touch(sv.name);
    if (!u) continue;
    if (sv.name) u.name = sv.name;
    u.session = {
      platform: sv.platform || "Unknown", version: sv.version || "",
      machineCode: normHwid(sv.machineCode || ""), at: Number(sv.at) || 0, expiresAt: until,
      blocked: sv.blocked === true,
    };
    u.lastAt = Math.max(u.lastAt, Number(sv.at) || 0);
  }
  const users = [...names.values()].filter((u) => u.name || u.devices.length)
    .sort((a, b) => (b.lastAt || 0) - (a.lastAt || 0)).slice(0, 200);
  return json({ ok: true, users, now });
}
async function adminDeviceUnbind(env, request) {
  const b = await request.json();
  const name = String(b.name || "").trim().toLowerCase();
  const code = b.code ? normHwid(b.code) : "";
  const kind = b.kind === "mobile" ? "mobile" : (b.kind === "desktop" ? "desktop" : "");
  if (!name) throw new Error("需要 name");
  const bind = (await env.BANS.get("deviceBind", "json")) || {};
  const prev = normDeviceBind(bind[name]);
  const removed = prev.devices.filter((d) => (code && d.code === code) || (!code && kind && d.kind === kind) || (!code && !kind));
  if (!removed.length) return json({ ok: false, error: "找不到对应设备绑定" }, 404);
  const keep = prev.devices.filter((d) => !removed.some((r) => r.code === d.code));
  if (keep.length) bind[name] = { devices: keep, changes: prev.changes }; else delete bind[name];
  await env.BANS.put("deviceBind", JSON.stringify(bind));
  const secrets = await loadDeviceSecrets(env);
  let secRemoved = 0;
  for (const k of Object.keys(secrets)) {
    const r = secrets[k] || {};
    if (String(r.name || "").toLowerCase() !== name) continue;
    if (removed.some((d) => normHwid(r.machineCode) === d.code)) { delete secrets[k]; secRemoved++; }
  }
  if (secRemoved) await saveDeviceSecrets(env, secrets);
  return json({ ok: true, removed: removed.length, secretsRemoved: secRemoved, devices: keep });
}
async function adminDeviceSetCode(env, request) {
  const b = await request.json();
  const name = String(b.name || "").trim().toLowerCase();
  if (!name) throw new Error("需要 name");
  const newCode = normHwid(b.code);
  if (!newCode) throw new Error("新设备码格式非法（16~64 位十六进制）");
  const oldCode = b.oldCode ? normHwid(b.oldCode) : "";
  const kind = b.kind === "mobile" ? "mobile" : (b.kind === "desktop" ? "desktop" : "");
  const bind = (await env.BANS.get("deviceBind", "json")) || {};
  const prev = normDeviceBind(bind[name]);
  let slot = prev.devices.find((d) => (oldCode && d.code === oldCode) || (!oldCode && kind && d.kind === kind));
  if (!slot && !oldCode && !kind && prev.devices.length === 1) slot = prev.devices[0];
  if (!slot) return json({ ok: false, error: "找不到要修改的设备绑定" }, 404);
  for (const k of Object.keys(bind)) {
    if (k === name) continue;
    if (normDeviceBind(bind[k]).devices.some((d) => d.code === newCode)) {
      return json({ ok: false, code: "HWID_MISMATCH", error: "该设备码已绑定到其他玩家" }, 409);
    }
  }
  if (prev.devices.some((d) => d.code === newCode && d !== slot)) {
    return json({ ok: false, error: "该设备码已在该玩家的另一台设备上" }, 409);
  }
  const old = slot.code;
  slot.code = newCode; slot.kind = slot.kind || kind || "desktop"; slot.at = Date.now();
  bind[name] = { devices: prev.devices, changes: prev.changes };
  await env.BANS.put("deviceBind", JSON.stringify(bind));
  const secrets = await loadDeviceSecrets(env);
  const oldKey = name + "|" + old;
  if (secrets[oldKey]) { delete secrets[oldKey]; await saveDeviceSecrets(env, secrets); }
  return json({ ok: true, name, oldCode: old, code: newCode, kind: slot.kind, devices: prev.devices });
}

async function adminDeviceReset(env, request) {
  const b = await request.json();
  const name = String((b && b.name) || "").trim().toLowerCase();
  const machineCode = b && b.machineCode ? normHwid(b.machineCode) : "";
  if (!name && !machineCode) return json({ ok: false, error: "需要 name 或 machineCode" }, 400);
  const secrets = await loadDeviceSecrets(env);
  let removed = 0;
  for (const k of Object.keys(secrets)) {
    const r = secrets[k] || {};
    if ((machineCode && r.machineCode === machineCode) || (!machineCode && String(r.name || "").toLowerCase() === name)) {
      delete secrets[k]; removed++;
    }
  }
  if (removed) await saveDeviceSecrets(env, secrets);
  // 同步解除 deviceBind 绑定：只删 deviceSecrets 的话，30 天内换机/换码仍会被 HWID_MISMATCH/ABUSE 拦住
  let bindCleared = 0;
  try {
    const bind = (await env.BANS.get("deviceBind", "json")) || {};
    if (bind && typeof bind === "object" && !Array.isArray(bind)) {
      let changed = false;
      for (const key of Object.keys(bind)) {
        const rec = bind[key] || {};
        if ((machineCode && normHwid(rec.code) === machineCode) || (!machineCode && key.toLowerCase() === name)) {
          delete bind[key]; bindCleared++; changed = true;
        }
      }
      if (changed) await env.BANS.put("deviceBind", JSON.stringify(bind));
    }
  } catch (e) { }
  return json({ ok: true, removed, bindCleared });
}

async function adminBan(env, request) {
  const body = await request.json();
  return createBan(env, body, "控制台");
}

async function createBan(env, body, defaultBy, opts) {
  const name = String(body.name || "").trim();
  if (!name) throw new Error("玩家名必填");
  if (name.length > 24) throw new Error("玩家名过长");
  const reason = String(body.reason || "").trim().slice(0, 200) || "未填写原因";
  const by = String(body.by || "").trim().slice(0, 40) || defaultBy || "控制台";
  const mins = Number(body.durationMinutes != null ? body.durationMinutes : body.minutes);
  const now = Date.now();
  const expiresAt = mins > 0 ? now + mins * 60000 : null;
  const id = now.toString(36) + "-" + Math.random().toString(36).slice(2, 6);
  const ban = {
    id, name, nameLower: name.toLowerCase(), xuid: String(body.xuid || "").trim(),
    reason, by, createdAt: now, expiresAt, active: true,
  };
  // 服务端证据（20 分钟移动轨迹 + 周围方块快照 + 检测/性能上下文）：完整数据存单 key `ev:<id>`，
  // 封禁记录只放摘要 evidenceBrief（bans 单 key 最多 600 条，不能塞大证据）
  let ev = null;
  try { ev = normEvidence(body.evidence); } catch (eEv) { ev = null; }
  if (ev) {
    ban.evidenceBrief = evidenceBriefOf(ev);
    ban.ruleId = ev.rule || "";
    try { await env.BANS.put("ev:" + id, JSON.stringify(ev)); } catch (eEv2) { }
  } else {
    ban.evidencePending = true; // 人工封禁：等待 BDS 在踢出前抓取服务端证据并回传
  }
  // 复核队列：永久与 1 年封禁强制进入 24 小时优先人工复核；证据要求人工复核的（如 replay 单独 1 天）也入队
  const highReview = mins === 0 || mins >= 525600;
  if (highReview || (ev && ev.reviewRequired === true)) {
    ban.reviewRequired = true;
    ban.review = {
      status: "pending", createdAt: now, deadlineAt: now + 24 * 3600 * 1000,
      priority: highReview ? "high" : "normal",
      reason: highReview ? (mins === 0 ? "永久封禁" : "1 年封禁") : "证据要求人工复核",
      ruleId: (ev && ev.rule) || "",
    };
  }
  if (ev && ev.rule) { try { await recordPolicyStat(env, ev.rule, "case"); } catch (eSt) { } }
  // 同时封禁机器码（面板「同时封禁机器码」或自动封禁带 machineCode+banMachine）：按最近专用客户端的设备码封
  let machineInfo = null;
  const wantMachine = body.banMachine === true || body.hwidBan === true || body.deviceBan === true;
  if (wantMachine) {
    let code = normHwid(body.machineCode);
    if (!code) code = await resolvePlayerMachineCode(env, name, now);
    if (code) {
      ban.machineCode = code;
      machineInfo = { code, masked: code.slice(0, 4) + "…" + code.slice(-4) };
    } else {
      machineInfo = { warning: "该玩家暂无机器码记录（未运行新版专用客户端），本次仅按玩家名封禁" };
    }
  }
  const all = await loadBans(env);
  all.unshift(ban);
  await saveBans(env, all);
  if (machineInfo && machineInfo.code) {
    try {
      const hb = await addMachineBan(env, { code: machineInfo.code, banId: id, player: name, reason, by, expiresAt });
      machineInfo.banned = !!hb;
    } catch (eHw) { machineInfo.warning = "机器码写入失败：" + String((eHw && eHw.message) || eHw); }
  }
  // 在线玩家立即踢出：往 BDS 命令队列塞一条 kick（桥 5s 内轮询到就踢）；离线/之后加入由 bds-bans 包按封禁列表兜底
  try {
    const kid = "k" + now.toString(36) + "-" + Math.random().toString(36).slice(2, 6);
    await putCommand(env, {
      id: kid, type: "kick", player: name,
      reason: "[BedrockAC] 你已被封禁：" + (function () {
        if (!(/^BedrockAC\b/i.test(reason) || /自动/.test(String(by || "")) || /客户端扫描/.test(String(by || "")) || /^反作弊/.test(String(by || "")))) return reason;
        const cats = [];
        try {
          const rs = [];
          if (ev && Array.isArray(ev.evidence)) for (const e of ev.evidence) if (e && e.rule) rs.push(e.rule);
          if (ev && ev.rule) rs.push(ev.rule);
          for (const r of rs) { const c = publicRuleCategory(r); if (c && cats.indexOf(c) < 0) cats.push(c); }
        } catch (eC) { }
        return "检测到违规行为" + (cats.length ? "（" + cats.slice(0, 2).join("、") + "）" : "");
      })() + (expiresAt ? "，解封时间 " + fmtBeijing(expiresAt) + "（北京时间）" : "，永久封禁"),
      minutes: 0, createdAt: now, done: false, doneAt: 0,
      banId: id, by, manualReason: reason, captureEvidence: !ev,
    });
  } catch (e) { }
  if (!opts || opts.notify !== false) {
    await qqNotify(env, `【封禁】玩家 ${ban.name}｜原因：${reason}｜时长：${expiresAt ? "至 " + fmtBeijing(expiresAt) + "（北京时间）" : "永久"}｜操作者：${by}｜记录 ${id}`);
  }
  return json({ ok: true, id, ban, machineBan: machineInfo || undefined });
}

async function doUnban(env, body) {
  const id = String(body.id || "");
  const now = Date.now();
  const all = await loadBans(env);
  let target = id ? all.find((b) => b.id === id) : null;
  if (!target && body.name) {
    target = all.find((b) => b.nameLower === String(body.name).toLowerCase() && stateOf(b, now) === "active");
  }
  if (!target) throw new Error("找不到生效中的封禁记录");
  target.active = false;
  target.unbanAt = now;
  target.unbanBy = String(body.by || "控制台");
  await saveBans(env, all);
  try { await revokeMachineBan(env, target.id, target.machineCode); } catch (eRev) { }
  await qqNotify(env, `【解封】玩家 ${target.name}（记录 ${target.id}，操作者 ${target.unbanBy}）`);
  return target;
}

async function adminUnban(env, request) {
  const target = await doUnban(env, await request.json());
  return json({ ok: true, id: target.id, name: target.name });
}

/** 删除某条记录（任何状态都可删；生效中的删掉即不再生效）。写 del:<id> 墓碑供旧数据迁移判断。 */
async function doDelete(env, body) {
  const id = String(body.id || "");
  if (!id) throw new Error("缺少记录 id");
  const all = await loadBans(env);
  const idx = all.findIndex((b) => b.id === id);
  if (idx < 0) throw new Error("找不到该记录");
  const removed = all.splice(idx, 1)[0];
  await saveBans(env, all);
  try { await revokeMachineBan(env, id, removed && removed.machineCode); } catch (eRev) { }
  try { await env.BANS.put("del:" + id, String(Date.now())); } catch (e) { }
  try { if (typeof env.BANS.delete === "function") { await env.BANS.delete("ev:" + id); await env.BANS.delete("evVid:" + id); } } catch (eEvD) { }
  await qqNotify(env, `【删除记录】玩家 ${removed.name}（记录 ${id}）`);
  return removed;
}

async function adminDelete(env, request) {
  const removed = await doDelete(env, await request.json());
  return json({ ok: true, id: removed.id, name: removed.name });
}

/** 保存「梯度处罚」配置：body = { rules: [{ id, weight, action, banMinutes }] }，存单个 KV key `punish`（不 list）。 */
async function adminSavePunish(env, request) {
  const body = await request.json();
  const list = Array.isArray(body.rules) ? body.rules : [];
  const known = new Set(RULE_CATALOG.map((r) => r.id));
  const clean = [];
  for (const r of list) {
    const id = String((r && r.id) || "");
    if (!known.has(id)) throw new Error("未知规则: " + id);
    const weight = Math.max(0, Math.min(100, Math.round(Number(r.weight))));
    if (!Number.isFinite(weight)) throw new Error("分值非法: " + id);
    const action = String((r && r.action) || "auto");
    if (!PUNISH_ACTIONS.includes(action)) throw new Error("处罚动作非法: " + id + " -> " + action);
    let banMinutes = 60;
    if (r.banMinutes != null) {
      banMinutes = Math.round(Number(r.banMinutes));
      if (!Number.isFinite(banMinutes)) throw new Error("封禁分钟非法: " + id);
      banMinutes = Math.max(0, Math.min(525600, banMinutes));
    }
    clean.push({ id, weight, action, banMinutes });
  }
  const updatedAt = Date.now();
  await env.BANS.put("punish", JSON.stringify({ rules: clean, updatedAt }));
  const p = await loadPunish(env);
  return json({ ok: true, rules: p.rules, updatedAt });
}

// ── 申诉工单（KV 单 key `appeals` JSON 数组；不 list）────────────────────────────────
async function loadAppeals(env) {
  const raw = await env.BANS.get("appeals", "json");
  return Array.isArray(raw) ? raw : [];
}

async function saveAppeals(env, list) {
  await env.BANS.put("appeals", JSON.stringify(list.slice(-300)));
}

async function createAppeal(env, request) {
  const body = await request.json();
  const banId = String((body && body.banId) || "").trim();
  if (!banId) throw new Error("缺少封禁记录 id");
  const text = String((body && body.appealText) || "").trim();
  if (text.length < 5) throw new Error("申诉内容至少 5 个字");
  if (text.length > 500) throw new Error("申诉内容过长（最多 500 字）");
  const contact = String((body && body.contact) || "").trim().slice(0, 64);
  const all = await loadBans(env);
  const ban = all.find((b) => b.id === banId);
  if (!ban) throw new Error("封禁记录不存在");
  const now = Date.now();
  const st = stateOf(ban, now);
  if (st === "unbanned") throw new Error("该封禁已解封，无法提交工单");
  if (st === "expired") throw new Error("该封禁已过期，无法提交工单");
  const player = String((body && body.player) || "").trim();
  const expect = String(ban.nameLower || ban.name || "").toLowerCase();
  if (!player || player.toLowerCase() !== expect) throw new Error("玩家名与封禁记录不一致");
  const appeals = await loadAppeals(env);
  const dup = appeals.some((a) => a && a.banId === banId && (a.status || "open") === "open" && now - (a.createdAt || 0) < 24 * 3600 * 1000);
  if (dup) throw new Error("该封禁已有待处理工单，请等待管理员处理");
  // 限流：IP 10 分钟最多 3 次、玩家名 10 分钟最多 2 次（KV 单 key appealRate，不 list）
  const nowR = now;
  const ip = String(request.headers.get("cf-connecting-ip") || request.headers.get("x-forwarded-for") || "unknown").split(",")[0].trim().slice(0, 64);
  const pnameR = String((body && (body.player || body.name)) || "").trim().toLowerCase().slice(0, 24);
  try {
    const rl = (await env.BANS.get("appealRate", "json")) || {};
    const prune = (arr) => (Array.isArray(arr) ? arr.filter((t) => nowR - Number(t) < 10 * 60 * 1000) : []);
    const nameKey = pnameR ? "n:" + pnameR : "";
    // 仅当 CDN 提供了客户端 IP（Cloudflare 必带 CF-Connecting-IP）才做 IP 维度限流；本地无头直连测试跳过 IP 维度
    const ipKey = ip && ip !== "unknown" ? "ip:" + ip : "";
    if (ipKey) {
      rl[ipKey] = prune(rl[ipKey]);
      if (rl[ipKey].length >= 3) return json({ ok: false, error: "提交过于频繁：同一 IP 10 分钟内最多 3 次申诉" }, 429);
    }
    if (nameKey) {
      rl[nameKey] = prune(rl[nameKey]);
      if (rl[nameKey].length >= 2) return json({ ok: false, error: "提交过于频繁：同一玩家 10 分钟内最多 2 次申诉" }, 429);
    }
    if (ipKey) rl[ipKey].push(nowR);
    if (nameKey) rl[nameKey].push(nowR);
    for (const k of Object.keys(rl)) { if (Array.isArray(rl[k])) rl[k] = prune(rl[k]); if (!rl[k].length) delete rl[k]; }
    await env.BANS.put("appealRate", JSON.stringify(rl));
  } catch (eRl) { }
  const id = "ap" + now.toString(36) + "-" + Math.random().toString(36).slice(2, 6);
  // 工单自动携带封禁时的服务端证据摘要（完整证据用 /api/admin/evidence?banId= 按需读取，不把大对象塞进 appeals）
  const eb = ban.evidenceBrief || null;
  appeals.push({ id, banId, player: ban.name, banReason: ban.reason, appealText: text, contact, createdAt: now, status: "open",
    evidenceBrief: eb, hasEvidence: !!eb });
  await saveAppeals(env, appeals);
  await qqNotify(env, `【新申诉工单】玩家 ${ban.name}（封禁记录 ${banId}）\n封禁原因：${ban.reason}\n申诉内容：${text}\n联系方式：${contact || "未填"}\n工单 ${id}｜可用 /处理工单 ${id} 或 /删除工单 ${id}`);
  return json({ ok: true, id });
}

function appealEffectiveStatus(a, ban, now) {
  const base = a.status || "open";
  if (base !== "open") return base; // handled
  if (!ban) return "invalid_missing";
  const st = stateOf(ban, now);
  if (st === "active") return "open";
  return st === "expired" ? "invalid_expired" : "invalid_unbanned";
}

async function adminAppeals(env, url) {
  const now = Date.now();
  const bans = await loadBans(env);
  const byId = new Map(bans.map((b) => [b.id, b]));
  const appeals = await loadAppeals(env);
  const items = appeals.slice()
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    .map((a) => {
      const ban = byId.get(a.banId);
      const eff = appealEffectiveStatus(a, ban, now);
      const eb = a.evidenceBrief || (ban && ban.evidenceBrief) || null;
      return { ...a, banState: ban ? stateOf(ban, now) : "missing", effectiveStatus: eff, valid: eff === "open",
        evidenceBrief: eb, hasEvidence: !!eb };
    });
  let pending = 0, invalid = 0, handled = 0;
  for (const a of items) {
    if (a.effectiveStatus === "open") pending++;
    else if (a.effectiveStatus.startsWith("invalid_")) invalid++;
    else handled++;
  }
  const q = (url.searchParams.get("q") || "").trim().toLowerCase();
  const shown = q ? items.filter((a) => String(a.player || "").toLowerCase().includes(q) || String(a.appealText || "").toLowerCase().includes(q)) : items;
  return json({ items: shown.slice(0, 200), summary: { total: pending + invalid, pending, invalid, handled }, now });
}

async function doAppealAction(env, body) {
  const id = String((body && body.id) || "");
  const action = String((body && body.action) || "");
  const by = String((body && body.by) || "控制台").slice(0, 40);
  const appeals = await loadAppeals(env);
  const idx = appeals.findIndex((a) => a && a.id === id);
  if (idx < 0) throw new Error("找不到该工单");
  let unban = null, downgraded = null;
  if (action === "handle") {
    appeals[idx].status = "handled";
    appeals[idx].handledAt = Date.now();
    appeals[idx].handledBy = by;
  } else if (action === "delete") {
    appeals.splice(idx, 1);
  } else if (action === "approve") {
    // 申诉通过：自动解封并关闭工单；累计该规则申诉通过次数（7 天≥3 次自动降级默认处罚）
    const banId = String(appeals[idx].banId || "");
    const a = appeals[idx];
    const all = await loadBans(env);
    const target = all.find((b) => b && b.id === banId);
    if (target && stateOf(target, Date.now()) === "active") {
      target.active = false;
      target.unbanAt = Date.now();
      target.unbanBy = by;
      await saveBans(env, all);
      try { await revokeMachineBan(env, target.id, target.machineCode); } catch (eRev) { }
      unban = { id: target.id, name: target.name };
      await qqNotify(env, `【申诉通过·解封】玩家 ${target.name}（记录 ${target.id}，操作者 ${by}）`);
    }
    a.status = "approved";
    a.handledAt = Date.now();
    a.handledBy = by;
    a.autoUnban = !!unban;
    const rule = String((a.evidenceBrief && a.evidenceBrief.rule) || (target && target.ruleId) || (target && target.evidenceBrief && target.evidenceBrief.rule) || "").trim();
    if (rule) {
      await recordPolicyStat(env, rule, "appeal_passed");
      downgraded = await maybeAutoDowngrade(env, rule);
    }
  } else {
    throw new Error("未知操作: " + action);
  }
  await saveAppeals(env, appeals);
  return { id, action, unban, downgraded };
}

async function adminAppealAction(env, request) {
  const r = await doAppealAction(env, await request.json());
  return json({ ok: true, id: r.id, action: r.action, unban: r.unban || null, downgraded: r.downgraded || null });
}

// ════════════════════════════════════════════════════════════════════════════
// QQ 连接器（OneBot v11 兼容通道）
//   启用条件：Worker secret `QQ_TOKEN` 非空（未配置时下面所有入口返回 403，对公开部署零影响）
//   入站：POST /api/qq/event  —— NapCat/Lagrange/go-cqhttp 上报，或本机 qq-bot-bridge.mjs 转发
//   出站：GET /api/qq/outbox 拉取 → 发送 → POST /api/qq/outbox/ack
//   存储：单 key（qqout 出站队列 / qqadmins 已绑定管理员 / qqnotify 通知群），绝不 list
// ════════════════════════════════════════════════════════════════════════════
const QQ_MAX_OUT = 120;

function qqEnabled(env) { return !!(env && env.QQ_TOKEN); }

function qqAuth(request, env) {
  if (!qqEnabled(env)) return false;
  const url = new URL(request.url);
  const h = request.headers;
  const bearer = String(h.get("authorization") || "").replace(/^Bearer\s+/i, "");
  for (const t of [h.get("x-qq-token") || "", bearer, url.searchParams.get("access_token") || ""]) {
    if (t && safeEq(String(t), String(env.QQ_TOKEN))) return true;
  }
  return false;
}

async function kvArr(env, key) {
  const raw = await env.BANS.get(key, "json");
  return Array.isArray(raw) ? raw : [];
}

async function kvPut(env, key, val) {
  await env.BANS.put(key, JSON.stringify(val));
}

function qqTargetOk(t){ return /^(?:(?:group|private):\d{5,20}|official_(?:group|user):[A-Za-z0-9_-]{6,80})$/.test(String(t || "")); }

async function qqEnqueue(env, target, message) {
  if (!qqEnabled(env) || !qqTargetOk(target) || !message) return false;
  const out = await kvArr(env, "qqout");
  out.push({
    id: "q" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 6),
    target: String(target),
    message: String(message).slice(0, 2000),
    createdAt: Date.now(),
  });
  await kvPut(env, "qqout", out.slice(-QQ_MAX_OUT));
  return true;
}

async function qqNotifyTargets(env) {
  const set = new Set();
  for (const t of String(env.QQ_NOTIFY || "").split(",")) {
    const x = t.trim();
    if (qqTargetOk(x)) set.add(x);
  }
  for (const t of await kvArr(env, "qqnotify")) if (qqTargetOk(t)) set.add(String(t));
  for (const t of await kvArr(env, "qqadmingroups")) if (qqTargetOk(t)) set.add(String(t));
  // 群通知之外，始终同步私聊已绑定管理员（官方 openid / OneBot QQ 号）；不再因为设了通知群就不私聊
  for (const q of await kvArr(env, "qqadmins")) {
    const s = String(q);
    if (/^\d{5,15}$/.test(s)) set.add("private:" + s);
    else if (s.startsWith("official:")) set.add("official_user:" + s.slice("official:".length));
  }
  return [...set];
}

/** 单目标投递：official_* 走 QQ 官方 API 直发（纯 CF）；group/private 走 OneBot 出站队列 */
async function qqDeliver(env, target, text) {
  const t = String(target || "");
  if (!t || !text) return false;
  if (t.startsWith("official_")) {
    if (!qqOfficialEnabled(env)) return false;
    const type = t.startsWith("official_group:") ? "group" : "user";
    const openid = t.slice(t.indexOf(":") + 1);
    let any = false;
    for (const chunk of qqSplit(text, 1000)) any = (await qqOfficialSend(env, type, openid, chunk)) || any;
    return any;
  }
  if (!qqEnabled(env)) return false;
  let any = false;
  for (const chunk of qqSplit(text)) any = (await qqEnqueue(env, t, chunk)) || any;
  return any;
}

/** 主动推送（封禁/解封/删除/申诉/启动）：官方机器人与 OneBot 两种通道按目标自动分流 */
async function qqNotify(env, text) {
  if ((!qqEnabled(env) && !qqOfficialEnabled(env)) || !text) return;
  const targets = await qqNotifyTargets(env);
  for (const t of targets) await qqDeliver(env, t, text);
}

function qqUnescape(s) {
  return String(s || "")
    .replace(/&#91;/g, "[").replace(/&#93;/g, "]")
    .replace(/&#44;/g, ",").replace(/&amp;/g, "&");
}

/** 取纯文本：数组分段取 text；CQ 码字符串剥掉 [CQ:...] 再反转义 */
function qqText(message) {
  if (Array.isArray(message)) {
    return message.map((seg) => (seg && seg.type === "text" && seg.data && typeof seg.data.text === "string") ? seg.data.text : "").join("");
  }
  if (typeof message === "string") return qqUnescape(message.replace(/\[CQ:[^\]]*\]/g, ""));
  return "";
}

/** 时长：60=60分钟；2h/2小时；7d/7天；永久/perm/0=永久；无法解析返回 null（当原因用） */
function qqParseMinutes(tok) {
  const s = String(tok || "").trim().toLowerCase();
  if (!s) return null;
  if (["永久", "永封", "perm", "permanent", "0"].includes(s)) return { minutes: 0 };
  const m = /^(\d+)(m|min|分钟|h|小时|d|天)?$/.exec(s);
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isFinite(n)) return null;
  const u = m[2] || "m";
  const mult = (u === "h" || u === "小时") ? 60 : (u === "d" || u === "天") ? 1440 : 1;
  return { minutes: Math.round(n * mult) };
}

function qqSplit(text, max = 1100) {
  const s = String(text || "").replace(/\r\n/g, "\n");
  if (s.length <= max) return s ? [s] : [];
  const out = [];
  let cur = "";
  for (const line of s.split("\n")) {
    let l = line;
    while (l.length > max) {
      if (cur) { out.push(cur); cur = ""; }
      out.push(l.slice(0, max));
      l = l.slice(max);
    }
    if ((cur + "\n" + l).length > max) { if (cur) out.push(cur); cur = l; }
    else cur = cur ? cur + "\n" + l : l;
  }
  if (cur) out.push(cur);
  return out;
}

const QQ_STATE_CN = { active: "生效中", expired: "已过期", unbanned: "已解封" };

async function qqIsAdmin(env, userId) {
  const u = String(userId || "");
  if (!/^\d{5,15}$/.test(u)) return false;
  if (String(env.QQ_ADMINS || "").split(",").map((s) => s.trim()).includes(u)) return true;
  return (await kvArr(env, "qqadmins")).map(String).includes(u);
}

const QQ_HELP = [
  "📋 BedrockAC QQ 机器人命令（管理员）",
  "提示：发送「—」打开操作菜单，回复数字即可执行；群内可 @机器人 发指令。",
  "",
  "【查询】",
  "/监控 — 服务器状态（在线/玩家/TPS/客户端/封禁）",
  "/状态 — 封禁 / 工单 / 反作弊心跳概况",
  "/查 <玩家> — 该玩家的生效封禁与历史记录",
  "/记录 [玩家] [条数] — 最近封禁记录",
  "/工单 — 待处理申诉工单",
  "/复核 [维持|解封|降级|改规则|误报 <id> [分钟|规则]] — 复核队列/操作",
  "",
  "【操作】",
  "/封禁 <玩家> [时长] [原因] — 60=60分钟 / 2h / 7d / 永久（默认永久）",
  "/解封 <玩家|记录id>",
  "/踢出 <玩家> [原因] — 仅踢出，不封禁",
  "/自检 <玩家> — 以反作弊名义踢出（不受 OP/fzbop 豁免）",
  "/通过 <工单id> — 申诉通过：自动解封 + 关闭工单",
  "/处理工单 <id> · /删除工单 <id> · /删除记录 <id>",
  "/公告 <内容> — 发到通知群并同步私聊管理员",
  "",
  "【群与通知（三级）】",
  "/群列表 — 已记录群及角色：管理员群 / 通知群 / 已进入群（无权限）",
  "/管理员群 <序号|群号|关> — 设为管理员群：群内 @机器人 可发指令控制（权限最高，同时收通知）",
  "/通知群 <序号|群号|关> — 设为通知群：只收所有通知，不能执行指令",
  "/取消授权 <序号|关>（= /普通群）— 退回已进入群：无任何权限，机器人在群内不做任何操作",
  "/绑定 <管理密钥> — 仅私聊，把当前 QQ 绑定为管理员",
].join("\n");

const QQ_ALIASES = {
  "帮助": "help", "help": "help", "h": "help", "?": "help",
  "菜单": "menu", "操作台": "menu", "menu": "menu",
  "状态": "status", "status": "status",
  "监控": "monitor", "服务器状态": "monitor", "monitor": "monitor", "statusmonitor": "monitor",
  "查": "query", "查询": "query", "玩家": "query", "query": "query", "info": "query",
  "封禁": "ban", "ban": "ban",
  "解封": "unban", "unban": "unban",
  "踢出": "kick", "踢": "kick", "kick": "kick",
  "自检": "selftest", "selftest": "selftest", "selfcheck": "selftest",
  "记录": "bans", "封禁列表": "bans", "bans": "bans", "list": "bans",
  "工单": "appeals", "申诉": "appeals", "appeals": "appeals",
  "复核": "review", "review": "review",
  "通过": "approve", "申诉通过": "approve", "approve": "approve",
  "处理工单": "handle", "处理": "handle", "handle": "handle",
  "删除工单": "delappeal", "delappeal": "delappeal",
  "删除记录": "del", "删除": "del", "del": "del",
  "公告": "announce", "广播": "announce", "announce": "announce",
  "管理员群": "admingroup", "admingroup": "admingroup",
  "通知群": "notifygroup", "notifygroup": "notifygroup",
  "授权群": "admingroup", "授权": "admingroup",
  "取消授权": "unauthorize", "撤权": "unauthorize", "unauthorize": "unauthorize",
  "普通群": "unauthorize", "已进入群": "unauthorize",
  "群列表": "groups", "groups": "groups",
};

// ── QQ 管家式操作菜单（回复数字执行；带参数的会追问下一步输入，状态存 qqpend:<key> 单 key，90 秒有效）──
const QQ_PUBLIC_GROUP_CMDS = new Set(["help", "menu", "status", "monitor", "bans", "query"]);
const QQ_MENU = [
  { key: "1", label: "服务器状态", cmd: "monitor", args: "", desc: "在线状态 / 在线玩家 / TPS / 客户端 / 封禁", need: false, example: "" },
  { key: "2", label: "封禁概况", cmd: "status", args: "", desc: "封禁 / 工单 / 反作弊心跳概况", need: false, example: "" },
  { key: "3", label: "查询玩家", cmd: "query", args: "<玩家名>", desc: "查该玩家的生效封禁与历史记录", need: true, example: "Steve" },
  { key: "4", label: "封禁玩家", cmd: "ban", args: "<玩家> [时长] [原因]", desc: "60=60分钟 / 2h / 7d / 永久（默认永久）", need: true, example: "Steve 60 使用外挂" },
  { key: "5", label: "解封玩家", cmd: "unban", args: "<玩家|记录id>", desc: "解除生效中的封禁", need: true, example: "Steve" },
  { key: "6", label: "踢出玩家", cmd: "kick", args: "<玩家> [原因]", desc: "仅踢出，不封禁（BDS 5 秒内执行）", need: true, example: "Steve 测试踢出" },
  { key: "7", label: "最近封禁记录", cmd: "bans", args: "", desc: "查看最近 8 条封禁记录", need: false, example: "" },
  { key: "8", label: "待处理工单", cmd: "appeals", args: "", desc: "查看玩家申诉工单", need: false, example: "" },
  { key: "9", label: "复核队列", cmd: "review", args: "", desc: "查看 24 小时人工复核队列", need: false, example: "" },
  { key: "10", label: "全部命令", cmd: "help", args: "", desc: "查看完整命令列表与示例", need: false, example: "" },
];

function qqIsMenuTrigger(text) {
  const t = String(text || "").trim();
  return t === "—" || t === "–" || t === "-" || t === "－" || t === "菜单" || t === "menu";
}
function qqMenuItemsFor(ctx) {
  return (ctx && ctx.canAdmin) ? QQ_MENU : QQ_MENU.filter((m) => QQ_PUBLIC_GROUP_CMDS.has(m.cmd));
}
function qqMenuText(ctx) {
  const items = qqMenuItemsFor(ctx);
  const lines = [
    "📋 BedrockAC 操作菜单",
    "发送数字选择对应操作" + (ctx && ctx.isGroup && ctx.official ? "（群内请 @机器人）" : "") + "；带参数的操作会继续提示输入：",
  ];
  for (const m of items) lines.push(`${m.key}. ${m.label}${m.args ? " " + m.args : ""} — ${m.desc}`);
  lines.push("也可直接发命令：/监控 /状态 /查 Steve /封禁 Steve 60 外挂 /复核 /公告 ...");
  return lines.join("\n");
}
function qqPendKey(ctx) {
  if (ctx && ctx.pendKey) return String(ctx.pendKey).replace(/[^A-Za-z0-9_:-]/g, "").slice(0, 96);
  return "u:" + String((ctx && ctx.userId) || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 60);
}
async function qqSetPending(env, ctx, cmd) {
  try { await env.BANS.put("qqpend:" + qqPendKey(ctx), JSON.stringify({ cmd: String(cmd), at: Date.now() })); } catch (e) { }
}
async function qqTakePending(env, ctx) {
  try {
    const raw = await env.BANS.get("qqpend:" + qqPendKey(ctx), "json");
    if (!raw || !raw.cmd || Date.now() - Number(raw.at || 0) > 180000) return "";
    await env.BANS.put("qqpend:" + qqPendKey(ctx), JSON.stringify({ cmd: "", at: 0 }));
    return String(raw.cmd);
  } catch (e) { return ""; }
}
async function qqHasPending(env, ctx) {
  try {
    const raw = await env.BANS.get("qqpend:" + qqPendKey(ctx), "json");
    return !!(raw && raw.cmd && Date.now() - Number(raw.at || 0) <= 180000);
  } catch (e) { return false; }
}
async function qqMenuChoose(env, item, ctx) {
  if (item.need) {
    await qqSetPending(env, ctx, item.cmd);
    return `已选择：${item.label}\n请发送参数：${item.args}\n例如：${item.example}\n（90 秒内有效，发送「取消」退出${ctx && ctx.isGroup ? "；群内请 @机器人 回复" : ""}）`;
  }
  return await qqRunGuarded(env, item.cmd, "", ctx);
}
/** 统一命令入口（官方私聊/官方群/OneBot）：菜单触发、数字选择、待办续输、斜杠命令 */
async function qqCommandCenter(env, text, ctx) {
  const t = String(text || "").trim();
  if (!t) return qqMenuText(ctx);
  if (qqIsMenuTrigger(t)) return qqMenuText(ctx);
  if (/^\d{1,2}$/.test(t)) {
    const item = qqMenuItemsFor(ctx).find((m) => m.key === t);
    if (item) return await qqMenuChoose(env, item, ctx);
    return "没有这个菜单编号，发送「—」查看操作菜单。";
  }
  if (t === "取消" || t === "取消操作") {
    const had = await qqTakePending(env, ctx);
    return had ? "已取消当前操作。" : "当前没有等待输入的操作。";
  }
  const isCmdText = /^[/!！／]/.test(t);
  const pending = await qqTakePending(env, ctx);
  if (pending && !isCmdText) return await qqRunGuarded(env, pending, t, ctx);
  if (!isCmdText) {
    if (ctx && ctx.isGroup && ctx.official) return qqMenuText(ctx);
    return "发送「—」打开操作菜单，回复数字即可执行；或发送 /帮助 查看全部命令。";
  }
  const body = t.replace(/^[/!！／]+/, "").trim();
  const parts = body.split(/\s+/);
  const rawCmd = String(parts.shift() || "").toLowerCase();
  const cmd = QQ_ALIASES[rawCmd] || rawCmd;
  const rest = parts.join(" ");
  return await qqRunGuarded(env, cmd, rest, ctx);
}
async function qqRunGuarded(env, cmd, rest, ctx) {
  const resolved = QQ_ALIASES[String(cmd || "").toLowerCase()] || String(cmd || "");
  if (ctx && !ctx.canAdmin) {
    return "该操作需要管理员权限：请在管理员群 @机器人，或使用已绑定管理员私聊。";
  }
  try { return await qqRunCommand(env, resolved, rest, ctx || {}); }
  catch (e) { return "执行失败：" + String((e && e.message) || e); }
}

async function qqQueueKick(env, player, reason) {
  const id = "k" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 6);
  await putCommand(env, {
    id, type: "kick", player, reason: String(reason).slice(0, 120),
    minutes: 0, createdAt: Date.now(), done: false, doneAt: 0,
  });
  return id;
}

async function qqRunCommand(env, cmd, rest, ctx) {
  const args = rest ? rest.split(/\s+/).filter(Boolean) : [];
  const who = (ctx && ctx.who) || ("QQ:" + ((ctx && ctx.userId) || ""));
  if (cmd === "help") return QQ_HELP;
  if (cmd === "menu") return qqMenuText(ctx);

  if (cmd === "monitor") {
    const j = await (await publicStatus(env)).json();
    const sv = j.server || {};
    const stCN = { online: "🟢 在线", degraded: "🟡 不稳定（心跳延迟）", offline: "🔴 离线 / 反作弊桥失联", unknown: "⚪ 暂无心跳" }[sv.state] || sv.state;
    const ageCN = sv.ageMs == null ? "—" : (sv.ageMs < 60000 ? Math.max(1, Math.round(sv.ageMs / 1000)) + " 秒前" : Math.round(sv.ageMs / 60000) + " 分钟前");
    const durCN = (sec) => {
      if (sec == null) return "—";
      sec = Math.max(0, Math.floor(sec));
      const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60);
      return d > 0 ? d + " 天 " + h + " 小时" : h > 0 ? h + " 小时 " + m + " 分" : m > 0 ? m + " 分 " : sec + " 秒";
    };
    const cl = j.clients || {}, bn = j.bans || {}, ap = j.appeals || {}, ru = j.rules || {};
    const plat = Object.keys(cl.platforms || {}).map((k) => k + " " + cl.platforms[k]).join(" / ") || "无";
    return [
      "📡 服务器状态监控",
      `游戏服务器：${stCN}（最后心跳 ${ageCN}）`,
      `反作弊脚本：${sv.ver || "未知"}`,
      `在线玩家：${sv.players == null ? "—" : sv.players} 人｜TPS：${sv.tps == null ? "—" : Number(sv.tps).toFixed(1)}｜运行时长：${durCN(sv.uptimeSec)}`,
      `专用客户端在线：${cl.online || 0} 个（${plat}）`,
      `封禁：生效 ${bn.active || 0}（永久 ${bn.permanent || 0} / 临时 ${bn.temporary || 0}）· 历史 ${bn.total || 0} 条`,
      `申诉：待处理 ${ap.open || 0} 条 · 梯度处罚规则 ${ru.count || 0} 条`,
    ].join("\n");
  }

  if (cmd === "query") {
    const rawKey = args.join(" ").trim();
    if (!rawKey) return "用法：/查 <玩家名>";
    const key = rawKey.toLowerCase();
    const all = await loadBans(env);
    const now = Date.now();
    const rows = all.filter((b) => String(b.name || "").toLowerCase().includes(key));
    if (!rows.length) return `未找到玩家「${rawKey}」的封禁记录`;
    const exact = rows.filter((b) => String(b.name || "").toLowerCase() === key);
    const list = exact.length ? exact : rows;
    const active = list.filter((b) => stateOf(b, now) === "active");
    const lines = [`玩家 ${list[0].name}：生效封禁 ${active.length} 条 / 历史 ${list.length} 条`];
    for (const b of list.slice(0, 6)) {
      const st = QQ_STATE_CN[stateOf(b, now)] || stateOf(b, now);
      const exp = b.expiresAt ? "至 " + fmtBeijing(b.expiresAt) : "永久";
      lines.push(`${b.id}｜${st}｜${String(b.reason || "").slice(0, 50)}｜${exp}｜${fmtBeijing(b.createdAt)}`);
    }
    if (list.length > 6) lines.push(`…还有 ${list.length - 6} 条，用 /记录 ${rawKey} 10 查看`);
    if (active.length) lines.push("可申诉（生效中）：玩家在封禁列表点「申诉」，或管理员 /工单 查看工单");
    return lines.join("\n");
  }

  if (cmd === "review") {
    const ACT = { "维持": "maintain", "maintain": "maintain", "解封": "unban", "unban": "unban", "降级": "downgrade", "downgrade": "downgrade", "改规则": "change_rule", "规则": "change_rule", "change_rule": "change_rule", "误报": "false_positive", "false_positive": "false_positive" };
    if (args.length >= 2 && ACT[args[0]]) {
      const action = ACT[args[0]], id = args[1];
      const body = { id, action, by: who };
      if (action === "downgrade") {
        const mins = Number(args[2]);
        if (!(mins > 0)) return "降级需要分钟数：/复核 降级 <记录id> <分钟>（如 1440=1天）";
        body.minutes = mins;
      }
      if (action === "change_rule") {
        if (!args[2]) return "改规则需要规则 id：/复核 改规则 <记录id> <规则id>";
        body.rule = args[2];
      }
      const j = await (await adminReviewAction(env, { json: async () => body })).json();
      const cn = { maintain: "已维持原封禁", unban: "已解封", downgrade: "已降级为 " + body.minutes + " 分钟", change_rule: "已改判规则为 " + body.rule, false_positive: "已标记误报" }[action] || action;
      return `复核 ${id}：${cn}` + (j.downgraded ? `\n规则自动降级：${j.downgraded.reason || ""}` : "");
    }
    if (args.length && !ACT[args[0]]) return "用法：/复核 [维持|解封|降级|改规则|误报 <记录id> [分钟|规则]]";
    const j = await (await adminReview(env, new URL("https://bans.example/api/admin/review"))).json();
    const sum = j.summary || {};
    if (!j.items || !j.items.length) return `复核队列：暂无待复核记录（待复核 ${sum.pending || 0} 条）`;
    const lines = [`人工复核队列：待复核 ${sum.pending || 0} 条（优先 ${sum.high || 0} / 超时 ${sum.overdue || 0}）`];
    for (const it of j.items.slice(0, 8)) {
      lines.push(`${it.id}｜${it.name}｜${it.ruleId || "-"}｜${it.review && it.review.priority === "high" ? "高优先" : "普通"}｜期限 ${it.review && it.review.deadlineAt ? fmtBeijing(it.review.deadlineAt) : "—"}${it.overdue ? "（已超时）" : ""}`);
    }
    if (j.items.length > 8) lines.push(`…还有 ${j.items.length - 8} 条，用面板「复核队列」查看`);
    lines.push("操作：/复核 维持|解封|降级|改规则|误报 <记录id> [分钟|规则]");
    return lines.join("\n");
  }

  if (cmd === "approve") {
    if (!args[0]) return "用法：/通过 <工单id>（申诉通过：自动解封 + 关闭工单）";
    const r = await doAppealAction(env, { id: args[0], action: "approve", by: who });
    return `工单 ${r.id} 已通过并关闭` + (r.unban ? `，已解封玩家 ${r.unban.name}（记录 ${r.unban.id}）` : "（对应封禁已不在生效中）") +
      (r.downgraded ? `\n规则自动降级：${r.downgraded.reason || ""}` : "");
  }

  if (cmd === "announce") {
    const msg = String(rest || "").trim();
    if (!msg) return "用法：/公告 <内容>";
    await qqNotify(env, `【公告】${msg}`);
    return "已发送公告（管理员群/通知群 + 私聊已绑定管理员）。";
  }

  if (cmd === "status") {
    const bans = await loadBans(env);
    const now = Date.now();
    const active = bans.filter((b) => stateOf(b, now) === "active").length;
    const appeals = await loadAppeals(env);
    const byId = new Map(bans.map((b) => [b.id, b]));
    let pending = 0, invalid = 0;
    for (const a of appeals) {
      const eff = appealEffectiveStatus(a || {}, byId.get(a && a.banId), now);
      if (eff === "open") pending++;
      else if (eff.startsWith("invalid_")) invalid++;
    }
    const lines = [
      "BedrockAC 状态",
      `生效封禁：${active} 条 / 总记录：${bans.length} 条`,
      `申诉工单：待处理 ${pending} 条，无效（已解封/已过期）${invalid} 条`,
    ];
    const modes = [];
    if (qqOfficialEnabled(env)) modes.push("QQ 官方机器人（Webhook，纯 CF 运行）");
    if (qqEnabled(env)) modes.push("OneBot 出站队列");
    if (modes.length) lines.push("QQ 通道：" + modes.join(" + "));
    const cool = await env.BANS.get("beacon:ac", "json");
    if (cool) lines.push(`反作弊心跳：${cool.ver || "?"}｜${cool.note || ""}｜${fmtBeijing(cool.time)}（北京时间）`);
    const lastErr = await env.BANS.get("qqlasterr", "json");
    if (lastErr && lastErr.at && now - lastErr.at < 3600 * 1000) lines.push(`QQ 最近错误：${lastErr.msg}（${fmtBeijing(lastErr.at)}）`);
    return lines.join("\n");
  }

  if (cmd === "ban") {
    const name = args[0];
    if (!name) return "用法：/封禁 <玩家> [时长] [原因]\n例：/封禁 Steve 60 使用外挂  /  /封禁 Steve 永久 飞行";
    let minutes = 0, reasonStart = 1;
    if (args.length > 1) {
      const p = qqParseMinutes(args[1]);
      if (p) { minutes = p.minutes; reasonStart = 2; }
    }
    const reason = args.slice(reasonStart).join(" ") || "未填写原因";
    const r = await createBan(env, { name, reason, durationMinutes: minutes, by: who }, "QQ", { notify: false });
    const j = await r.json();
    const exp = j.ban.expiresAt ? "至 " + fmtBeijing(j.ban.expiresAt) + "（北京时间）" : "永久";
    return `已封禁 ${j.ban.name}：${reason}（${minutes > 0 ? minutes + " 分钟，" + exp : "永久"}；记录 ${j.id}）`;
  }

  if (cmd === "unban") {
    if (!args[0]) return "用法：/解封 <玩家|记录id>";
    const t = await doUnban(env, { id: /^[a-z0-9]+-[a-z0-9]+$/i.test(args[0]) ? args[0] : "", name: args[0], by: who });
    return `已解封 ${t.name}（记录 ${t.id}）`;
  }

  if (cmd === "kick") {
    if (!args[0]) return "用法：/踢出 <玩家> [原因]";
    const reason = args.slice(1).join(" ") || "管理员踢出（QQ）";
    const id = await qqQueueKick(env, args[0], reason);
    return `已加入踢出队列：${args[0]}（原因：${reason}，命令 ${id}；BDS 桥 5 秒内执行）`;
  }

  if (cmd === "selftest") {
    if (!args[0]) return "用法：/自检 <玩家>";
    const reason = "反作弊自检：检测到异常行为";
    const id = await qqQueueKick(env, args[0], reason);
    return `已对 ${args[0]} 发起反作弊自检踢出（命令 ${id}；自检不受 OP/fzbop 豁免）`;
  }

  if (cmd === "bans") {
    let filter = "", limit = 8;
    for (const a of args) {
      if (/^\d{1,3}$/.test(a)) limit = Math.min(15, Math.max(1, Number(a)));
      else if (!filter) filter = a.toLowerCase();
    }
    const all = await loadBans(env);
    const now = Date.now();
    const rows = all.filter((b) => !filter || String(b.name || "").toLowerCase().includes(filter)).slice(0, limit);
    if (!rows.length) return "没有匹配的封禁记录" + (filter ? `（${filter}）` : "");
    return ["最近封禁记录：", ...rows.map((b) => {
      const st = QQ_STATE_CN[stateOf(b, now)] || stateOf(b, now);
      const exp = b.expiresAt ? "至 " + fmtBeijing(b.expiresAt) : "永久";
      return `${b.id}｜${b.name}｜${st}｜${String(b.reason || "").slice(0, 40)}｜${exp}｜${fmtBeijing(b.createdAt)}`;
    })].join("\n");
  }

  if (cmd === "appeals") {
    const now = Date.now();
    const bans = await loadBans(env);
    const byId = new Map(bans.map((b) => [b.id, b]));
    const appeals = await loadAppeals(env);
    const rows = appeals.map((a) => ({ a, eff: appealEffectiveStatus(a || {}, byId.get(a && a.banId), now) }))
      .sort((x, y) => (y.a.createdAt || 0) - (x.a.createdAt || 0));
    const pending = rows.filter((r) => r.eff === "open");
    const invalid = rows.filter((r) => r.eff.startsWith("invalid_"));
    if (!rows.length) return "当前没有申诉工单";
    const lines = [`工单：待处理 ${pending.length} 条，无效（已解封/已过期/记录不存在）${invalid.length} 条`];
    for (const { a } of pending.slice(0, 10)) {
      lines.push(`${a.id}｜${a.player}｜封禁原因：${String(a.banReason || "").slice(0, 30)}｜申诉：${String(a.appealText || "").slice(0, 80)}｜联系：${a.contact || "未填"}｜${fmtBeijing(a.createdAt)}`);
    }
    if (pending.length > 10) lines.push(`…还有 ${pending.length - 10} 条待处理，用面板查看`);
    if (pending.length) lines.push("处理：/处理工单 <id>  删除：/删除工单 <id>");
    return lines.join("\n");
  }

  if (cmd === "handle" || cmd === "delappeal") {
    if (!args[0]) return `用法：/${cmd === "handle" ? "处理工单" : "删除工单"} <工单id>`;
    await doAppealAction(env, { id: args[0], action: cmd === "handle" ? "handle" : "delete", by: who });
    return `工单 ${args[0]} 已${cmd === "handle" ? "标记为已处理" : "删除"}`;
  }

  if (cmd === "del") {
    if (!args[0]) return "用法：/删除记录 <记录id>";
    const removed = await doDelete(env, { id: args[0] });
    return `已删除 ${removed.name} 的记录 ${args[0]}`;
  }

  if (cmd === "groups") {
    const groups = (await kvArr(env, "qqgroups")).filter((g) => g && g.openid);
    if (!groups.length) return "还没记录到 QQ 群：先把官方机器人拉进群，在群里 @机器人 发任意一句话即可被记录（记录≠授权，默认无权限），再回来 /群列表。";
    const admin = new Set((await kvArr(env, "qqadmingroups")).map(String));
    const notify = new Set((await kvArr(env, "qqnotify")).map(String));
    return [
      "已记录的 QQ 群（三级）：",
      ...groups.slice(0, 10).map((g, i) => {
        const t = "official_group:" + g.openid;
        const role = admin.has(t) ? "管理员群（可指令控制 + 收通知）" : notify.has(t) ? "通知群（只收通知，不能控制）" : "已进入群（无权限，群内无任何操作）";
        return `${i + 1}. …${String(g.openid).slice(-8)}｜${role}｜最近 ${fmtBeijing(g.at)}`;
      }),
      "/管理员群 <序号> 设为管理员群；/通知群 <序号> 设为通知群；/取消授权 <序号|关> 退回已进入群（无权限）。",
    ].join("\n");
  }

  if (cmd === "unauthorize") {
    const notify = (await kvArr(env, "qqnotify")).map(String);
    const admin = (await kvArr(env, "qqadmingroups")).map(String);
    const groups = (await kvArr(env, "qqgroups")).filter((g) => g && g.openid);
    const all = new Set([...notify, ...admin]);
    let target = "";
    if (args[0] && !["关", "off", "0", "清空", "clear", "全部"].includes(args[0].toLowerCase())) {
      if (/^\d{1,3}$/.test(args[0])) { const g = groups[Number(args[0]) - 1]; if (g) target = "official_group:" + g.openid; }
      else if (/^[A-Za-z0-9_-]{8,80}$/.test(args[0])) target = "official_group:" + args[0];
      else if (/^\d{5,15}$/.test(args[0])) target = "group:" + args[0];
    }
    if (target) {
      if (!all.has(target)) return "该群当前是已进入群（无权限），无需取消。";
      await kvPut(env, "qqnotify", notify.filter((x) => x !== target));
      await kvPut(env, "qqadmingroups", admin.filter((x) => x !== target));
      return `已退回已进入群：…${target.slice(-8).replace(/^[^:]*:/, "")}（无任何权限：机器人不在该群做任何操作，也不发通知）。`;
    }
    if (!all.size) return "当前没有管理员群/通知群（所有已进入群均无权限）。";
    await kvPut(env, "qqnotify", []);
    await kvPut(env, "qqadmingroups", []);
    return "已清除全部群权限：所有群退回已进入群（无权限，机器人不再在群内做任何操作/发通知；管理员私聊仍保留）。";
  }

  if (cmd === "notifygroup" || cmd === "admingroup") {
    const isAdminRole = cmd === "admingroup";
    const notify = (await kvArr(env, "qqnotify")).map(String);
    const admin = (await kvArr(env, "qqadmingroups")).map(String);
    const cur = isAdminRole ? admin : notify;
    const roleName = isAdminRole ? "管理员群" : "通知群";
    if (!args[0]) {
      if (cur.length) return "当前" + roleName + "：" + cur.map((t) => String(t).replace(/^official_group:/, "QQ官方群 ").replace(/^group:/, "OneBot群 ")).join("、");
      return "未设置" + roleName + "。先 /群列表 看已记录群序号，再发 /" + roleName + " <序号>";
    }
    if (["关", "off", "0", "清空", "clear"].includes(args[0].toLowerCase())) {
      if (isAdminRole) { await kvPut(env, "qqadmingroups", []); return "已清除全部管理员群（群内指令控制关闭；通知群与管理员私聊保留）。"; }
      await kvPut(env, "qqnotify", []); return "已清除全部通知群（群通知关闭；管理员私聊保留）。";
    }
    let target = "";
    if (/^\d{1,3}$/.test(args[0])) {
      const groups = (await kvArr(env, "qqgroups")).filter((g) => g && g.openid);
      const g = groups[Number(args[0]) - 1];
      if (g) target = "official_group:" + g.openid;
    } else if (/^[A-Za-z0-9_-]{8,80}$/.test(args[0])) {
      target = (ctx && ctx.official) ? "official_group:" + args[0] : "group:" + args[0];
    } else if (/^\d{5,15}$/.test(args[0])) {
      target = "group:" + args[0];
    }
    if (!target) return "找不到该群：先在目标群 @机器人 让它被记录，再 /群列表 看序号，或直接给群号（OneBot）。";
    if (isAdminRole) {
      await kvPut(env, "qqnotify", notify.filter((x) => x !== target));
      await kvPut(env, "qqadmingroups", [...new Set([...admin, target])]);
      return `已设为管理员群：…${target.slice(-8).replace(/^[^:]*:/, "")}（权限最高：群内 @机器人 可发指令控制，同时接收所有通知）。群主需开「机器人主动在群聊内发言」；退回无权限用 /取消授权 <序号>。`;
    }
    await kvPut(env, "qqadmingroups", admin.filter((x) => x !== target));
    await kvPut(env, "qqnotify", [...new Set([...notify, target])]);
    return `已设为通知群：…${target.slice(-8).replace(/^[^:]*:/, "")}（只接收所有通知，不能执行指令；如需控制请 /管理员群 <序号>）。`;
  }

  return `未知命令：${cmd}\n发送 /帮助 查看可用命令`;
}

async function qqHandleEvent(env, request) {
  let ev;
  try { ev = await request.json(); } catch (e) { throw new Error("事件 JSON 解析失败"); }
  if (!ev || ev.post_type !== "message") return json({ ok: true, ignored: true });
  const userId = String(ev.user_id || "");
  if (!/^\d{5,15}$/.test(userId)) return json({ ok: true, ignored: true });
  if (ev.self_id && String(ev.self_id) === userId) return json({ ok: true, ignored: true });
  const isGroup = ev.message_type === "group";
  const groupId = isGroup ? String(ev.group_id || "") : "";
  if (isGroup && !/^\d{5,15}$/.test(groupId)) return json({ ok: true, ignored: true });
  const text = qqText(ev.message).trim();
  const target = isGroup ? "group:" + groupId : "private:" + userId;

  // 绑定管理员：只能私聊，防止管理密钥被发到群里
  const bind = /^[/!！／](?:绑定|bind)\s+(.+)$/i.exec(text);
  if (bind) {
    if (isGroup) return json({ ok: true, ignored: true });
    if (safeEq(bind[1].trim(), String(env.ADMIN_KEY || ""))) {
      const admins = (await kvArr(env, "qqadmins")).map(String);
      if (!admins.includes(userId)) { admins.push(userId); await kvPut(env, "qqadmins", admins.slice(-20)); }
      await qqEnqueue(env, "private:" + userId, "绑定成功：你这个 QQ 已是 BedrockAC 管理员，发送「—」打开操作菜单或 /帮助 查看全部命令。");
    } else {
      await qqEnqueue(env, "private:" + userId, "绑定失败：管理密钥不对。");
    }
    return json({ ok: true });
  }
  if (!text) return json({ ok: true, ignored: true });

  if (isGroup) {
    const groupAdmin = (await kvArr(env, "qqadmingroups")).map(String).includes("group:" + groupId);
    // 通知群 / 已进入群：机器人不在群内做任何操作（不回复、不执行）
    if (!groupAdmin) return json({ ok: true, ignored: true });
  }
  const isAdmin = isGroup ? true : await qqIsAdmin(env, userId);
  const trimmed = text.trim();
  const rawBody = trimmed.replace(/^[/!！／]+/, "").trim();
  const first = rawBody.split(/\s+/)[0].toLowerCase();
  const cmd0 = QQ_ALIASES[first] || first;
  const isCmdLike = /^[/!！／]/.test(trimmed);
  const ctx = {
    userId, isGroup, groupId, target, official: false, canAdmin: isAdmin, groupTrusted: true,
    who: isGroup ? ("QQ群:" + userId) : ("QQ:" + userId),
    pendKey: isGroup ? ("g:" + groupId + ":" + userId) : ("u:" + userId),
  };

  if (!isAdmin) {
    if (!/^[/!！／]/.test(trimmed)) return json({ ok: true, ignored: true });
    await qqEnqueue(env, target, "无权限：你这个 QQ 还没绑定管理员。请私聊发送「/绑定 <ADMIN_KEY>」完成绑定。");
    return json({ ok: true, denied: true });
  }

  // 管理员（私聊/群）：只处理命令、菜单触发、菜单数字或待办续输，普通闲聊不打扰
  const pendingInput = await qqHasPending(env, ctx);
  const activeInput = isCmdLike || qqIsMenuTrigger(trimmed) || /^\d{1,2}$/.test(trimmed) || pendingInput;
  if (!activeInput) return json({ ok: true, ignored: true });
  let reply;
  try { reply = await qqCommandCenter(env, trimmed, ctx); }
  catch (e) { reply = "执行失败：" + String((e && e.message) || e); }
  for (const chunk of qqSplit(reply || "（无输出）")) await qqEnqueue(env, target, chunk);
  return json({ ok: true });
}

// ════════════════════════════════════════════════════════════════════════════
// QQ 官方机器人（纯 Cloudflare Worker 运行，无本地进程）
//   配置：secret QQ_BOT_APPID + QQ_BOT_SECRET（QQ 开放平台 q.qq.com → 开发设置）
//   回调：POST /api/qq/official?v=<ADMIN_KEY>  （v 只用于 op:13 回调地址验证，防止被当作签名预言机）
//   验签：Ed25519，seed = BotSecret 循环填充到 32 字节；验 X-Signature-Timestamp + 原始 Body
//   回复：官方 API /v2/users/{user_openid}/messages、/v2/groups/{group_openid}/messages（被动回复带 msg_id）
//   主动通知：封禁/解封/申诉/启动 → KV qqnotify 里的 official_group:*，未设群则 official_user:*（已绑定管理员）
// ════════════════════════════════════════════════════════════════════════════
function qqOfficialEnabled(env) {
  return !!(env && String(env.QQ_BOT_APPID || "").trim() && String(env.QQ_BOT_SECRET || "").trim());
}

function qqHexToBytes(hex) {
  const h = String(hex || "").trim();
  if (!h || h.length % 2 || !/^[0-9a-fA-F]+$/.test(h)) return null;
  const out = new Uint8Array(h.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(h.substr(i * 2, 2), 16);
  return out;
}

function qqBytesToHex(u8) {
  let s = "";
  for (let i = 0; i < u8.length; i++) s += u8[i].toString(16).padStart(2, "0");
  return s;
}

/** QQ 官方算法：Bot Secret 字符串循环填满 32 字节作为 Ed25519 seed */
function qqBotSeed(secret) {
  const b = new TextEncoder().encode(String(secret || ""));
  const out = new Uint8Array(32);
  if (!b.length) return out;
  for (let i = 0; i < 32; i++) out[i] = b[i % b.length];
  return out;
}

function qqOfficialKeypair(env) {
  return nacl.sign.keyPair.fromSeed(qqBotSeed(String(env.QQ_BOT_SECRET || "").trim()));
}

function qqVerifyOfficialSignature(env, ts, raw, sigHex) {
  if (!ts || !sigHex) return false;
  const sig = qqHexToBytes(sigHex);
  if (!sig || sig.length !== 64) return false;
  try {
    const kp = qqOfficialKeypair(env);
    const msg = new TextEncoder().encode(String(ts) + String(raw));
    return nacl.sign.detached.verify(msg, sig, kp.publicKey);
  } catch (e) { return false; }
}

async function qqNoteError(env, msg) {
  try { await env.BANS.put("qqlasterr", JSON.stringify({ at: Date.now(), msg: String(msg).slice(0, 300) })); } catch (e) { }
}

async function qqOfficialToken(env) {
  if (!qqOfficialEnabled(env)) return "";
  const appId = String(env.QQ_BOT_APPID || "").trim();
  const secret = String(env.QQ_BOT_SECRET || "").trim();
  const now = Date.now();
  try {
    const c = await env.BANS.get("qqtoken", "json");
    if (c && c.appId === appId && c.token && Number(c.exp) > now + 10000) return String(c.token);
  } catch (e) { }
  const url = String(env.QQ_BOT_TOKEN_URL || "https://bots.qq.com/app/getAppAccessToken");
  let j = {};
  try {
    const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ appId, clientSecret: secret }) });
    j = await r.json().catch(() => ({}));
  } catch (e) {
    await qqNoteError(env, "token 请求失败: " + ((e && e.message) || e));
    return "";
  }
  if (!j || !j.access_token) {
    await qqNoteError(env, "token 失败: " + JSON.stringify(j).slice(0, 160));
    return "";
  }
  const exp = now + (Number(j.expires_in || 7200) - 120) * 1000;
  try { await env.BANS.put("qqtoken", JSON.stringify({ appId, token: j.access_token, exp })); } catch (e) { }
  return String(j.access_token);
}

/** 调 QQ 官方发送接口；opts.msgId 存在 = 被动回复（必须带 msg_id + 递增 msg_seq）；否则主动消息 */
async function qqOfficialSend(env, type, openid, text, opts) {
  if (!qqOfficialEnabled(env) || !openid || !text) return false;
  const token = await qqOfficialToken(env);
  if (!token) return false;
  const base = String(env.QQ_BOT_API_BASE || "https://api.sgroup.qq.com").replace(/\/+$/, "");
  const url = type === "group"
    ? `${base}/v2/groups/${encodeURIComponent(openid)}/messages`
    : `${base}/v2/users/${encodeURIComponent(openid)}/messages`;
  const body = { msg_type: 0, content: String(text).slice(0, 1800) };
  if (opts && opts.msgId) {
    body.msg_id = String(opts.msgId);
    body.msg_seq = Math.max(1, Number(opts.seq) || 1);
  }
  try {
    const r = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "QQBot " + token },
      body: JSON.stringify(body),
    });
    const j = await r.json().catch(() => ({}));
    const ok = r.ok && !j.err_code && !(j.code && j.code !== 0) && !j.error;
    if (!ok) await qqNoteError(env, `发送${type === "group" ? "群" : "私聊"}消息失败: HTTP ${r.status} ${JSON.stringify(j).slice(0, 150)}`);
    return ok;
  } catch (e) {
    await qqNoteError(env, "发送消息异常: " + ((e && e.message) || e));
    return false;
  }
}

/** 记录官方群 openid（供私聊 /群列表 + /通知群 <序号> 选择）；1 小时内不重复写 KV */
async function qqRememberGroup(env, openid) {
  if (!openid) return false;
  try {
    const list = (await kvArr(env, "qqgroups")).filter((g) => g && g.openid);
    const now = Date.now();
    const i = list.findIndex((g) => String(g.openid) === String(openid));
    if (i >= 0) {
      if (now - Number(list[i].at || 0) < 3600 * 1000) return false;
      list[i].at = now;
      await kvPut(env, "qqgroups", list.slice(-20));
      return false;
    }
    list.push({ openid: String(openid), at: now });
    await kvPut(env, "qqgroups", list.slice(-20));
    return true;
  } catch (e) { return false; }
}

async function qqIsOfficialAdmin(env, openid) {
  if (!openid) return false;
  return (await kvArr(env, "qqadmins")).map(String).includes("official:" + openid);
}

function qqOfficialText(content) {
  return String(content || "").replace(/<@![^>]*>/g, "").replace(/<@[^>]*>/g, "").trim();
}

async function qqTrace(env, entry) {
  try {
    const list = await kvArr(env, "qqevents");
    list.push(entry);
    await kvPut(env, "qqevents", list.slice(-12));
  } catch (e) { }
}

async function qqOfficialDispatch(env, payload) {
  const t = String((payload && payload.t) || "");
  const d = (payload && payload.d) || {};

  if (t === "C2C_MESSAGE_CREATE") {
    const openid = String((d.author && (d.author.user_openid || d.author.id)) || "");
    if (!openid) return { t, err: "no user_openid" };
    const msgId = String(d.id || (payload && payload.id) || "");
    let sentAny = false;
    const reply = async (txt) => {
      const chunks = qqSplit(txt || "（无输出）", 900).slice(0, 4);
      let any = false;
      for (let i = 0; i < chunks.length; i++) {
        const ok = await qqOfficialSend(env, "user", openid, chunks[i], { msgId, seq: i + 1 });
        any = ok || any;
      }
      sentAny = sentAny || any;
      return any;
    };
    const text = qqOfficialText(d.content);
    const brief = `user=…${openid.slice(-6)} text=${text.slice(0, 50)}`;
    if (!text) {
      const out = "当前只支持文本命令，发送 /帮助 查看命令。";
      await reply(out);
      return { t, info: brief + " empty => sent=" + (sentAny ? 1 : 0) };
    }

    let out = "";
    // 私聊绑定管理员：/绑定 <ADMIN_KEY> → qqadmins 里存 official:<user_openid>
    const bind = /^[/!！／](?:绑定|bind)\s+(.+)$/i.exec(text);
    if (bind) {
      if (safeEq(bind[1].trim(), String(env.ADMIN_KEY || ""))) {
        const admins = (await kvArr(env, "qqadmins")).map(String);
        const key = "official:" + openid;
        if (!admins.includes(key)) {
          admins.push(key);
          await kvPut(env, "qqadmins", admins.slice(-20));
        }
        out = "绑定成功：你这个 QQ 已是 BedrockAC 管理员，发送 /帮助 查看命令。";
      } else {
        out = "绑定失败：管理密钥不对。";
      }
      await reply(out);
      return { t, info: brief + " => " + out.slice(0, 60) + " sent=" + (sentAny ? 1 : 0) };
    }

    if (!(await qqIsOfficialAdmin(env, openid))) {
      out = "无权限：你这个 QQ 还没绑定管理员。请发送「/绑定 <ADMIN_KEY>」完成绑定。";
      await reply(out);
      return { t, info: brief + " => 未绑定提示 sent=" + (sentAny ? 1 : 0) };
    }

    const ctx = {
      userId: openid, official: true, isGroup: false, target: "official_user:" + openid,
      canAdmin: true, groupTrusted: true, who: "QQ:" + openid, pendKey: "u:" + openid,
    };
    try { out = await qqCommandCenter(env, text, ctx); }
    catch (e) { out = "执行失败：" + String((e && e.message) || e); }
    await reply(out);
    return { t, info: brief + " => " + String(out || "").slice(0, 70) + " sent=" + (sentAny ? 1 : 0) };
  }

  if (t === "GROUP_AT_MESSAGE_CREATE") {
    const group = String(d.group_openid || "");
    if (!group) return { t, err: "no group_openid" };
    const isNew = await qqRememberGroup(env, group);
    const text = qqOfficialText(d.content);
    const msgId = String(d.id || (payload && payload.id) || "");
    const member = String((d.author && (d.author.member_openid || d.author.id)) || "group");
    const groupTarget = "official_group:" + group;
    const isAdminGroup = (await kvArr(env, "qqadmingroups")).map(String).includes(groupTarget);
    // 通知群 / 已进入群：机器人不做任何操作、不回复（通知群仍由 qqNotify 主动推送）
    if (!isAdminGroup) {
      const isNotifyGroup = (await kvArr(env, "qqnotify")).map(String).includes(groupTarget);
      return { t, info: `group=…${group.slice(-6)} new=${isNew ? 1 : 0} ${isNotifyGroup ? "notify" : "joined"} => ignored (no permission)` };
    }
    const trusted = true;
    const ctx = {
      userId: member, official: true, isGroup: true, target: groupTarget,
      canAdmin: true, groupTrusted: true,
      who: "QQ群:" + String(member).slice(-6), pendKey: "g:" + group + ":" + member,
    };
    const reply = async (txt) => {
      const chunks = qqSplit(txt || "（无输出）", 900).slice(0, 4);
      let any = false;
      for (let i = 0; i < chunks.length; i++) {
        const ok = await qqOfficialSend(env, "group", group, chunks[i], { msgId, seq: i + 1 });
        any = ok || any;
      }
      return any;
    };
    let out = "";
    try { out = await qqCommandCenter(env, text, ctx); }
    catch (e) { out = "执行失败：" + String((e && e.message) || e); }
    const ok = await reply(out);
    return { t, info: `group=…${group.slice(-6)} new=${isNew ? 1 : 0} adminGroup=1 text=${text.slice(0, 40)} => ${String(out || "").slice(0, 60)} sent=${ok ? 1 : 0}` };
  }

  return { t, info: "ignored event" };
}

/** 诊断用（X-Admin-Key）：看事件是否到达、发送是否失败、绑定/群/通知状态；不含任何密钥 */
async function qqDebug(env) {
  let tokenExp = 0;
  try {
    const c = await env.BANS.get("qqtoken", "json");
    if (c && c.exp) tokenExp = Number(c.exp);
  } catch (e) { }
  const appId = String(env.QQ_BOT_APPID || "");
  return json({
    ok: true,
    official: qqOfficialEnabled(env),
    appId: appId ? appId.slice(0, 4) + "…" + appId.slice(-4) : "",
    onebot: qqEnabled(env),
    tokenCached: tokenExp > Date.now(),
    tokenExpiresAt: tokenExp ? fmtBeijing(tokenExp) + "（北京时间）" : "",
    lastError: await env.BANS.get("qqlasterr", "json"),
    events: await kvArr(env, "qqevents"),
    admins: await kvArr(env, "qqadmins"),
    groups: await kvArr(env, "qqgroups"),
    notify: await kvArr(env, "qqnotify"),
    adminGroups: await kvArr(env, "qqadmingroups"),
    now: Date.now(),
  });
}

async function qqOfficialWebhook(env, request, url) {
  if (!qqOfficialEnabled(env)) return json({ error: "qq official bot not configured" }, 403);
  const raw = await request.text();
  let payload;
  try { payload = JSON.parse(raw); } catch (e) { return json({ error: "bad json" }, 400); }

  // op 13：回调地址验证（平台配置回调 URL 时触发）。URL 必须带 ?v=<ADMIN_KEY>，
  // 否则任何人都能拿它当 Ed25519 签名预言机伪造事件。
  if (payload && payload.op === 13) {
    const v = (url && url.searchParams && url.searchParams.get("v")) || "";
    if (!safeEq(v, String(env.ADMIN_KEY || ""))) return json({ error: "forbidden" }, 403);
    const d = payload.d || {};
    const kp = qqOfficialKeypair(env);
    const msg = new TextEncoder().encode(String(d.event_ts || "") + String(d.plain_token || ""));
    const sig = nacl.sign.detached(msg, kp.secretKey);
    return json({ plain_token: d.plain_token, signature: qqBytesToHex(sig) });
  }

  const ts = request.headers.get("x-signature-timestamp") || "";
  const sigHex = request.headers.get("x-signature-ed25519") || "";
  if (!qqVerifyOfficialSignature(env, ts, raw, sigHex)) return json({ error: "invalid signature" }, 401);

  if (payload && payload.op === 0) {
    let res;
    try { res = await qqOfficialDispatch(env, payload); }
    catch (e) {
      res = { t: payload.t || "", err: String((e && e.message) || e) };
      await qqNoteError(env, "事件处理异常: " + res.err);
    }
    await qqTrace(env, { at: Date.now(), t: String(payload.t || ""), info: String((res && (res.info || res.err)) || "").slice(0, 200) });
  }
  return json({ op: 12, d: 0 });
}
