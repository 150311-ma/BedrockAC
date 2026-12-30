// Deploy BedrockBans Worker (KV + secrets + route <BANS_HOST>/*)
// Usage: node bans-system/deploy_bans_worker.cjs [--check] [--route-only]
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const ROOT = path.resolve(__dirname, "..");
const SCRIPT = "bedrock-bans";
const _bootKeys = (() => {
  try { return JSON.parse(fs.readFileSync(path.join(__dirname, "keys.local.json"), "utf8")); } catch (e) { return {}; }
})();
const ZONE_NAME = process.env.BANS_ZONE || _bootKeys.BANS_ZONE || _bootKeys.ZONE_NAME;
const ROUTE = (process.env.BANS_HOST || _bootKeys.BANS_HOST || "") + "/*";
if (!ZONE_NAME || ROUTE === "/*") {
  console.error("缺少 BANS_HOST / BANS_ZONE：请在 bans-system/keys.local.json 填写，或设置环境变量 BANS_HOST / BANS_ZONE");
  process.exit(1);
}
const KV_TITLE = "bedrock-bans";

function readToken() {
  if (process.env.CF_API_TOKEN) return process.env.CF_API_TOKEN;
  // 统一凭据入口：CF / ADMIN / BDS 密钥都放 bans-system/keys.local.json（不进分发/交接包）
  try {
    const k = JSON.parse(fs.readFileSync(path.join(__dirname, "keys.local.json"), "utf8"));
    if (k.CF_API_TOKEN) return k.CF_API_TOKEN;
  } catch (e) { }
  throw new Error("缺少 CF_API_TOKEN：设置环境变量 CF_API_TOKEN，或在 bans-system/keys.local.json 写入 CF_API_TOKEN");
}

async function api(token, method, p, body) {
  const opt = { method, headers: { authorization: "Bearer " + token } };
  if (body !== undefined) {
    if (body instanceof FormData) opt.body = body;
    else { opt.body = JSON.stringify(body); opt.headers["content-type"] = "application/json"; }
  }
  return fetch("https://api.cloudflare.com/client/v4" + p, opt);
}

