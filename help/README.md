# BedrockAC 帮助库（v1.6）

- `index.html`：**插件帮助网页（旧版界面，`/help`）**；带搜索（`/` 聚焦）、分类侧栏、9 类检测能力表（可筛；仅模糊概述，不公开规则 ID/判据/阈值/权重）、故障排查速查。
- `v2.html`：**新版帮助网页（Simpfun Console 风格，`/help/v2`）**，与旧版并存、共用同一份数据源与搜索/版本切换逻辑。
- `rules.json`：9 类公开检测能力目录（仅类别/模糊概述；已脱敏，不含规则 ID/权重；完整规则目录只在 Worker `RULE_CATALOG` 与管理面板）。

本目录是**生成物**，不要手改；改文档或规则后重跑：
```
python tools/build_help.py
```
数据源：`help_src/*.md`（公开版脱敏文章，内部文档 `docs/*.md` 不进帮助页）与 `bans-system/worker/_worker.js` 的 `RULE_CATALOG`（只取类别做模糊化）。帮助页禁止出现规则 ID、判据、阈值、权重、接口路径与源码文件名，构建时会自动校验。
