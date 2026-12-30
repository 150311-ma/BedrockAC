# bans-system · 封禁管理面板与 Worker

- `panel.html`：旧版管理面板前端（`/`，蓝色 LiteBans 风格；封禁列表、用户与设备、梯度处罚、公告、工单、复核队列、机器码封禁、3D 回放证据）。
- `panel-v2.html`：新版管理面板前端（`/v2`，Simpfun Console 风格，支持浅色/深色主题；与旧版并存，共用脚本）。
- `panel-app.js`：两套面板共用的前端脚本（接口调用、渲染、3D 回放与 MP4 导出引擎）。
- `worker/_worker.js`：Cloudflare Worker 后端（KV 单 key 存储、封禁/申诉/公告/客户端校验/热更新/QQ 连接器）。
- `worker/_ed25519.js`：Ed25519 签名实现（内联无依赖）。
- `deploy_bans_worker.cjs`：部署 Worker 脚本（读取本地 `keys.local.json`，部署时注入面板与帮助页）。
- `qq-bot-bridge.mjs` / `qq-bot.example.json`：QQ 连接器（OneBot v11 兼容桥接）。

> 开源框架版中 `RULE_CATALOG` 为匿名占位规则目录（`rule.001`…），真实检测规则名称/权重由私有检测核心提供。