async function main() {
  const argv = process.argv.slice(2);
  const CHECK = argv.includes("--check");
  const token = readToken();
  const accR = await api(token, "GET", "/accounts?per_page=50");
  const accJ = await accR.json();
  const acc = (accJ.result || [])[0] && accJ.result[0].id;
  if (!acc) throw new Error("no account");

  const zoneR = await api(token, "GET", "/zones?name=" + encodeURIComponent(ZONE_NAME));
  const zoneJ = await zoneR.json();
  const zid = zoneJ.result && zoneJ.result[0] && zoneJ.result[0].id;
  if (!zid) throw new Error("zone not found");

  // KV namespace
  const kvR = await api(token, "GET", `/accounts/${acc}/storage/kv/namespaces?per_page=100`);
  const kvJ = await kvR.json();
  let ns = (kvJ.result || []).find((n) => n.title === KV_TITLE);
  if (!ns && !CHECK) {
    const c = await api(token, "POST", `/accounts/${acc}/storage/kv/namespaces`, { title: KV_TITLE });
    const cj = await c.json();
    if (!c.ok) throw new Error("kv create: " + JSON.stringify(cj.errors || cj).slice(0, 200));
    ns = cj.result;
  }
  console.log("account", acc.slice(0, 6) + "…", "zone", zid.slice(0, 6) + "…", "kv", ns ? ns.id.slice(0, 6) + "…" : "(not created)");

  // route exists?
  const rtR = await api(token, "GET", `/zones/${zid}/workers/routes`);
  const rtJ = await rtR.json();
  const hasRoute = (rtJ.result || []).some((r) => r.pattern === ROUTE);
  console.log("route:", hasRoute ? "exists" : "missing");

  if (CHECK) return;

  if (!ns) throw new Error("kv missing");

  // build + upload
  const panel = fs.readFileSync(path.join(__dirname, "panel.html"), "utf8");
  const helpFile = path.join(__dirname, "..", "help", "index.html");
  if (!fs.existsSync(helpFile)) throw new Error("缺帮助库 help/index.html（先跑 python tools/build_help.py）");
  const help = fs.readFileSync(helpFile, "utf8");
  const panelAppJs = fs.readFileSync(path.join(__dirname, "panel-app.js"), "utf8");
  const panelV2 = fs.readFileSync(path.join(__dirname, "panel-v2.html"), "utf8");
  const panelAppVer = crypto.createHash("sha1").update(panelAppJs).digest("hex").slice(0, 10);
  const helpV2File = path.join(__dirname, "..", "help", "v2.html");
  if (!fs.existsSync(helpV2File)) throw new Error("缺新版帮助 help/v2.html（先跑 python tools/build_help.py）");
  const helpV2 = fs.readFileSync(helpV2File, "utf8");
  // ★ 用替换函数：String.replace 的字符串替换会把内容里的 $$ / $& / $' 当特殊模式（$$ 会被压成 $，
  //   内联脚本里的 `$$` 辅助函数就会被改坏→ SyntaxError），必须走函数形式原样写入
  const ed = fs.readFileSync(path.join(__dirname, "worker", "_ed25519.js"), "utf8");
  const src = (ed + "\n" + fs.readFileSync(path.join(__dirname, "worker", "_worker.js"), "utf8"))
    .replace("__PANEL_HTML__", () => JSON.stringify(panel))
    .replace("__HELP_HTML__", () => JSON.stringify(help))
    .replace("__PANEL_APP_JS__", () => JSON.stringify(panelAppJs))
    .replace("__PANEL_APP_JS_VER__", () => JSON.stringify(panelAppVer))
    .replace("__PANEL_V2_HTML__", () => JSON.stringify(panelV2))
    .replace("__HELP_V2_HTML__", () => JSON.stringify(helpV2));
  const fd = new FormData();
  fd.append("metadata", new Blob([JSON.stringify({
    main_module: "index.js",
    compatibility_date: "2026-01-01",
    bindings: [{ type: "kv_namespace", name: "BANS", namespace_id: ns.id }],
  })], { type: "application/json" }), "metadata");
  fd.append("index.js", new Blob([src], { type: "application/javascript+module" }), "index.js");
  const up = await api(token, "PUT", `/accounts/${acc}/workers/scripts/${SCRIPT}`, fd);
  const uj = await up.json();
  if (!up.ok) throw new Error("upload: " + JSON.stringify(uj.errors || uj).slice(0, 300));
  console.log("uploaded", SCRIPT);

  // secrets
  const secR = await api(token, "GET", `/accounts/${acc}/workers/scripts/${SCRIPT}/secrets`);
  const secJ = await secR.json();
  const names = (secJ.result || []).map((s) => s.name);
  const keysFile = path.join(__dirname, "keys.local.json");
  const saved = fs.existsSync(keysFile) ? JSON.parse(fs.readFileSync(keysFile, "utf8")) : {};
  // QQ_TOKEN：OneBot 接入令牌（可选）；QQ_BOT_APPID / QQ_BOT_SECRET：QQ 官方机器人（纯 CF，无本地进程）
  // 只有 keys.local.json 里已填的才会上传 secret；公开部署（空白 keys）不创建 → /api/qq/* 保持 403
  if (!saved.CHALLENGE_KEY) saved.CHALLENGE_KEY = crypto.randomBytes(32).toString("hex"); // challenge 专用密钥（≥32 字符，独立于 BDS_KEY/ADMIN_KEY）
  const wantSecrets = ["ADMIN_KEY", "BDS_KEY", "CHALLENGE_KEY"];
  if (saved.QQ_TOKEN) wantSecrets.push("QQ_TOKEN");
  if (saved.QQ_BOT_APPID) wantSecrets.push("QQ_BOT_APPID");
  if (saved.QQ_BOT_SECRET) wantSecrets.push("QQ_BOT_SECRET");
  if (saved.CLIENT_KEY) wantSecrets.push("CLIENT_KEY");
  for (const name of wantSecrets) {
    const alwaysUpdate = name.startsWith("QQ_BOT_");
    if (names.includes(name) && !alwaysUpdate) { console.log("secret", name, "exists"); continue; }
    const val = saved[name] || crypto.randomBytes(18).toString("hex");
    const p = await api(token, "PUT", `/accounts/${acc}/workers/scripts/${SCRIPT}/secrets`, { name, text: val, type: "secret_text" });
    if (!p.ok) throw new Error("secret " + name + ": " + JSON.stringify(await p.json()).slice(0, 200));
    saved[name] = val;
    console.log("secret", name, "created");
  }
  fs.writeFileSync(keysFile, JSON.stringify(saved, null, 2) + "\n", { mode: 0o600 });
  console.log("keys saved ->", path.relative(ROOT, keysFile));

  // route
  if (!hasRoute) {
    const r = await api(token, "POST", `/zones/${zid}/workers/routes`, { pattern: ROUTE, script: SCRIPT });
    const rj = await r.json();
    if (!r.ok) throw new Error("route: " + JSON.stringify(rj.errors || rj).slice(0, 200));
    console.log("route added", ROUTE);
  }
  console.log("DONE");
}

main().catch((e) => { console.error("FAIL:", e.message); process.exit(1); });
