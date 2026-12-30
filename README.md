# BedrockAC · 基岩版反作弊开源框架

BedrockAC 是一套面向 Minecraft 基岩版（BDS）的反作弊框架：包含封禁管理面板、Cloudflare Worker 封禁系统、封禁同步行为包、专用客户端（Windows WebView2 / Android / jar）与自动化构建脚本。

> **开源范围说明**
> - 本仓库开源：**封禁管理面板、Worker 封禁/申诉/公告/人机校验/客户端更新系统、封禁同步行为包（进服拦截）、专用客户端源码、帮助中心与构建部署脚本**。
> - **不包含**：服务端检测核心（BDS 检测行为包与检测引擎、具体检测规则 ID/名称、阈值/权重/判据与检测逻辑）。这些属于闭源组件，不在本仓库中。
> - 检测核心通过 Worker 暴露的 `/api/auto-ban`、`/api/bds/evidence`、`/api/clients` 等接口接入；本仓库的 BDS 封禁同步包只负责同步封禁列表并在进服时拦截。

## 目录结构

| 目录 | 内容 |
|---|---|
| `bans-system/` | 管理面板：旧版 `panel.html`（`/`，LiteBans 风格）与新版 `panel-v2.html`（`/v2`，Simpfun Console 风格，两版并存共用 `panel-app.js`）、Cloudflare Worker（`worker/_worker.js`）、部署脚本、QQ 机器人桥接 |
| `bds-bans/` | Bedrock 封禁同步行为包：拉取封禁列表、玩家进服拦截（不含检测规则） |
| `client/` | 桌面客户端源码：jar（Swing，含自动更新进程）与 Windows WebView2（C#） |
| `android/` | Android 专用客户端源码 |
| `core/` | 客户端本机环境扫描所需的公共类（服务端运动/战斗检测引擎不在仓库内） |
| `help_src/` | 帮助中心 Markdown 文档源 |
| `help/` | 帮助中心页面（`python tools/build_help.py` 生成，可直接用浏览器打开，含公开版/服务器版两套文档切换） |
| `tools/` | 构建、部署、发布脚本 |

## 快速开始

1. **部署 Worker + 面板**：准备 Cloudflare 账号与 API Token，填写 `bans-system/keys.local.json`（参考 `bans-system/qq-bot.example.json` 与部署脚本提示的字段），运行：
   ```bash
   node bans-system/deploy_bans_worker.cjs
   ```
2. **部署封禁同步包**：配置 SFTP 后运行：
   ```bash
   python tools/deploy_bds_bans.py
   ```
3. **构建专用客户端**（需要 JDK 17+；Android 需 Android SDK build-tools；Windows 需 .NET SDK）：
   ```bash
   python tools/build_client_dist.py        # jar 轻量版
   python tools/build_android_client.py --all
   python tools/build_windows_webview.py
   ```
4. **构建帮助中心**：`python tools/build_help.py`（生成 `help/index.html`，仓库已附带一份生成结果，可直接打开 `help/index.html` 查看）。

## 安全与脱敏

- 仓库内不含任何真实服务器域名、IP、密钥、SFTP 凭据、个人路径或玩家名；所有配置请在本地 `bans-system/keys.local.json` 填写并**不要提交**（已在 `.gitignore` 中忽略）。
- 面板「梯度处罚」页的规则目录在本仓库中为匿名占位（`rule.001`…）；接入私有检测核心后，按实际规则替换。
- 默认密码/密钥占位必须替换后再部署。

## 许可

见 [LICENSE.md](LICENSE.md) 与 [TERMS_OF_SERVICE.md](TERMS_OF_SERVICE.md)。
