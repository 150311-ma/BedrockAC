"""生成 BedrockAC 插件帮助库：help/index.html（帮助网页，带搜索）+ help/README.md + help/rules.json

数据来源（单一真相源，不手抄）：
  - 规则目录：bans-system/worker/_worker.js 的 RULE_CATALOG（只取类别做模糊化，不公开规则 ID/判据/阈值/权重）
  - 文章：help_src/*.md（公开版帮助文章，已脱敏；内部文档 docs/*.md 不进帮助页）
用法: python tools/build_help.py
"""
import hashlib
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "help"
VERSION = "v1.6"

SOURCES = [
    ("player_guide", "新玩家上手指南", "开始", "进服、客户端、填玩家名、开始保护", "help_src/player_guide.md"),
    ("server_info", "本服务器信息", "开始", "服务器地址、封禁查询 / 申诉入口、客户端密钥获取方式", "help_src/server_info.md"),
    ("client_download", "客户端下载（本服务器专用版）", "开始", "本服务器专用版客户端全平台下载", "help_src/client_download.md"),
    ("dedicated_client", "客户端使用与设备绑定", "开始", "开始 / 停止保护、设备绑定、换机与公告", "help_src/dedicated_client.md"),
    ("false_positive", "误报怎么分辨（自查）", "封禁与申诉", "卡顿、传送、药水、滑翔、连跳…哪些情况会被误判", "help_src/false_positive.md"),
    ("appeal_guide", "被封了怎么申诉", "封禁与申诉", "申诉入口、怎么写、多久有结果、设备封禁", "help_src/appeal_guide.md"),
    ("punish_rules", "处罚规则（玩家版）", "封禁与申诉", "哪些算外挂、封多久、阶梯加罚、只提示的情况", "help_src/punish_rules.md"),
    ("license", "软件许可协议（LICENSE）", "许可与条款", "授权范围、限制、免责与终止", "LICENSE.md"),
    ("terms", "服务条款（TERMS OF SERVICE）", "许可与条款", "面板/反作弊服务、玩家告知与数据处理", "TERMS_OF_SERVICE.md"),
    ("authors", "作者署名（AUTHORS）", "许可与条款", "作者、致谢与署名要求", "AUTHORS.md"),
]

TROUBLESHOOTING = [
    ("进服约 6 秒后被踢，提示「请运行反作弊客户端」", "先打开专用客户端，填对玩家名（与进服 ID 完全一致），点「开始保护」看到「连接成功」后再进服；游戏期间保持客户端运行。"),
    ("客户端提示连接成功，但进服还是被踢", "核对客户端里的玩家名是否与游戏 ID 逐字一致（大小写、空格）；确认客户端网络正常；仍有问题把提示截图发给管理员。"),
    ("进服提示「此设备已被封禁」", "被封的是这台设备（机器码），不是账号。管理员解封对应封禁记录时设备封禁会自动解除；长时间未恢复请把玩家名、提示文字和时间发给管理员。"),
    ("客户端提示「未注册」或「已绑定其他设备」", "每个玩家最多绑定手机 + 电脑各一台；换机或重装后请联系管理员在后台解绑旧设备 / 修改设备码，不要借用他人设备码。"),
    ("被封了但我觉得是误判", "先按「误报怎么分辨（自查）」核对当时情况，再到面板对生效中的封禁点「申诉」，写清时间、当时在做什么与理由。"),
    ("申诉提交不了 / 提示已有工单", "同一条封禁 24 小时内只能提交一次；已解封、已过期的记录不能申诉。"),
    ("提示「检测到违规行为（移动异常）」是什么意思", "只表示动作类检测命中，括号里是模糊分类，不是具体检测项。常见误判来源（卡顿、传送、药水、滑翔、连跳等）见「误报怎么分辨（自查）」。"),
    ("提示「检测到异常行为（……），已记录」会被封吗", "这种只是辅助信息提示，不封禁也不踢出；若伴随封禁提示则以封禁为准。"),
    ("换手机 / 换电脑了怎么办", "在新设备打开客户端，填相同玩家名并点「开始保护」；若提示超出绑定数量，请联系管理员在后台解绑旧设备。"),
    ("客户端怎么更新", "jar 版会自动更新（先备份旧版再装新版，失败自动恢复）；Windows / Android 在「客户端下载（本服务器专用版）」页重新下载安装最新版即可。"),
    ("公告在哪里看", "进游戏、管理面板、专用客户端都会显示服务器公告。"),
]
# 公开版专属文章（与服务器自用文档完全分离，不包含任何具体服务器内容）
PUBLIC_SOURCES = [
    ("p_guide", "使用指南（快速上手）", "入门", "面板 / 封禁 / 用户设备 / 处罚 / 公告 / 申诉 / 回放", "help_src/public/guide.md"),
    ("p_deploy", "服主部署教学", "入门", "从零部署反作弊服务端、面板与客户端", "help_src/public/deploy.md"),
    ("p_versions", "版本与获取方式", "入门", "主流公开版包含内容、客户端渠道与密钥获取说明", "help_src/public/versions.md"),
    ("p_punish", "处罚规则", "核心功能", "任何外挂一律封禁（3 秒内完成）+ 重复命中按阶梯加一层", "help_src/public/punish.md"),
    ("p_client_download", "客户端下载", "入门", "公开版直接下载 + 服务器版填客户端密钥解锁", "help_src/public/client_download.md"),
    ("p_replay", "3D 回放与封禁证据", "核心功能", "轨迹回放、方块快照与自动视频", "help_src/public/replay.md"),
    ("p_announce", "公告与多端推送", "核心功能", "面板 / 客户端 / QQ 公告，不依赖游戏服务器", "help_src/public/announce.md"),
    ("p_client", "专用客户端与设备绑定", "核心功能", "三平台客户端、设备绑定、公告与更新", "help_src/public/client.md"),
    ("p_qq", "QQ 连接器", "核心功能", "QQ 官方机器人 / OneBot 桥接、权限与命令", "help_src/public/qq.md"),
    ("p_detect", "检测能力概述", "规则与说明", "服务端检测、复现校验、行为特征、平台门控", "help_src/public/detect.md"),
    ("p_platform", "平台支持与兼容性", "规则与说明", "Windows / Android / 鸿蒙与兼容容器、版本兼容", "help_src/public/platform.md"),
    ("license", "软件许可协议（LICENSE）", "许可与条款", "授权范围、限制、免责与终止", "LICENSE.md"),
    ("terms", "服务条款（TERMS OF SERVICE）", "许可与条款", "面板/反作弊服务、玩家告知与数据处理", "TERMS_OF_SERVICE.md"),
    ("authors", "作者署名（AUTHORS）", "许可与条款", "作者、致谢与署名要求", "AUTHORS.md"),
]

PUBLIC_TROUBLESHOOTING = [
    ("玩家进服会看到什么提示", "每次进服会收到通用告知：「[BedrockAC] 本服务器已启用反作弊保护，继续游戏即表示同意接受客户端安全检测。」"),
    ("封禁提示为什么只写“移动异常”之类的分类", "只公开模糊分类（移动 / 战斗 / 数据包 / 交互 / 操作特征 / 客户端环境 / 异常行为）与封禁时长，不显示具体检测项、评分、阈值或信誉分。"),
    ("外挂会「仅提示不封禁」吗", "不会。作弊类规则（含原仅提示类）命中即封禁并踢出，3 秒内完成；只有纯辅助信息与卡顿降级只提示不封禁。"),
    ("真正外挂重复命中怎么算", "首犯按原规则时长；同一玩家之后每再次命中真正外挂 / 作弊，按阶梯往上加一层：1 分钟 → 10 分钟 → 1 小时 → 1 天 → 1 个月 → 1 年 → 永久（如原本 1 小时→1 天、1 天→1 个月、1 年→永久）。"),
    ("为什么看不到信誉分 / 检测项名称", "新版不再向玩家展示信誉分、等级分层、检测项名称、评分等内部信息，只保留模糊分类。"),
    ("自动封禁的回放视频怎么没看到", "管理面板打开并登录后会自动为有证据的新封禁生成 3D 回放视频并挂到记录；也可在「服务端证据」里浏览器内回放或手动导出 MP4。"),
    ("公告怎么发布 / 服务器关闭通知", "面板「公告」页发布后，推送到管理面板、帮助中心、专用客户端与 QQ（如启用），不依赖游戏服务器在线。"),
    ("客户端提示未注册 / 已绑定其他设备", "每个玩家最多绑定手机 + 电脑各一台；在面板「用户管理」中解绑、修改设备码或重置全部即可。"),
    ("同设备换小号 / 设备封禁", "面板「新增封禁」可勾选「同时封禁机器码」；被封设备连接客户端会被拒绝并被请出服务器，解封后自动恢复。"),
    ("客户端扫描到外挂后自动封禁", "服务端校验通过的高危外挂 / 注入特征会自动云端拉黑并同步设备封禁；如认为误判可通过申诉反馈。"),
    ("公开状态页看不到在线人数 / TPS", "公开页只显示在线 / 离线状态；管理员登录面板后可查看详细指标。"),
    ("自检显示成功但玩家没被踢", "自检会绕过 OP 豁免；若仍不生效请检查脚本网络 / 管理模块权限与服务器日志。"),
    ("玩家进服后反作弊不生效", "OP 豁免开启（fzbop on）时 OP 不受检测与处罚；可关闭豁免或用非 OP 账号测试。"),
    ("面板列表空白 / 加载失败", "确认管理员密钥正确、Worker 与面板版本匹配、KV 已绑定；必要时重新部署。"),
    ("解封时间相差 8 小时", "请使用最新版封禁同步包（统一按北京时间显示）。"),
    ("修改梯度处罚后多久生效", "分值（权重）会很快同步到服务端；当前处罚规则按《处罚规则》执行，旧版逐项动作与封禁分钟列不参与计算。"),
    ("QQ 机器人收不到群通知", "确认群已授权、机器人已开启「主动在群聊内发言」，且未被关闭群通知。"),
]

SEARCH_STOP = ("为什么", "怎么")


def read(rel):
    p = ROOT / rel
    if not p.is_file():
        print("WARN 缺文件:", rel)
        return ""
    return p.read_text(encoding="utf-8")


def parse_rules():
    src = read("bans-system/worker/_worker.js")
    pat = re.compile(
        r'\{\s*id:\s*"([^"]+)",\s*group:\s*"([^"]+)",\s*label:\s*"([^"]+)",\s*desc:\s*"([^"]+)",\s*weight:\s*(\d+)\s*\}')
    rules = []
    for m in pat.finditer(src):
        rules.append({
            "id": m.group(1), "group": m.group(2), "label": m.group(3),
            "desc": m.group(4), "weight": int(m.group(5)),
        })
    if len(rules) < 30:
        sys.exit(f"RULE_CATALOG 解析失败，只拿到 {len(rules)} 条")
    return rules


# 对公众只公开「检测类别 + 模糊概述」；不暴露具体规则 ID、判据、阈值、权重（管理端仍可见完整目录）
PUBLIC_GROUPS = {
    "设备环境": ("客户端环境检测", "检测设备 root、模拟器、调试器、hook 框架、内存注入、桌面注入与客户端环境异常（具体判据与权重不公开）"),
    "移动检测": ("移动行为检测", "检测异常速度、飞行/悬停、跳跃高度、单步抬升、瞬移与相位等移动异常"),
    "战斗检测": ("战斗行为检测", "检测异常攻击距离、点击频率、自动瞄准、多目标攻击、反击退等战斗异常"),
    "服务端复现校验": ("服务端复现检测", "服务端按物理与碰撞规则复现移动/交互/攻击，识别与合法物理不符的行为"),
    "交互检测": ("交互行为检测", "检测异常放置/破坏/交互行为"),
    "网络检测": ("网络数据包检测", "检测异常包频率与非法数据包"),
    "客户端校验": ("客户端握手校验", "检测客户端握手/签名校验失败与重放"),
    "行为指纹（辅助）": ("操作特征检测", "检测机械化点击/转向节律与多类机械特征叠加等辅助证据"),
    "ACE 检测": ("客户端完整性检测", "检测客户端包体/证书/注入 Agent 与完整性清单异常"),
}

def mask_rules(rules):
    out, seen = [], set()
    for r in rules:
        g = r.get("group", "")
        if g in seen:
            continue
        seen.add(g)
        label, desc = PUBLIC_GROUPS.get(g, (g or "其他检测", "检测异常行为（具体判据与阈值不公开）"))
        out.append({"group": label, "label": label, "desc": desc})
    # 开源仓库里 RULE_CATALOG 是匿名占位（单一「通用检测」分组），拿不到真实分类时回落到公开类别清单
    if len(out) < len(PUBLIC_GROUPS) // 2:
        out = [{"group": label, "label": label, "desc": desc} for label, desc in PUBLIC_GROUPS.values()]
    return out


import re as _re
_RULE_ID_RE = _re.compile(r"\b(?:move|combat|packet|use|replay|fp|env|root|emu|dbg|hook|proc|ace|mem|desk|sig|client)\.[a-z0-9_]+\b", _re.I)
_RULE_PREFIX_CN = {
    "move": "移动检测项", "combat": "战斗检测项", "packet": "数据包检测项", "use": "交互检测项",
    "replay": "复现检测项", "fp": "操作特征项", "env": "平台辅助项", "root": "设备环境项",
    "emu": "设备环境项", "dbg": "调试检测项", "hook": "注入检测项", "proc": "内存检测项",
    "ace": "客户端完整性项", "mem": "内存扫描项", "desk": "桌面环境项", "sig": "客户端签名项",
    "client": "客户端校验项",
}


def scrub_rule_ids(text):
    """公开帮助页面不暴露具体规则 ID：把 xxx.yyy 规则名替换为模糊分类词（管理面板/交接文档不受影响）。"""
    def rep(m):
        pre = m.group(0).split(".", 1)[0].lower()
        return _RULE_PREFIX_CN.get(pre, "检测项")
    return _RULE_ID_RE.sub(rep, text)


_DROP_HEAD_RE = _re.compile(r"^#{2,4}\s+.*(?:违规行为.*对照|规则与权重|新增\s*\d+\s*条.*规则|各系统实际生效的规则)")


def strip_detailed_sections(md):
    """公开帮助不展示具体规则表/阈值权重章节：整节删除（到下一个同级或更高级标题）。"""
    out, skip_level = [], 0
    for line in md.splitlines():
        m = _re.match(r"^(#{1,6})\s+", line)
        if m:
            lv = len(m.group(1))
            if skip_level and lv <= skip_level:
                skip_level = 0
            if skip_level == 0 and _DROP_HEAD_RE.search(line):
                skip_level = lv
                continue
        if skip_level:
            continue
        out.append(line)
    return "\n".join(out)


def esc(s):
    return (s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;"))


def inline(s):
    s = esc(s)
    s = re.sub(r"`([^`]+)`", r"<code>\1</code>", s)
    s = re.sub(r"\*\*([^*]+)\*\*", r"<b>\1</b>", s)
    s = re.sub(r"\[([^\]]+)\]\(([^)]+)\)", r'<a href="\2" target="_blank" rel="noopener">\1</a>', s)
    return s


def md_to_html(md):
    """够用的迷你 Markdown 转换：标题/表格/列表/代码块/引用/段落。"""
    out = []
    lines = md.replace("\r\n", "\n").split("\n")
    i, n = 0, len(lines)
    while i < n:
        line = lines[i]
        if line.strip().startswith("```"):
            i += 1
            buf = []
            while i < n and not lines[i].strip().startswith("```"):
                buf.append(lines[i]); i += 1
            i += 1
            out.append("<pre><code>" + esc("\n".join(buf)) + "</code></pre>")
            continue
        m = re.match(r"^(#{1,4})\s+(.*)$", line)
        if m:
            lvl = len(m.group(1)) + 1  # h1 -> h2 内嵌
            out.append(f"<h{lvl}>{inline(m.group(2))}</h{lvl}>")
            i += 1
            continue
        # 表格：当前行含 | 且下一行是分隔行
        if "|" in line and i + 1 < n and re.match(r"^\s*\|?[\s:|-]+\|?\s*$", lines[i + 1]) and "-" in lines[i + 1]:
            head = [c.strip() for c in line.strip().strip("|").split("|")]
            i += 2
            rows = []
            while i < n and "|" in lines[i] and lines[i].strip():
                rows.append([c.strip() for c in lines[i].strip().strip("|").split("|")])
                i += 1
            t = ['<div class="tbl-wrap"><table class="tbl"><thead><tr>']
            for h in head:
                t.append("<th>" + inline(h) + "</th>")
            t.append("</tr></thead><tbody>")
            for r in rows:
                t.append("<tr>")
                for idx in range(len(head)):
                    t.append("<td>" + inline(r[idx] if idx < len(r) else "") + "</td>")
                t.append("</tr>")
            t.append("</tbody></table></div>")
            out.append("".join(t))
            continue
        if re.match(r"^\s*[-*]\s+", line):
            out.append("<ul>")
            while i < n and re.match(r"^\s*[-*]\s+", lines[i]):
                out.append("<li>" + inline(re.sub(r"^\s*[-*]\s+", "", lines[i])) + "</li>")
                i += 1
            out.append("</ul>")
            continue
        if re.match(r"^\s*\d+\.\s+", line):
            out.append("<ol>")
            while i < n and re.match(r"^\s*\d+\.\s+", lines[i]):
                out.append("<li>" + inline(re.sub(r"^\s*\d+\.\s+", "", lines[i])) + "</li>")
                i += 1
            out.append("</ol>")
            continue
        if line.strip().startswith(">"):
            buf = []
            while i < n and lines[i].strip().startswith(">"):
                buf.append(lines[i].strip().lstrip(">").strip()); i += 1
            out.append("<blockquote>" + "<br>".join(inline(x) for x in buf) + "</blockquote>")
            continue
        if re.match(r"^\s*---+\s*$", line):
            out.append("<hr>"); i += 1; continue
        if not line.strip():
            i += 1; continue
        buf = [line]
        i += 1
        while i < n and lines[i].strip() and not re.match(r"^(#{1,4})\s|^\s*[-*]\s|^\s*\d+\.\s|^```|^>|^\s*---+\s*$", lines[i]) and "|" not in lines[i]:
            buf.append(lines[i]); i += 1
        out.append("<p>" + "<br>".join(inline(x) for x in buf) + "</p>")
    return "\n".join(out)




# ── 帮助页「客户端下载中心」：扫描本地安装包生成卡片（下载链接 /dl/<channel>/<id>）──
# 公开版文档：公开版直接下载 + 服务器版（填本服务器客户端密钥后由 Worker 校验并生成服务器版下载）
# 本服务器文档：只展示服务器版（本服务器专用）
DL_CHANNELS = [
    ("public", "公开版", "公开分发 · 首次使用填写服主提供的客户端密钥", "公开版"),
    ("server", "服务器版（本服务器专用）", "预置本服务器地址与密钥 · 填玩家名即可连接", "服务器版"),
]
DL_FILES = [
    ("windows-exe", "Windows 安装版", ".exe", "双击安装，自带 WebView2，无需 Java"),
    ("windows-portable", "Windows 便携版", ".zip", "解压即用，适合免安装 / U 盘携带"),
    ("android-apk", "Android 安装包", ".apk", "Android 8.0+，含鸿蒙与卓易通兼容"),
    ("jar", "jar 轻量版", ".zip", "Windows / macOS / Linux，需 Java 17+"),
]
_DL_HASH_CACHE = {}


def _sha256_cached(path):
    key = str(path)
    if key not in _DL_HASH_CACHE:
        h = hashlib.sha256()
        with path.open("rb") as f:
            while True:
                b = f.read(1 << 20)
                if not b:
                    break
                h.update(b)
        _DL_HASH_CACHE[key] = (path.stat().st_size, h.hexdigest())
    return _DL_HASH_CACHE[key]


def human_size(n):
    n = float(n or 0)
    if n >= 1048576:
        return f"{n / 1048576:.1f} MB"
    if n >= 1024:
        return f"{n / 1024:.0f} KB"
    return f"{int(n)} B"


def _dl_id_path(ch_id, folder, fid):
    fn = {
        "windows-exe": f"BedrockAC-{folder}-Windows安装包.exe",
        "windows-portable": f"BedrockAC-{folder}-Windows便携版.zip",
        "android-apk": f"BedrockAC-{folder}.apk",
        "jar": f"BedrockAC-{folder}-jar版.zip",
    }[fid]
    return fn, ROOT / "build" / "安装包" / folder / fn


def build_dl_cards(ch_id, folder):
    cards = []
    for fid, label, ext, hint in DL_FILES:
        fn, path = _dl_id_path(ch_id, folder, fid)
        if not path.is_file():
            continue
        size, sha = _sha256_cached(path)
        cards.append(
            f'<a class="dl-card" href="/dl/{ch_id}/{fid}" download>'
            f'<span class="dl-name"><b>{esc(label)}</b><em>{esc(ext)}</em></span>'
            f'<span class="dl-note">{esc(hint)}</span>'
            f'<span class="dl-meta">{human_size(size)} · 校验(sha256) {sha[:16]}…</span>'
            f'<span class="dl-btn">下载</span></a>')
    return cards


def build_downloads_html(mode="public"):
    parts = []
    if mode == "server":
        # 本服务器文档：只留本服务器专用版
        ch_id, ch_name, ch_note, folder = DL_CHANNELS[1]
        cards = build_dl_cards(ch_id, folder)
        if cards:
            parts.append(
                f'<section class="dl-section"><div class="dl-head"><h3>{esc(ch_name)}</h3>'
                f'<span class="dl-sub">{esc(ch_note)}</span></div><div class="dl-grid">'
                + "\n".join(cards) + "</div></section>")
        if not parts:
            return '<div class="dl-center"><p class="muted">暂未发布本服务器专用版客户端，请稍后再试。</p></div>'
        return ('<div class="dl-center">' + "\n".join(parts)
                + '<p class="muted dl-tip">下载完成后请核对校验值；Android 安装 APK 需允许「安装未知应用」。'
                + '已安装客户端可在应用内检查更新。</p></div>')
    # 公开版文档：公开版直接下载；服务器版需要输入客户端密钥后由 Worker 校验并返回本服务器专用文件
    ch_pub = DL_CHANNELS[0]
    cards = build_dl_cards(ch_pub[0], ch_pub[3])
    if cards:
        parts.append(
            f'<section class="dl-section"><div class="dl-head"><h3>{esc(ch_pub[1])}</h3>'
            f'<span class="dl-sub">{esc(ch_pub[2])}</span></div><div class="dl-grid">'
            + "\n".join(cards) + "</div></section>")
    ch_srv = DL_CHANNELS[1]
    parts.append(
        f'<section class="dl-section"><div class="dl-head"><h3>{esc(ch_srv[1])}</h3>'
        f'<span class="dl-sub">{esc(ch_srv[2])}</span></div>'
        '<div class="dl-gate" id="srvDlGate">'
        '<input id="srvKeyInp" type="password" placeholder="填写本服务器客户端密钥（向所在服务器服主/管理员获取）" autocomplete="off">'
        '<button id="srvKeyBtn" type="button">生成此服务器专用下载</button>'
        '<span class="dl-msg" id="srvKeyMsg"></span></div>'
        '<div class="dl-grid" id="srvDlOut" style="margin-top:10px"></div>'
        '<p class="muted dl-tip">密钥不正确时不会显示下载；客户端密钥请向所在服务器的服主/管理员获取（每台服务器各不相同）。</p></section>')
    return ('<div class="dl-center">' + "\n".join(parts)
            + '<p class="muted dl-tip">下载完成后请核对校验值；Android 安装 APK 需允许「安装未知应用」。'
            + '已安装客户端可在应用内检查更新。</p></div>')


MAIN_JS = r'''const $=s=>document.querySelector(s), $$=s=>Array.from(document.querySelectorAll(s));
const elArt = document.getElementById('content');
let EDITION='server';
try{ const _e=localStorage.getItem('bedrockac_help_edition'); if(_e==='public'||_e==='server') EDITION=_e; }catch(e){}
const EDITIONS={
  server:{ label:'本服务器专版', desc:'本服务器专用玩家指南：进服与客户端、误报分辨、申诉流程' },
  public:{ label:'主流公开版', desc:'面向服主与开发者：部署教学、版本与获取方式、客户端分发' }
};
const byIdServer={}; (DATA.articles||[]).forEach(a=>byIdServer[a.id]=a);
const byIdPublic={}; (DATA.publicArticles||[]).forEach(a=>byIdPublic[a.id]=a);
let byId=byIdServer, ARTICLES=DATA.articles||[];
let LAST_SHOWN='home';
function plain(html){ const d=document.createElement('div'); d.innerHTML=html; return (d.textContent||'').replace(/\s+/g,' '); }
function editionBanner(){
  const e=EDITIONS[EDITION]||EDITIONS.server;
  const extra = EDITION==='public'
    ? '<br>获取方式：客户端密钥请向所在服务器的服主/管理员获取；公开版客户端可在「客户端下载」页直接下载，源码见开源仓库。'
    : '<br>本服务器的地址与封禁查询 / 申诉入口见「本服务器信息」。';
  return '<div class="edition-banner"><span class="eb-tag">文档版本</span><b>'+e.label+'</b> · '+e.desc+extra+'</div>';
}
function applyEdition(){
  byId = EDITION==='public' ? byIdPublic : byIdServer;
  ARTICLES = EDITION==='public' ? (DATA.publicArticles||[]) : (DATA.articles||[]);
  const nav=document.getElementById('nav');
  if(nav) nav.innerHTML = EDITION==='public' ? DATA.publicNavHtml : DATA.navHtml;
  const sel=document.getElementById('editionSel'); if(sel) sel.value=EDITION;
}
function show(id, push){
  if(!id) id='home';
  if(id==='help_home') id='home';
  if(!['home','rules','trouble'].includes(id) && !byId[id]) id='home';
  LAST_SHOWN=id;
  const HOME = EDITION==='public' ? DATA.publicHomeHtml : DATA.homeHtml;
  const TROUBLE = EDITION==='public' ? DATA.publicTroubleHtml : DATA.troubleHtml;
  let title='帮助首页', html=HOME;
  if(id==='home') html=editionBanner()+HOME;
  else if(id==='rules'){ title='检测能力'; html='<h1>检测能力</h1><p class="muted">只公开检测类别与模糊概述；具体规则 ID、判据、阈值与权重仅管理端可见，不对外公开。</p>'+DATA.rulesHtml; }
  else if(id==='trouble'){ title='故障排查速查'; html='<h1>故障排查速查</h1><p class="muted">按「现象 → 处理」查。更多细节见左侧文章。</p>'+TROUBLE; }
  else if(byId[id]){ title=byId[id].title; html='<h1>'+byId[id].title+'</h1>'+byId[id].html; }
  elArt.innerHTML=html; document.title=title+' · BedrockAC 帮助中心';
  { const _tt=document.getElementById('topTitle'); if(_tt) _tt.textContent=title; }
  $$('.nav-item').forEach(a=>a.classList.toggle('active', a.dataset.id===id || (id==='home' && a.dataset.id==='help_home')));
  if(push && location.hash!=='#article/'+id) history.replaceState(null,'','#article/'+id);
  window.scrollTo({top:0,behavior:'instant'});
  if(id==='rules') wireRuleSearch();
  wireCards();
  wireSrvDlGate();
}
function escH(s){ return String(s==null?'':s).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
const DL_HINTS={'windows-exe':'双击安装，自带 WebView2，无需 Java','windows-portable':'解压即用，适合免安装 / U 盘携带','android-apk':'Android 8.0+，含鸿蒙与卓易通兼容','jar':'Windows / macOS / Linux，需 Java 17+'};
function dlSize(n){ n=Number(n)||0; return n>=1048576 ? (n/1048576).toFixed(1)+' MB' : (n>=1024 ? Math.round(n/1024)+' KB' : n+' B'); }
function dlCardHtml(f){
  const fn=String(f.filename||''); const m=/\.([a-z0-9]+)$/i.exec(fn); const ext=m?m[1].toLowerCase():'';
  return '<a class="dl-card" href="'+escH(f.url||'')+'" download><span class="dl-name"><b>'+escH(f.label||f.id||'')+'</b><em>.'+escH(ext)+'</em></span><span class="dl-note">'+escH(DL_HINTS[f.id]||'')+'</span><span class="dl-meta">'+dlSize(f.size)+' · 校验(sha256) '+escH(String(f.sha256||'').slice(0,16))+'…</span><span class="dl-btn">下载</span></a>';
}
function wireSrvDlGate(){
  const gate=document.getElementById('srvDlGate'); if(!gate) return;
  const inp=document.getElementById('srvKeyInp'), btn=document.getElementById('srvKeyBtn'), msg=document.getElementById('srvKeyMsg'), out=document.getElementById('srvDlOut');
  const go=async()=>{
    const key=(inp.value||'').trim();
    if(!key){ msg.textContent='请先填写本服务器客户端密钥'; msg.className='dl-msg err'; return; }
    msg.textContent='验证中…'; msg.className='dl-msg'; out.innerHTML='';
    try{
      const r=await fetch('/api/public/client/files?channel=server&key='+encodeURIComponent(key),{cache:'no-store'});
      const j=await r.json().catch(()=>({}));
      if(r.ok && j.ok && Array.isArray(j.files) && j.files.length){
        out.innerHTML=j.files.map(dlCardHtml).join('');
        msg.textContent='验证通过：已生成此服务器专用客户端下载'; msg.className='dl-msg ok';
      } else if(j.error==='bad_key' || r.status===403){
        msg.textContent='客户端密钥不正确，请向服主确认'; msg.className='dl-msg err';
      } else {
        msg.textContent='暂未发布服务器版客户端，请稍后再试'; msg.className='dl-msg err';
      }
    }catch(e){ msg.textContent='网络错误，请稍后重试'; msg.className='dl-msg err'; }
  };
  btn.onclick=go;
  inp.onkeydown=(ev)=>{ if(ev.key==='Enter'){ ev.preventDefault(); go(); } };
}
function wireCards(){
  $$('.card[data-go]').forEach(c=>{ c.onclick=()=>show(c.dataset.go,true); c.href='#article/'+c.dataset.go; });
  $$('a.card').forEach(c=>{ if(c.getAttribute('href')&&c.getAttribute('href').indexOf('#article/')===0) c.onclick=(ev)=>{ ev.preventDefault(); show(c.getAttribute('href').slice(9),true); }; });
}
function wireRuleSearch(){
  const inp=document.getElementById('ruleSearch'); if(!inp) return;
  inp.oninput=()=>{
    const q=inp.value.trim().toLowerCase(); let n=0;
    $$('#content .rules-tbl tbody tr').forEach(tr=>{
      const hit=!q || tr.textContent.toLowerCase().includes(q) || (tr.dataset.id||'').includes(q);
      tr.style.display=hit?'':'none'; if(hit) n++;
    });
    $$('#content .grp').forEach(h=>{ h.style.display=''; });
    document.getElementById('ruleEmpty').style.display = n?'none':'';
  };
}
document.addEventListener('click', ev=>{
  const nav=ev.target.closest('.nav-item'); if(nav){ ev.preventDefault(); show(nav.dataset.id,true); return; }
  const res=ev.target.closest('.sr-item'); if(res){ document.getElementById('sr').style.display='none'; show(res.dataset.id,true); if(res.dataset.rule){ setTimeout(()=>{ const inp=document.getElementById('ruleSearch'); if(inp){ inp.value=res.dataset.rule; inp.dispatchEvent(new Event('input')); } },50); } return; }
  if(!ev.target.closest('.searchbox')) document.getElementById('sr').style.display='none';
});
document.addEventListener('keydown', ev=>{
  if(ev.key==='/' && document.activeElement.tagName!=='INPUT'){ ev.preventDefault(); document.getElementById('q').focus(); }
  if(ev.key==='Escape'){ document.getElementById('sr').style.display='none'; document.getElementById('q').blur(); }
});
(function(){
  const q=document.getElementById('q'), sr=document.getElementById('sr');
  q.addEventListener('input', ()=>{
    const s=q.value.trim().toLowerCase(); if(!s){ sr.style.display='none'; return; }
    const out=[];
    ARTICLES.forEach(a=>{ const text=plain(a.html); const pos=text.toLowerCase().indexOf(s); if(a.title.toLowerCase().includes(s)||pos>=0) out.push({id:a.id,kind:'文档',title:a.title,snip:pos>=0?text.slice(Math.max(0,pos-24),pos+46):text.slice(0,60)}); });
    DATA.rules.forEach(r=>{ if(r.label.toLowerCase().includes(s)||r.desc.toLowerCase().includes(s)||r.group.toLowerCase().includes(s)) out.push({id:'rules',rule:r.label,kind:'能力',title:r.label,snip:r.desc}); });
    if(out.length) out.unshift({id:'rules',kind:'能力',title:'查看全部检测能力',snip:'按「'+s+'」筛选',rule:s});
    sr.innerHTML='';
    out.slice(0,28).forEach(o=>{
      const d=document.createElement('div'); d.className='sr-item'; d.dataset.id=o.id; if(o.rule) d.dataset.rule=o.rule;
      d.innerHTML='<span class="sr-kind">'+o.kind+'</span><span class="sr-title">'+o.title.replace(/</g,'&lt;')+'</span><span class="sr-snip">'+(o.snip||'').replace(/</g,'&lt;')+'</span>';
      sr.appendChild(d);
    });
    sr.style.display='block';
  });
})();
const _sel=document.getElementById('editionSel');
if(_sel){
  _sel.value=EDITION;
  _sel.onchange=function(){ EDITION=_sel.value; try{ localStorage.setItem('bedrockac_help_edition',EDITION); }catch(e){} applyEdition(); show('home', false); if(location.hash && location.hash!=='#article/home') history.replaceState(null,'','#article/home'); if(window.__loadAnn) window.__loadAnn(); };
}
window.addEventListener('hashchange', ()=>{ const m=location.hash.match(/^#article\/(.+)$/); show(m?m[1]:'home', false); });
// ── 客户端下载：分片并发下载（8 路 Range 并发，绕开单连接 KV 读慢；失败自动回退原生下载） ──
function dlFmt(n){ n=Number(n)||0; return n>=1048576 ? (n/1048576).toFixed(1)+' MB' : (n>=1024 ? Math.round(n/1024)+' KB' : n+' B'); }
async function startDlParallel(a){
  const href=a.getAttribute('href'); if(!href) return;
  const btn=a.querySelector('.dl-btn'); const card=a;
  let prog=card.querySelector('.dl-progress'); if(!prog){ prog=document.createElement('span'); prog.className='dl-progress'; prog.setAttribute('style','font-size:12px;color:#00a155;font-weight:600;'); btn && btn.parentNode && btn.parentNode.insertBefore(prog, btn); }
  const orig=btn?btn.textContent:'下载';
  const setBtn=(t)=>{ if(btn) btn.textContent=t; };
  try{
    prog.textContent='准备中…'; setBtn('下载中…');
    const head=await fetch(href,{method:'HEAD',cache:'no-store'});
    const total=Number(head.headers.get('content-length')||0);
    if(!head.ok || !total) throw new Error('HEAD 失败');
    let fname='download.bin';
    const cd=head.headers.get('content-disposition')||'';
    const m1=/filename\*=UTF-8''([^;]+)/i.exec(cd); const m2=/filename="?([^";]+)"?/i.exec(cd);
    try{ fname=decodeURIComponent((m1&&m1[1]) || (m2&&m2[1]) || 'download.bin'); }catch(e){ }
    const N=total < 8*1024*1024 ? 4 : 8;
    const parts=new Array(N); let done=0; const t0=performance.now(); let lastUi=0;
    const upd=()=>{
      const pct=Math.min(100, Math.floor(done*100/total));
      const sp=done/Math.max(0.2,(performance.now()-t0)/1000);
      prog.textContent='并发下载 '+pct+'% · '+dlFmt(done)+' / '+dlFmt(total)+' · '+dlFmt(sp)+'/s（'+N+' 路）';
    };
    const fetchPart=async(i)=>{
      const start=Math.floor(total*i/N), end=Math.floor(total*(i+1)/N)-1;
      for(let attempt=0; attempt<4; attempt++){
        try{
          const r=await fetch(href,{headers:{'Range':'bytes='+start+'-'+end},cache:'no-store'});
          if(r.status!==206) throw new Error('HTTP '+r.status);
          const reader=r.body && r.body.getReader ? r.body.getReader() : null;
          if(!reader){ const ab=await r.arrayBuffer(); done+=ab.byteLength; parts[i]=ab; upd(); return; }
          const chunks=[]; let got=0;
          while(true){ const {done:d,value}=await reader.read(); if(d) break; if(value){ chunks.push(value); got+=value.byteLength; done+=value.byteLength; if(performance.now()-lastUi>150){ lastUi=performance.now(); upd(); } } }
          const buf=new Uint8Array(got); let off=0; for(const c of chunks){ buf.set(c,off); off+=c.byteLength; }
          if(got!==(end-start+1)) throw new Error('分片长度不符 '+got);
          parts[i]=buf; upd(); return;
        }catch(e){ if(attempt===3) throw e; await new Promise(r=>setTimeout(r,600*(attempt+1))); }
      }
    };
    await Promise.all(Array.from({length:N},(_,i)=>fetchPart(i)));
    const blob=new Blob(parts,{type:'application/octet-stream'});
    const url=URL.createObjectURL(blob);
    const tmp=document.createElement('a'); tmp.href=url; tmp.download=fname; document.body.appendChild(tmp); tmp.click(); tmp.remove();
    setTimeout(()=>URL.revokeObjectURL(url), 60000);
    prog.textContent='下载完成 · '+dlFmt(total); setBtn('已下载');
    setTimeout(()=>{ setBtn(orig); prog.textContent=''; }, 4000);
  }catch(e){
    try{ prog.textContent='并发下载失败：'+((e&&e.message)||e)+'，改用普通下载…'; }catch(_){}
    setTimeout(()=>{ window.location.href=href; }, 600);
  }
}
document.addEventListener('click', (ev)=>{
  const a=ev.target && ev.target.closest ? ev.target.closest('a.dl-card[href^="/dl/"]') : null;
  if(!a) return;
  ev.preventDefault(); ev.stopPropagation();
  startDlParallel(a);
});
(function(){
  if(!EDITIONS[EDITION]) EDITION='server';
  applyEdition();
  const m=location.hash.match(/^#article\/(.+)$/);
  show(m?m[1]:'home', false);
})();'''

def server_info():
    """本服务器真实信息（仅本机 keys.local.json 有值时生效；导出/公开包里自动回落为占位文案）。"""
    kf = ROOT / "bans-system" / "keys.local.json"
    kk = {}
    try:
        if kf.is_file():
            kk = json.loads(kf.read_text(encoding="utf-8"))
    except Exception:
        kk = {}
    host = str(kk.get("BDS_HOST") or "").strip()
    port = str(kk.get("BDS_PORT") or "").strip()
    addr = (host + ":" + port) if host and port else (host or "")
    bh = str(kk.get("BANS_HOST") or "").strip()
    if bh.startswith("xn--") or ".xn--" in bh:
        try:
            bh = bh.encode("ascii").decode("idna")
        except Exception:
            pass
    panel = ("https://" + bh + "/") if bh else ""
    return {"addr": addr, "panel": panel}


def server_tokens(text):
    """把 %%SERVER_ADDR%% / %%PANEL_URL%% / %%CLIENT_KEY%% 换成本服务器真实值；无 keys 时用中性文案。"""
    si = server_info()
    for a, b in (
        ("%%SERVER_ADDR%%", si["addr"] or "以服务器公告为准"),
        ("%%PANEL_URL%%", si["panel"] or "本服务器封禁查询面板"),
    ):
        text = text.replace(a, b)
    return text


def html_page(rules, articles, pub_articles):
    rule_count = len(rules)
    # 规则页
    groups = []
    for r in rules:
        if not groups or groups[-1][0] != r["group"]:
            groups.append((r["group"], []))
        groups[-1][1].append(r)
    rparts = [f'<div class="rules-head"><input id="ruleSearch" class="rule-search" placeholder="搜索检测能力：例如 移动、战斗、内存、环境（共 {rule_count} 类）"></div>']
    for r in rules:
        rparts.append('<div class="tbl-wrap"><table class="tbl rules-tbl"><thead><tr><th style="width:210px">检测类别</th><th>说明</th></tr></thead><tbody>')
        rparts.append(f'<tr data-id="" data-g="{esc(r["group"].lower())}"><td><b>{esc(r["label"])}</b></td><td>{esc(r["desc"])}</td></tr>')
        rparts.append("</tbody></table></div>")
    rparts.append('<p class="muted" id="ruleEmpty" style="display:none">没有匹配的规则。</p>')
    rules_html = "\n".join(rparts)

    tb_parts = ['<div class="tbl-wrap"><table class="tbl"><thead><tr><th style="width:240px">现象</th><th>处理 / 原因</th></tr></thead><tbody>']
    for q, a in TROUBLESHOOTING:
        tb_parts.append(f'<tr><td><b>{inline(scrub_rule_ids(server_tokens(q)))}</b></td><td>{inline(scrub_rule_ids(server_tokens(a)))}</td></tr>')
    tb_parts.append("</tbody></table></div>")
    trouble_html = "\n".join(tb_parts)

    # 侧栏条目（本服务器专版 = 玩家向：开始 / 封禁与申诉 / 许可与条款）
    nav = []
    last_group = None
    art_by_id = {a["id"]: a for a in articles}
    order = [
        ("home", "帮助首页", "开始"),
        ("player_guide", art_by_id["player_guide"]["title"], "开始"),
        ("server_info", art_by_id["server_info"]["title"], "开始"),
        ("client_download", art_by_id["client_download"]["title"], "开始"),
        ("dedicated_client", art_by_id["dedicated_client"]["title"], "开始"),
        ("false_positive", art_by_id["false_positive"]["title"], "封禁与申诉"),
        ("appeal_guide", art_by_id["appeal_guide"]["title"], "封禁与申诉"),
        ("punish_rules", art_by_id["punish_rules"]["title"], "封禁与申诉"),
        ("rules", f"检测能力（{rule_count} 类）", "封禁与申诉"),
        ("trouble", "常见问题速查", "封禁与申诉"),
        ("license", art_by_id["license"]["title"], "许可与条款"),
        ("terms", art_by_id["terms"]["title"], "许可与条款"),
        ("authors", art_by_id["authors"]["title"], "许可与条款"),
    ]
    for eid, title, group in order:
        if group != last_group:
            nav.append(f'<div class="nav-group">{esc(group)}</div>')
            last_group = group
        nav.append(f'<a class="nav-item" data-id="{eid}" href="#article/{eid}"><span>{esc(title)}</span></a>')
    nav_html = "\n".join(nav)

    ico_start = '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/></svg>'
    ico_rule = '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v15"/><path d="M5 7h14"/><path d="M7 7l-3 6.5h6z"/><path d="M17 7l-3 6.5h6z"/><path d="M8 20h8"/></svg>'
    ico_shield = '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l7 2.8v5.4c0 4.4-3 7.6-7 9.8-4-2.2-7-5.4-7-9.8V5.8z"/><path d="M8.8 12l2.3 2.3 4.3-4.5"/></svg>'
    ico_deploy = '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="5" width="16" height="5" rx="1.2"/><rect x="4" y="14" width="16" height="5" rx="1.2"/><path d="M8 7.5h.01M8 16.5h.01"/></svg>'
    ico_replay = '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M10 9l5 3-5 3z"/></svg>'
    ico_chat = '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8"/><path d="M8 12h5"/></svg>'
    ico_dl = '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11"/><path d="M7.5 11.5L12 16l4.5-4.5"/><path d="M5 19h14"/></svg>'
    ico_wrench = '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.7-3.7a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9z"/></svg>'

    # 首页（本服务器专版：先给服务器信息 + 玩家最关心的误报/申诉入口）
    home = server_tokens(f'''
<p class="lead"><b>欢迎来到本服务器</b>：这里是给<b>本服务器玩家</b>看的指南 —— 怎么进服、怎么装客户端、<b>被误判了怎么分辨</b>、<b>被封了怎么申诉</b>。</p>
<div class="cards">
  <a class="card" href="#article/player_guide"><b>{ico_start}新玩家上手指南</b><span>进服顺序、客户端、填玩家名、开始保护</span></a>
  <a class="card" href="#article/client_download"><b>{ico_dl}客户端下载</b><span>本服务器专用版：Windows 安装版 / 便携版 / Android / jar</span></a>
  <a class="card" href="#article/false_positive"><b>{ico_shield}误报怎么分辨</b><span>卡顿、传送、药水、滑翔、连跳…哪些情况像误判</span></a>
  <a class="card" href="#article/appeal_guide"><b>{ico_rule}被封了怎么申诉</b><span>申诉入口、怎么写、多久有结果、设备封禁</span></a>
  <a class="card" href="#article/punish_rules"><b>{ico_rule}处罚规则（玩家版）</b><span>哪些算外挂、封多久、阶梯加罚、只提示的情况</span></a>
  <a class="card" data-go="trouble"><b>{ico_wrench}常见问题速查</b><span>被踢、连不上、设备绑定、公告、更新</span></a>
</div>
<h2>本服务器信息</h2>
<table class="tbl"><tbody>
<tr><td style="width:180px"><b>服务器地址</b></td><td><code>%%SERVER_ADDR%%</code></td></tr>
<tr><td><b>封禁查询 / 申诉</b></td><td>%%PANEL_URL%%（在「封禁处理」里搜自己的玩家名）</td></tr>
</tbody></table>
<h2>玩家最常看的</h2>
<ul>
<li><b>进服顺序：</b>先打开专用客户端 → 填玩家名（与进服 ID 完全一致）→ 点「开始保护」看到「连接成功」→ 再进游戏。不带客户端约 6 秒后会被请出，并提示「[BedrockAC] 请运行反作弊客户端」。</li>
<li><b>觉得被误判：</b>先按「误报怎么分辨（自查）」核对当时情况（卡顿 / 传送 / 药水 / 滑翔 / 连跳 / 掉帧），再到面板对生效中的封禁点「申诉」。</li>
<li><b>申诉写法：</b>写清时间、当时在做什么、理由，可留联系方式；同一条封禁 24 小时内只能提交一次，已解封 / 已过期的记录不能申诉。</li>
<li><b>设备被封：</b>提示「[BedrockAC] 此设备已被封禁」说明封的是设备（机器码）；管理员解封对应记录时自动解除，长期未恢复请把玩家名、提示文字和时间发给管理员。</li>
</ul>
''')

    # ── 公开版专属导航 / 首页 / 故障排查（独立文档集，不含本服务器内容）──
    pub_by_id = {a["id"]: a for a in pub_articles}
    pub_nav_items = [
        ("help_home", "帮助首页", "入门"),
        ("p_guide", pub_by_id["p_guide"]["title"], "入门"),
        ("p_deploy", pub_by_id["p_deploy"]["title"], "入门"),
        ("p_versions", pub_by_id["p_versions"]["title"], "入门"),
        ("p_client_download", pub_by_id["p_client_download"]["title"], "入门"),
        ("rules", f"检测能力（{rule_count} 类）", "核心功能"),
        ("p_punish", pub_by_id["p_punish"]["title"], "核心功能"),
        ("p_replay", pub_by_id["p_replay"]["title"], "核心功能"),
        ("p_announce", pub_by_id["p_announce"]["title"], "核心功能"),
        ("p_client", pub_by_id["p_client"]["title"], "核心功能"),
        ("p_qq", pub_by_id["p_qq"]["title"], "核心功能"),
        ("p_detect", pub_by_id["p_detect"]["title"], "规则与说明"),
        ("p_platform", pub_by_id["p_platform"]["title"], "规则与说明"),
        ("trouble", "故障排查速查", "规则与说明"),
        ("license", pub_by_id["license"]["title"], "许可与条款"),
        ("terms", pub_by_id["terms"]["title"], "许可与条款"),
        ("authors", pub_by_id["authors"]["title"], "许可与条款"),
    ]
    pub_nav = []
    _lg = None
    for eid, title, group in pub_nav_items:
        if group != _lg:
            pub_nav.append(f'<div class="nav-group">{esc(group)}</div>')
            _lg = group
        _href = "#article/help_home" if eid == "help_home" else "#article/" + eid
        pub_nav.append(f'<a class="nav-item" data-id="{eid}" href="{_href}"><span>{esc(title)}</span></a>')
    pub_nav_html = "\n".join(pub_nav)

    pub_tb = ['<div class="tbl-wrap"><table class="tbl"><thead><tr><th style="width:240px">现象</th><th>处理 / 原因</th></tr></thead><tbody>']
    for q, a in PUBLIC_TROUBLESHOOTING:
        pub_tb.append(f'<tr><td><b>{inline(scrub_rule_ids(q))}</b></td><td>{inline(scrub_rule_ids(a))}</td></tr>')
    pub_tb.append("</tbody></table></div>")
    pub_trouble_html = "\n".join(pub_tb)

    pub_home = f'''
<p class="lead"><b>BedrockAC 主流公开版</b>（{VERSION}）：基岩版 Minecraft 的完整反作弊方案——服务端实时检测 + 封禁管理面板 + 可选专用客户端（Windows / Android / jar），支持 3D 回放证据、多端公告与 QQ 连接器。</p>
<div class="cards">
  <a class="card" href="#article/p_guide"><b>{ico_start}快速上手</b><span>面板功能、封禁 / 用户设备 / 处罚 / 公告 / 申诉 / 回放</span></a>
  <a class="card" href="#article/p_deploy"><b>{ico_deploy}服主部署教学</b><span>从零部署服务端、面板与客户端</span></a>
  <a class="card" href="#article/p_versions"><b>{ico_deploy}版本与获取方式</b><span>主流公开版内容、客户端渠道与获取说明</span></a>
  <a class="card" href="#article/p_punish"><b>{ico_rule}处罚规则</b><span>任何外挂一律封禁（3 秒内）；重复命中按阶梯加一层</span></a>
  <a class="card" href="#article/p_client_download"><b>{ico_dl}客户端下载</b><span>公开版直接下载；服务器版填本服客户端密钥解锁</span></a>
  <a class="card" data-go="rules"><b>{ico_shield}检测能力</b><span>查看全部 {rule_count} 类检测能力概述</span></a>
  <a class="card" href="#article/p_replay"><b>{ico_replay}3D 回放与证据</b><span>轨迹回放、周围方块与自动生成的 MP4 视频</span></a>
  <a class="card" href="#article/p_qq"><b>{ico_chat}QQ 连接器</b><span>QQ 群 / 私聊管理、通知与公告</span></a>
  <a class="card" data-go="trouble"><b>{ico_wrench}出问题先看这里</b><span>部署、客户端、回放与 QQ 常见问题</span></a>
</div>
<h2>常用入口</h2>
<table class="tbl"><tbody>
<tr><td style="width:170px"><b>获取方式</b></td><td>客户端密钥请向<b>所在服务器的服主/管理员</b>获取（每台服务器独立）；公开版客户端可在「客户端下载」页直接下载；源码与构建脚本见开源仓库 README</td></tr>
<tr><td><b>管理面板</b></td><td>部署后浏览器打开你的面板域名 → 「管理登录」→ 输入管理员密钥</td></tr>
<tr><td><b>玩家进服提示</b></td><td>每次进服看到「[BedrockAC] 本服务器已启用反作弊保护，继续游戏即表示同意接受客户端安全检测。」</td></tr>
<tr><td><b>控制台开关</b></td><td><code>fzbop on</code>：OP 豁免任何检测与处罚（默认）；<code>fzbop off</code>：OP 也按普通玩家检测与处罚</td></tr>
<tr><td><b>常用管理</b></td><td><code>/ban 玩家 原因</code>、<code>/unban 玩家</code>、<code>/kick 玩家 原因</code>、<code>/scriptevent ac:ban &lt;管理员密钥&gt;|玩家|原因</code></td></tr>
</tbody></table>
<h2>核心能力</h2>
<ul>
<li><b>零安装服务端检测：</b>移动 / 战斗 / 交互 / 数据包 / 服务端复现等检测对所有平台一致生效，进服即生效；无需玩家安装任何程序。</li>
<li><b>处罚规则：</b>任何外挂（含原「仅提示」类作弊规则）一律封禁 + 踢出，3 秒内完成；同一玩家之后每再次命中按阶梯往上加一层（1 分钟 → 10 分钟 → 1 小时 → 1 天 → 1 个月 → 1 年 → 永久封禁）；仅纯辅助信息与卡顿降级只提示。</li>
<li><b>玩家告知：</b>提示以 <code>[BedrockAC]</code> 开头，只告知模糊违规分类（移动 / 战斗 / 数据包 / 交互 / 操作特征 / 客户端环境 / 异常行为）与时长，不显示信誉分、检测项名称、评分或阈值。</li>
<li><b>3D 回放与视频：</b>封禁前轨迹 + 周围方块快照生成 3D 回放，管理面板打开时自动为新的封禁生成 MP4 并挂到记录，可直接播放 / 下载。</li>
<li><b>公告与 QQ 连接器：</b>公告可推送面板 / 帮助中心 / 客户端 / QQ，不依赖游戏服务器；QQ 连接器支持私聊与群内管理、通知与公告。</li>
<li><b>专用客户端（可选）：</b>Windows / Android / jar 三平台，公开版 / 服务器版两套公开渠道；设备绑定（手机 + 电脑各一台）、环境检测、悬浮窗、检查更新与公告接收。</li>
<li><b>OP 豁免：</b><code>fzbop on</code>（默认）时 OP 不受检测与封禁；自检按钮会绕过豁免执行测试。</li>
</ul>
'''

    art_json = []
    for a in articles:
        art_json.append({"id": a["id"], "title": a["title"], "html": a["html"]})
    pub_art_json = []
    for a in pub_articles:
        pub_art_json.append({"id": a["id"], "title": a["title"], "html": a["html"]})
    data_js = json.dumps({
        "version": VERSION,
        "rules": rules,
        "articles": art_json,
        "publicArticles": pub_art_json,
        "navHtml": nav_html,
        "publicNavHtml": pub_nav_html,
        "rulesHtml": rules_html,
        "troubleHtml": trouble_html,
        "publicTroubleHtml": pub_trouble_html,
        "homeHtml": home,
        "publicHomeHtml": pub_home,
    }, ensure_ascii=False).replace("</script", "<\\/script")

    tmpl = f'''<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>BedrockAC 帮助中心 {VERSION}</title>
<style>
:root{{--bg:#f6f8fa;--card:#fff;--line:#dfe3e8;--text:#24292e;--muted:#6a737d;--primary:#0275d8;--primary-d:#025aa5;}}
*{{box-sizing:border-box}}
body{{margin:0;font:14px/1.65 -apple-system,"Segoe UI","Microsoft YaHei",sans-serif;background:var(--bg);color:var(--text)}}
header{{background:var(--primary);color:#fff;padding:10px 16px;position:sticky;top:0;z-index:20;box-shadow:0 1px 4px rgba(0,0,0,.15)}}
.hwrap{{max-width:1180px;margin:0 auto;display:flex;align-items:center;gap:14px;flex-wrap:wrap}}
.brand{{font-size:19px;font-weight:700;color:#fff;text-decoration:none;white-space:nowrap}}
.brand span{{font-size:12px;font-weight:400;opacity:.85;margin-left:6px}}
.searchbox{{flex:1;min-width:220px;position:relative}}
.searchbox input{{width:100%;padding:8px 12px;border-radius:5px;border:0;font:inherit;outline:none}}
.searchres{{position:absolute;left:0;right:0;top:40px;background:#fff;color:var(--text);border:1px solid var(--line);border-radius:6px;box-shadow:0 6px 22px rgba(0,0,0,.18);max-height:60vh;overflow:auto;display:none;z-index:30}}
.searchres .sr-item{{padding:7px 12px;cursor:pointer;border-bottom:1px solid #f0f0f0;display:flex;gap:8px;align-items:baseline}}
.searchres .sr-item:hover{{background:#eef6ff}}
.searchres .sr-kind{{font-size:11px;color:var(--muted);min-width:34px}}
.searchres .sr-snip{{color:var(--muted);font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1}}
.searchres .sr-title{{font-weight:600}}
.hint{{font-size:12px;opacity:.85;white-space:nowrap}}
.newhelp-link{{color:#fff;font-size:12.5px;font-weight:600;text-decoration:none;border:1px solid rgba(255,255,255,.55);border-radius:4px;padding:3px 9px;white-space:nowrap}}
.newhelp-link:hover{{background:rgba(255,255,255,.15);text-decoration:none}}
.edition-switch{{display:flex;align-items:center;gap:6px;background:rgba(255,255,255,.16);padding:4px 8px;border-radius:5px;white-space:nowrap}}
.edition-switch .es-label{{font-size:12px;opacity:.92}}
.edition-switch select{{border:1px solid rgba(255,255,255,.5);background:#fff;color:#24292e;border-radius:4px;padding:3px 6px;font:inherit;font-size:12.5px;cursor:pointer;outline:none}}
.edition-banner{{background:#0f172a;color:#e2e8f0;border-radius:6px;padding:10px 13px;font-size:12.5px;line-height:1.75;margin:0 0 14px}}
.edition-banner b{{color:#fff}}
.edition-banner .eb-tag{{display:inline-block;background:#fff;color:#0f172a;font-weight:700;font-size:11px;padding:1px 7px;border-radius:10px;margin-right:6px}}
.layout{{max-width:1180px;margin:16px auto;display:flex;gap:16px;padding:0 14px;align-items:flex-start}}
aside{{width:250px;flex:0 0 250px;background:var(--card);border:1px solid var(--line);border-radius:6px;padding:8px;max-height:calc(100vh - 96px);overflow:auto;position:sticky;top:66px}}
.nav-group{{font-size:11px;color:var(--muted);letter-spacing:.08em;margin:10px 6px 4px;text-transform:uppercase}}
.nav-item{{display:block;padding:6px 9px;border-radius:4px;color:var(--text);text-decoration:none;font-size:13px}}
.nav-item:hover{{background:#eef6ff}}
.nav-item.active{{background:var(--primary);color:#fff}}
main{{flex:1;min-width:0;background:var(--card);border:1px solid var(--line);border-radius:6px;padding:22px 26px;min-height:60vh}}
main h1{{font-size:22px;margin:0 0 12px}}
main h2{{font-size:18px;margin:24px 0 8px;padding-bottom:5px;border-bottom:1px solid var(--line)}}
main h3{{font-size:15px;margin:18px 0 6px}}
main h4{{font-size:14px;margin:14px 0 4px}}
main p{{margin:8px 0}}
main code{{background:#f0f3f6;border:1px solid #e1e4e8;border-radius:3px;padding:1px 5px;font-family:ui-monospace,Consolas,monospace;font-size:12.5px}}
main pre{{background:#f6f8fa;border:1px solid var(--line);border-radius:5px;padding:10px 12px;overflow:auto}}
main pre code{{background:none;border:0;padding:0}}
main blockquote{{margin:10px 0;padding:8px 12px;border-left:4px solid var(--primary);background:#f1f8ff;color:#3b4a5a}}
main ul,main ol{{padding-left:22px}}
a{{color:var(--primary)}}
.tbl{{width:100%;border-collapse:collapse;margin:10px 0;font-size:13px}}
.tbl th,.tbl td{{border:1px solid var(--line);padding:6px 8px;vertical-align:top;text-align:left}}
.tbl thead th{{background:#f7f9fb}}
.tbl tr:nth-child(even) td{{background:#fbfcfd}}
.tbl .num{{text-align:right;white-space:nowrap}}
.tbl-wrap{{overflow:auto}}
.lead{{background:#f1f8ff;border:1px solid #cfe6ff;border-radius:6px;padding:10px 14px}}
.cards{{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px;margin:14px 0}}
.card{{display:block;border:1px solid var(--line);border-radius:6px;padding:12px;text-decoration:none;color:var(--text);cursor:pointer;background:#fff}}
.card:hover{{border-color:var(--primary);box-shadow:0 2px 8px rgba(2,117,216,.15)}}
.card b{{display:flex;align-items:center;gap:8px;margin-bottom:4px;font-size:14.5px}}
.card .ico{{width:20px;height:20px;flex:0 0 20px;color:var(--text);display:block}}
.card span{{color:var(--muted);font-size:12.5px}}
.muted{{color:var(--muted)}}
.rules-head{{margin:6px 0 10px}}
.rule-search{{width:100%;padding:8px 12px;border:1px solid var(--line);border-radius:5px;font:inherit}}
.grp{{margin-top:18px}}
.cnt{{font-weight:400;color:var(--muted);font-size:12px;margin-left:6px}}
.hl{{background:#fff3b0}}
.dl-center{{margin:10px 0 4px}}
.dl-section{{margin:14px 0 18px}}
.dl-head{{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;margin:0 0 8px}}
.dl-head h3{{margin:0;font-size:15.5px}}
.dl-sub{{color:var(--muted);font-size:12.5px}}
.dl-grid{{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:10px}}
.dl-card{{display:flex;flex-direction:column;gap:5px;border:1px solid var(--line);border-radius:8px;padding:12px;text-decoration:none;color:var(--text);background:#fff}}
.dl-card:hover{{border-color:var(--primary);box-shadow:0 2px 10px rgba(2,117,216,.15)}}
.dl-name{{display:flex;align-items:center;gap:6px;font-size:14.5px}}
.dl-name em{{font-style:normal;font-size:11px;color:var(--muted);border:1px solid var(--line);border-radius:3px;padding:0 5px}}
.dl-note{{color:var(--muted);font-size:12.5px}}
.dl-meta{{color:var(--muted);font-size:11.5px;font-family:ui-monospace,Consolas,monospace;word-break:break-all}}
.dl-btn{{align-self:flex-start;margin-top:4px;background:var(--primary);color:#fff !important;border-radius:5px;padding:4px 14px;font-size:12.5px;text-decoration:none}}
.dl-card:hover .dl-btn{{background:var(--primary-d)}}
.dl-tip{{margin-top:8px;font-size:12px}}
.dl-gate{{display:flex;flex-wrap:wrap;gap:8px;align-items:center;background:#f7f9fb;border:1px solid var(--line);border-radius:6px;padding:10px 12px}}
.dl-gate input{{flex:1;min-width:220px;padding:7px 10px;border:1px solid var(--line);border-radius:5px;font:inherit}}
.dl-gate button{{padding:7px 14px;border:0;border-radius:5px;background:var(--primary);color:#fff;font:inherit;font-size:13px;cursor:pointer}}
.dl-gate button:hover{{background:var(--primary-d)}}
.dl-msg{{font-size:12.5px;color:var(--muted)}}
.dl-msg.ok{{color:#1a7f37}}
.dl-msg.err{{color:#c62828}}
footer{{max-width:1180px;margin:10px auto 30px;padding:0 14px;color:var(--muted);font-size:12px;text-align:center}}
@media(max-width:820px){{.layout{{flex-direction:column;padding:0 8px}}aside{{width:100%;flex:auto;position:static;max-height:none;display:flex;flex-wrap:wrap;gap:4px}}.nav-group{{width:100%}}main{{padding:16px}}}}
</style>
</head>
<body>
<header><div class="hwrap">
  <a class="brand" href="#article/home">BedrockAC 帮助中心 <span>{VERSION}</span></a>
  <div class="searchbox">
    <input id="q" placeholder="搜索帮助：封禁、梯度处罚、fzbop、申诉、版本、踢人…（按 / 聚焦）" autocomplete="off">
    <div class="searchres" id="sr"></div>
  </div>
  <div class="edition-switch">
    <span class="es-label">文档版本</span>
    <select id="editionSel" title="切换文档版本：本服务器专版 / 主流公开版">
      <option value="server">本服务器专版</option>
      <option value="public">主流公开版</option>
    </select>
  </div>
  <a class="newhelp-link" href="/help/v2" title="切换到新版帮助界面（Simpfun Console 风格）">✦ 新版界面</a>
  <div class="hint">插件帮助文档 · {rule_count} 类检测能力</div>
</div></header>
<div class="layout">
  <aside id="nav"></aside>
  <main id="content"></main>
</div>
<footer>BedrockAC 帮助中心 {VERSION} · © 2026 BedrockAC · <a href="#article/license">许可协议</a> · <a href="#article/terms">服务条款</a> · <a href="#article/authors">作者署名</a><br>内容随版本更新 · 检测判据与阈值以管理端为准，不对外公开</footer>
<script>
const DATA = {data_js};
/*__MAIN_JS__*/
</script>
</body>
</html>'''
    tmpl = tmpl.replace("43 条", str(len(rules)) + " 条")
    tmpl = tmpl.replace("{rule_count}", str(len(rules)))
    tmpl = tmpl.replace("/*__MAIN_JS__*/", MAIN_JS)
    ann_html = """<div id="annBanner" style="display:none;padding:9px 16px;font-size:13px;line-height:1.55;"></div>
<script>
(function(){
  function esc(s){ const d=document.createElement('div'); d.textContent=s||''; return d.innerHTML; }
  async function loadAnn(){
    try{
      const r=await fetch('/api/public/announce',{cache:'no-store'}); const j=await r.json(); const a=j&&j.announce;
      const el=document.getElementById('annBanner'); if(!el) return;
      if(typeof EDITION!=='undefined' && EDITION==='public'){ el.style.display='none'; return; }
      if(!a || localStorage.getItem('ba_ann_dismiss')===a.id){ el.style.display='none'; return; }
      const c={info:['#e8f4ff','#0b3d66','#b8daff'],important:['#fff8e1','#7a4b00','#ffe08a'],urgent:['#ffecec','#8a1f1f','#f5b5b5']}[a.level]||['#e8f4ff','#0b3d66','#b8daff'];
      el.style.display='flex'; el.style.background=c[0]; el.style.color=c[1]; el.style.borderBottom='2px solid '+c[2]; el.style.gap='10px'; el.style.alignItems='flex-start';
      el.innerHTML='<div style="flex:1;min-width:0"><b>'+((a.level==='urgent')?'【紧急】':(a.level==='important')?'【重要】':'')+'公告 · '+esc(a.title)+'</b><div style="white-space:pre-wrap;margin-top:3px">'+esc(a.content)+'</div></div><button id="annClose" style="border:0;background:transparent;font-size:20px;line-height:1;cursor:pointer;color:inherit">×</button>';
      document.getElementById('annClose').onclick=function(){ localStorage.setItem('ba_ann_dismiss', a.id); el.style.display='none'; };
    }catch(e){}
  }
  window.__loadAnn=loadAnn; loadAnn(); setInterval(loadAnn, 30000);
})();
</script>
"""
    tmpl = tmpl.replace("<body>", "<body>\n" + ann_html, 1)
    html_page._data_js = data_js
    return tmpl


# 公开帮助页红线：不得出现接口路径/源码文件名/签名与协议字段/内部常量/规则 ID 等实现细节
_FORBIDDEN = [
    ".mjs", ".java", ".cs", "keys.local", "ADMIN_KEY", "BDS_KEY", "CLIENT_KEY",
    "ContentLog", "acHandshake", "deviceClass", "scanPolicy", "machineCode", "HMAC", "nonce",
    "SHA-256", "getBlock", "RULE_CATALOG", "punish-policy", "build_help", "worker/", "bds-bridge/",
    "build/构建文件", "docs/", "tests/", "ms_scan", "libanort", "libanogs", "__acinfo", "platform.js",
    "ac-core", "replay-verify", "GET ", "POST ",
]
_LEAK_RE = re.compile(r"\b(?:move|combat|packet|use|replay|fp|env|root|emu|dbg|hook|proc|ace|mem|desk|sig|client)\.[a-z0-9_]+\b", re.I)


def public_leak_check(page):
    hits = [w for w in _FORBIDDEN if w in page]
    hits += sorted(set(m.group(0) for m in _LEAK_RE.finditer(page)))
    return hits

# ── 新版帮助页（Simpfun Console 风格；与旧版 /help 并存，输出 help/v2.html，Worker 路由 /help/v2）──
V2_TMPL = r"""<!doctype html>
<html lang="zh-CN" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>BedrockAC 帮助中心 __VERSION__</title>
<script>
/* 首帧前定主题（与面板共用 bb_ui_theme，避免刷新闪烁与二次整页重绘） */
(function () {
  try {
    var m = localStorage.getItem('bb_ui_theme') || 'system';
    if (m === 'system') m = (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', m === 'dark' ? 'dark' : 'light');
  } catch (e) { }
})();
</script>
<style>
/* ══ BedrockAC 帮助中心 · 新版界面（Simpfun Console 风格，与 /help 旧版并存）══ */
:root{
  --sf-primary:#00c16a; --sf-primary-50:#effdf5; --sf-primary-400:#00dc82; --sf-primary-600:#00a155;
  --sf-primary-soft:rgba(0,193,106,.10);
  --sf-info:#2b7fff; --sf-warning:#f0b100; --sf-error:#fb2c36;
  --sf-text:#171717; --sf-text-toned:#404040; --sf-text-muted:#737373; --sf-text-dimmed:#90a1b9;
  --sf-bg:#ffffff; --sf-bg-muted:#fafafa; --sf-bg-elevated:#f5f5f5;
  --sf-border:#e5e5e5; --sf-border-accented:#d4d4d4;
  --sf-radius-md:6px; --sf-radius-lg:8px; --sf-radius-xl:12px;
  --sf-header-h:64px; --sf-container:1280px; --sf-sidebar-w:252px;
  --sf-font-sans:"Public Sans","PingFang SC","Microsoft YaHei",sans-serif;
  --sf-font-mono:"JetBrains Mono","Consolas",monospace;
  --sf-ring:0 0 0 3px rgba(0,193,106,.25);
  color-scheme:light;
}
html[data-theme="dark"]{
  --sf-bg:#0a0a0a; --sf-bg-muted:#171717; --sf-bg-elevated:#262626;
  --sf-text:#fafafa; --sf-text-toned:#d4d4d4; --sf-text-muted:#a3a3a3; --sf-text-dimmed:#737373;
  --sf-border:#262626; --sf-border-accented:#404040;
  color-scheme:dark;
}
*{box-sizing:border-box}
html,body{margin:0;padding:0}
body{background:var(--sf-bg);color:var(--sf-text);font:14px/1.65 var(--sf-font-sans);-webkit-font-smoothing:antialiased}
a{color:var(--sf-primary-600);text-decoration:none}
a:hover{text-decoration:underline}
html[data-theme="dark"] .site-foot a{color:var(--sf-primary-400)}
::-webkit-scrollbar{width:10px;height:10px}
::-webkit-scrollbar-thumb{background:var(--sf-border-accented);border-radius:9999px}

/* 壳层 */
.app{display:flex;min-height:100vh}
.sidebar{position:fixed;left:0;top:0;bottom:0;width:var(--sf-sidebar-w);display:flex;flex-direction:column;background:var(--sf-bg);border-right:1px solid var(--sf-border);z-index:40}
.sb-head{height:var(--sf-header-h);display:flex;align-items:center;gap:10px;padding:0 16px;border-bottom:1px solid var(--sf-border);flex:0 0 auto}
.sb-logo{width:30px;height:30px;border-radius:8px;background:var(--sf-primary);color:#fff;display:flex;align-items:center;justify-content:center;font-weight:900;font-size:15px;box-shadow:0 6px 14px rgba(0,193,106,.30)}
.sb-title{display:flex;flex-direction:column;line-height:1.2}
.sb-name{font-weight:700;font-size:14.5px}
.sb-sub{font-size:9.5px;font-weight:700;letter-spacing:.09em;text-transform:uppercase;color:var(--sf-text-muted)}
.sb-nav{flex:1;overflow:auto;padding:8px 8px 12px}
.sb-foot{border-top:1px solid var(--sf-border);padding:8px;display:flex;flex-direction:column;gap:2px;flex:0 0 auto}
.sb-foot a{display:flex;align-items:center;gap:8px;padding:7px 10px;border-radius:var(--sf-radius-md);font-size:12.5px;color:var(--sf-text-muted)}
.sb-foot a:hover{background:var(--sf-bg-elevated);color:var(--sf-text);text-decoration:none}
.sb-foot a.active{color:var(--sf-text)}
.main{flex:1;min-width:0;margin-left:var(--sf-sidebar-w);display:flex;flex-direction:column;min-height:100vh}
.topbar{position:sticky;top:0;z-index:30;height:var(--sf-header-h);flex:0 0 auto;display:flex;align-items:center;gap:12px;padding:0 24px;border-bottom:1px solid var(--sf-border);background:var(--sf-bg)}
.crumb{font-size:13px;color:var(--sf-text-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.crumb b{color:var(--sf-text);font-weight:600}
.top-actions{margin-left:auto;display:flex;align-items:center;gap:8px;flex:0 0 auto}
.icon-btn{display:inline-flex;align-items:center;justify-content:center;width:34px;height:34px;border-radius:8px;border:1px solid var(--sf-border-accented);background:var(--sf-bg);color:var(--sf-text);cursor:pointer}
.icon-btn:hover{background:var(--sf-bg-elevated)}
.icon-btn svg{width:16px;height:16px}
.icon-btn .i-moon{display:none}
html[data-theme="dark"] .icon-btn .i-sun{display:none}
html[data-theme="dark"] .icon-btn .i-moon{display:block}
.edition-sel{padding:7px 10px;font:12.5px var(--sf-font-sans);color:var(--sf-text);background:var(--sf-bg);border:1px solid var(--sf-border-accented);border-radius:var(--sf-radius-md);cursor:pointer;outline:none;max-width:150px}
.edition-sel:focus{border-color:var(--sf-primary);box-shadow:var(--sf-ring)}
#navToggle{display:none}
.content{width:100%;max-width:var(--sf-container);margin:0 auto;padding:22px 24px 10px;flex:1}
.site-foot{max-width:var(--sf-container);width:100%;margin:0 auto;padding:6px 24px 26px;color:var(--sf-text-muted);font-size:12px;text-align:left}
#sbOverlay{position:fixed;inset:0;background:rgba(10,10,10,.45);z-index:39;display:none}
@media (max-width:1024px){
  .sidebar{transform:translateX(-100%);box-shadow:0 0 40px rgba(0,0,0,.16);transition:transform .2s ease}
  body.sb-open .sidebar{transform:none}
  body.sb-open #sbOverlay{display:block}
  .main{margin-left:0}
  #navToggle{display:inline-flex}
  .topbar{padding:0 14px;gap:8px}
  .content{padding:14px}
  .site-foot{padding:6px 14px 22px}
  .crumb{display:none}
}

/* 搜索框 */
.searchbox{flex:1;max-width:520px;position:relative;min-width:0}
.searchbox input{width:100%;padding:8px 12px;font:13.5px var(--sf-font-sans);color:var(--sf-text);background:var(--sf-bg-muted);border:1px solid var(--sf-border-accented);border-radius:var(--sf-radius-md);outline:none;transition:border-color .15s,box-shadow .15s}
.searchbox input:focus{border-color:var(--sf-primary);box-shadow:var(--sf-ring);background:var(--sf-bg)}
.searchbox input::placeholder{color:var(--sf-text-dimmed)}
.searchres{position:absolute;left:0;right:0;top:42px;background:var(--sf-bg);color:var(--sf-text);border:1px solid var(--sf-border);border-radius:var(--sf-radius-lg);box-shadow:0 14px 34px rgba(0,0,0,.16);max-height:60vh;overflow:auto;display:none;z-index:50}
.sr-item{padding:8px 12px;cursor:pointer;border-bottom:1px solid var(--sf-border);display:flex;gap:8px;align-items:baseline}
.sr-item:last-child{border-bottom:0}
.sr-item:hover{background:var(--sf-bg-muted)}
.sr-kind{font-size:11px;color:var(--sf-text-muted);min-width:34px;flex:0 0 auto}
.sr-title{font-weight:600;font-size:13px}
.sr-snip{color:var(--sf-text-muted);font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1}

/* 侧栏导航（由 DATA.navHtml 渲染） */
.nav-group{font-size:10px;font-weight:700;letter-spacing:.09em;text-transform:uppercase;color:var(--sf-text-muted);padding:14px 10px 6px}
.nav-item{display:block;padding:7px 10px;border-radius:var(--sf-radius-md);color:var(--sf-text-toned);font-size:13.5px;font-weight:500;margin-bottom:2px}
.nav-item:hover{background:var(--sf-bg-elevated);color:var(--sf-text);text-decoration:none}
.nav-item.active{background:var(--sf-primary-soft);color:var(--sf-primary-600);font-weight:600}
html[data-theme="dark"] .nav-item.active{color:var(--sf-primary-400);background:rgba(0,193,106,.14)}

/* 文章卡片 */
.doc-card{background:var(--sf-bg);border:1px solid var(--sf-border);border-radius:var(--sf-radius-lg);padding:26px 30px;min-height:60vh}
.doc-card h1{font-size:25px;line-height:1.25;font-weight:800;letter-spacing:-.015em;margin:0 0 14px}
.doc-card h2{font-size:17.5px;font-weight:700;margin:26px 0 8px;padding-bottom:6px;border-bottom:1px solid var(--sf-border)}
.doc-card h3{font-size:15px;font-weight:600;margin:18px 0 6px}
.doc-card h4{font-size:13.5px;font-weight:600;margin:14px 0 4px}
.doc-card p{margin:8px 0}
.doc-card hr{border:0;border-top:1px solid var(--sf-border);margin:18px 0}
.doc-card code{font-family:var(--sf-font-mono);font-size:12.5px;background:var(--sf-bg-elevated);border-radius:4px;padding:1px 5px}
.doc-card pre{background:var(--sf-bg-elevated);border:1px solid var(--sf-border);border-radius:var(--sf-radius-md);padding:10px 12px;overflow:auto}
.doc-card pre code{background:none;padding:0}
.doc-card blockquote{margin:10px 0;padding:9px 14px;border-left:3px solid var(--sf-primary);background:var(--sf-primary-soft);border-radius:0 var(--sf-radius-md) var(--sf-radius-md) 0;color:var(--sf-text-toned)}
.doc-card ul,.doc-card ol{padding-left:22px}
.doc-card li{margin:3px 0}
.muted{color:var(--sf-text-muted)}
.hl{background:rgba(240,177,0,.35);border-radius:2px}

/* 表格 */
.tbl-wrap{overflow:auto}
.doc-card .tbl,.doc-card table{width:100%;border-collapse:collapse;margin:10px 0;font-size:13px}
.doc-card .tbl th,.doc-card .tbl td,.doc-card table th,.doc-card table td{border:1px solid var(--sf-border);padding:7px 10px;text-align:left;vertical-align:top}
.doc-card .tbl thead th,.doc-card table thead th{background:var(--sf-bg-muted);font-weight:600;font-size:12px}
.tbl .num{text-align:right;white-space:nowrap}

/* 首页 */
.lead{background:var(--sf-primary-soft);border:1px solid rgba(0,193,106,.28);border-radius:var(--sf-radius-lg);padding:12px 16px;margin:0 0 14px}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:12px;margin:14px 0}
.card{display:block;border:1px solid var(--sf-border);border-radius:var(--sf-radius-lg);padding:14px 16px;color:var(--sf-text);cursor:pointer;background:var(--sf-bg)}
.card:hover{border-color:rgba(0,193,106,.55);text-decoration:none}
.card b{display:flex;align-items:center;gap:8px;margin-bottom:4px;font-size:14px;font-weight:600}
.card .ico{width:18px;height:18px;flex:0 0 18px;color:var(--sf-primary-600);display:block}
.card span{color:var(--sf-text-muted);font-size:12.5px}

/* 版本横幅 */
.edition-banner{background:var(--sf-bg-muted);border:1px solid var(--sf-border);border-radius:var(--sf-radius-lg);padding:10px 14px;font-size:12.5px;line-height:1.75;margin:0 0 16px;color:var(--sf-text-toned)}
.edition-banner b{color:var(--sf-text)}
.edition-banner .eb-tag{display:inline-block;background:var(--sf-primary-soft);color:var(--sf-primary-600);font-weight:700;font-size:11px;padding:1px 8px;border-radius:9999px;margin-right:6px;border:1px solid rgba(0,193,106,.3)}
html[data-theme="dark"] .edition-banner .eb-tag{color:var(--sf-primary-400)}

/* 检测能力页 */
.rules-head{margin:6px 0 12px}
.rule-search{width:100%;padding:9px 12px;font:13.5px var(--sf-font-sans);color:var(--sf-text);background:var(--sf-bg);border:1px solid var(--sf-border-accented);border-radius:var(--sf-radius-md);outline:none}
.rule-search:focus{border-color:var(--sf-primary);box-shadow:var(--sf-ring)}
.grp{margin-top:18px}
.cnt{font-weight:400;color:var(--sf-text-muted);font-size:12px;margin-left:6px}

/* 客户端下载 */
.dl-center{margin:10px 0 4px}
.dl-section{margin:14px 0 20px}
.dl-head{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;margin:0 0 8px}
.dl-head h3{margin:0;font-size:15.5px}
.dl-sub{color:var(--sf-text-muted);font-size:12.5px}
.dl-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px}
.dl-card{display:flex;flex-direction:column;gap:5px;border:1px solid var(--sf-border);border-radius:var(--sf-radius-lg);padding:14px;color:var(--sf-text);background:var(--sf-bg)}
.dl-card:hover{border-color:rgba(0,193,106,.55);text-decoration:none}
.dl-name{display:flex;align-items:center;gap:6px;font-size:14.5px}
.dl-name em{font-style:normal;font-size:11px;color:var(--sf-text-muted);border:1px solid var(--sf-border);border-radius:4px;padding:0 5px}
.dl-note{color:var(--sf-text-muted);font-size:12.5px}
.dl-meta{color:var(--sf-text-muted);font-size:11.5px;font-family:var(--sf-font-mono);word-break:break-all}
.dl-btn{align-self:flex-start;margin-top:4px;background:var(--sf-primary);color:#fff!important;border-radius:var(--sf-radius-md);padding:4px 14px;font-size:12.5px}
.dl-card:hover .dl-btn{background:rgba(0,193,106,.8)}
.dl-tip{margin-top:8px;font-size:12px}
.dl-gate{display:flex;flex-wrap:wrap;gap:8px;align-items:center;background:var(--sf-bg-muted);border:1px solid var(--sf-border);border-radius:var(--sf-radius-lg);padding:10px 12px}
.dl-gate input{flex:1;min-width:220px;padding:8px 10px;font:13.5px var(--sf-font-sans);color:var(--sf-text);background:var(--sf-bg);border:1px solid var(--sf-border-accented);border-radius:var(--sf-radius-md);outline:none}
.dl-gate input:focus{border-color:var(--sf-primary);box-shadow:var(--sf-ring)}
.dl-gate button{padding:8px 14px;border:0;border-radius:var(--sf-radius-md);background:var(--sf-primary);color:#fff;font:500 13px var(--sf-font-sans);cursor:pointer}
.dl-gate button:hover{background:rgba(0,193,106,.8)}
.dl-msg{font-size:12.5px;color:var(--sf-text-muted)}
.dl-msg.ok{color:var(--sf-primary-600)}
.dl-msg.err{color:var(--sf-error)}

/* 公告条 */
.ann-bar{align-items:flex-start;gap:10px;margin:0 0 14px;padding:11px 14px;border-radius:var(--sf-radius-lg);font-size:13px;line-height:1.55;border:1px solid rgba(43,127,255,.28);background:rgba(43,127,255,.08);color:var(--sf-text)}
.ann-bar.ann-important{border-color:rgba(240,177,0,.38);background:rgba(240,177,0,.12)}
.ann-bar.ann-urgent{border-color:rgba(251,44,54,.38);background:rgba(251,44,54,.10)}
.ann-body{flex:1;min-width:0}
.ann-text{white-space:pre-wrap;margin-top:3px}
.ann-x{border:0;background:transparent;font-size:19px;line-height:1;cursor:pointer;color:inherit;flex:0 0 auto}

@media (max-width:640px){
  .doc-card{padding:16px}
  .doc-card h1{font-size:21px}
  .edition-sel{max-width:108px}
}
</style>
</head>
<body>
<div class="app">
  <aside class="sidebar" id="helpSidebar" aria-label="帮助文档导航">
    <div class="sb-head">
      <div class="sb-logo">B</div>
      <div class="sb-title"><span class="sb-name">BedrockAC 帮助</span><span class="sb-sub">帮助中心 · __VERSION__</span></div>
    </div>
    <nav class="sb-nav" id="nav"></nav>
    <div class="sb-foot">
      <a href="/help" title="切换到旧版帮助界面">
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="7" height="9" x="3" y="3" rx="1"/><rect width="7" height="5" x="14" y="3" rx="1"/><rect width="7" height="9" x="14" y="12" rx="1"/><rect width="7" height="5" x="3" y="16" rx="1"/></svg>旧版帮助
      </a>
      <a href="/v2" title="打开管理面板（新版界面）">
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18"/></svg>管理面板
      </a>
    </div>
  </aside>
  <div id="sbOverlay"></div>
  <div class="main">
    <header class="topbar">
      <button class="icon-btn" id="navToggle" type="button" title="打开文档目录" aria-label="打开文档目录"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="4" x2="20" y1="6" y2="6"/><line x1="4" x2="20" y1="12" y2="12"/><line x1="4" x2="20" y1="18" y2="18"/></svg></button>
      <div class="crumb">帮助中心 / <b id="topTitle">帮助首页</b></div>
      <div class="searchbox">
        <input id="q" placeholder="搜索帮助：封禁、梯度处罚、fzbop、申诉、版本、踢人…（按 / 聚焦）" autocomplete="off">
        <div class="searchres" id="sr"></div>
      </div>
      <div class="top-actions">
        <select id="editionSel" class="edition-sel" title="切换文档版本：本服务器专版 / 主流公开版">
          <option value="server">本服务器专版</option>
          <option value="public">主流公开版</option>
        </select>
        <button class="icon-btn" id="themeBtn" type="button" title="切换主题" aria-label="切换主题">
          <svg class="i-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>
          <svg class="i-moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z"/></svg>
        </button>
      </div>
    </header>
    <main class="content">
      <div id="annBanner" class="ann-bar" style="display:none"></div>
      <article class="doc-card" id="content"></article>
    </main>
    <footer class="site-foot">BedrockAC 帮助中心 __VERSION__ · © 2026 BedrockAC · <a href="#article/license">许可协议</a> · <a href="#article/terms">服务条款</a> · <a href="#article/authors">作者署名</a><br>内容随版本更新 · 检测判据与阈值以管理端为准，不对外公开</footer>
  </div>
</div>
<script>
const DATA = __DATA_JS__;
/*__MAIN_JS__*/
</script>
<script>
/* 新版壳层：主题切换（light / dark / system，与面板共用 bb_ui_theme）+ 移动端抽屉 + 公告条 */
(function () {
  var docEl = document.documentElement, mode = 'system';
  try { mode = localStorage.getItem('bb_ui_theme') || 'system'; } catch (e) { }
  function resolve(m) {
    if (m === 'system') { try { return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'; } catch (e) { return 'light'; } }
    return m === 'dark' ? 'dark' : 'light';
  }
  var btn = document.getElementById('themeBtn'), names = { light: '浅色', dark: '深色', system: '跟随系统' };
  function apply() { docEl.setAttribute('data-theme', resolve(mode)); if (btn) btn.title = '主题：' + names[mode] + '（点击切换）'; }
  apply();
  if (btn) btn.onclick = function () {
    mode = mode === 'system' ? 'light' : (mode === 'light' ? 'dark' : 'system');
    try { localStorage.setItem('bb_ui_theme', mode); } catch (e) { }
    apply();
  };
  var tgl = document.getElementById('navToggle'), ov = document.getElementById('sbOverlay');
  function closeSb() { document.body.classList.remove('sb-open'); }
  if (tgl) tgl.onclick = function () { document.body.classList.toggle('sb-open'); };
  if (ov) ov.onclick = closeSb;
  var navEl = document.getElementById('nav');
  if (navEl) navEl.addEventListener('click', function (ev) { if (ev.target.closest('.nav-item')) closeSb(); });
})();
(function () {
  function esc(s) { var d = document.createElement('div'); d.textContent = s || ''; return d.innerHTML; }
  var LEVEL_CN = { urgent: '【紧急】', important: '【重要】' };
  async function loadAnn() {
    try {
      var r = await fetch('/api/public/announce', { cache: 'no-store' }); var j = await r.json(); var a = j && j.announce;
      var el = document.getElementById('annBanner'); if (!el) return;
      if (typeof EDITION !== 'undefined' && EDITION === 'public') { el.style.display = 'none'; return; }
      if (!a || localStorage.getItem('ba_ann_dismiss') === a.id) { el.style.display = 'none'; return; }
      var lv = (a.level === 'important' || a.level === 'urgent') ? a.level : 'info';
      el.className = 'ann-bar ann-' + lv; el.style.display = 'flex';
      el.innerHTML = '<div class="ann-body"><b>' + (LEVEL_CN[lv] || '') + '公告 · ' + esc(a.title) + '</b><div class="ann-text">' + esc(a.content) + '</div></div><button class="ann-x" id="annClose" type="button" title="关闭">×</button>';
      document.getElementById('annClose').onclick = function () { localStorage.setItem('ba_ann_dismiss', a.id); el.style.display = 'none'; };
    } catch (e) { }
  }
  loadAnn(); setInterval(loadAnn, 30000);
})();
</script>
</body>
</html>
"""


def html_page_v2(data_js, rule_count):
    page = (V2_TMPL
            .replace("__VERSION__", VERSION)
            .replace("__RULE_COUNT__", str(rule_count))
            .replace("__DATA_JS__", data_js)
            .replace("/*__MAIN_JS__*/", MAIN_JS))
    return page


def main():
    rules = mask_rules(parse_rules())
    dl_srv = server_tokens(build_downloads_html("server"))
    dl_pub = build_downloads_html("public")
    articles = []
    for aid, title, group, desc, rel in SOURCES:
        md = server_tokens(scrub_rule_ids(strip_detailed_sections(read(rel))))
        h = md_to_html(md)
        if "[[CLIENT_DOWNLOADS]]" in h:
            h = h.replace("<p>[[CLIENT_DOWNLOADS]]</p>", dl_srv).replace("[[CLIENT_DOWNLOADS]]", dl_srv)
        articles.append({"id": aid, "title": scrub_rule_ids(title), "group": group, "desc": scrub_rule_ids(desc), "html": h})
    pub_articles = []
    for aid, title, group, desc, rel in PUBLIC_SOURCES:
        md = scrub_rule_ids(strip_detailed_sections(read(rel)))
        h = md_to_html(md)
        if "[[CLIENT_DOWNLOADS]]" in h:
            h = h.replace("<p>[[CLIENT_DOWNLOADS]]</p>", dl_pub).replace("[[CLIENT_DOWNLOADS]]", dl_pub)
        pub_articles.append({"id": aid, "title": scrub_rule_ids(title), "group": group, "desc": scrub_rule_ids(desc), "html": h})
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    page = html_page(rules, articles, pub_articles)
    page_v2 = html_page_v2(html_page._data_js, len(rules))
    for label, pg in (("index.html", page), ("v2.html", page_v2)):
        check_page = pg
        for art in articles:
            if art["id"] in ("license", "terms", "authors"):
                escaped = json.dumps(art["html"], ensure_ascii=False)[1:-1]
                check_page = check_page.replace(escaped, "")
        leak = public_leak_check(check_page)
        if leak:
            sys.exit("帮助页脱敏失败（" + label + " 仍含实现细节/关键数据）：" + ", ".join(leak[:12]))
    (OUT_DIR / "index.html").write_text(page, encoding="utf-8")
    (OUT_DIR / "v2.html").write_text(page_v2, encoding="utf-8")
    (OUT_DIR / "rules.json").write_text(json.dumps(rules, ensure_ascii=False, indent=1), encoding="utf-8")
    (OUT_DIR / "README.md").write_text(f'''# BedrockAC 帮助库（{VERSION}）

- `index.html`：**插件帮助网页（旧版界面，`/help`）**；带搜索（`/` 聚焦）、分类侧栏、{len(rules)} 类检测能力表（可筛；仅模糊概述，不公开规则 ID/判据/阈值/权重）、故障排查速查。
- `v2.html`：**新版帮助网页（Simpfun Console 风格，`/help/v2`）**，与旧版并存、共用同一份数据源与搜索/版本切换逻辑。
- `rules.json`：{len(rules)} 类公开检测能力目录（仅类别/模糊概述；已脱敏，不含规则 ID/权重；完整规则目录只在 Worker `RULE_CATALOG` 与管理面板）。

本目录是**生成物**，不要手改；改文档或规则后重跑：
```
python tools/build_help.py
```
数据源：`help_src/*.md`（公开版脱敏文章，内部文档 `docs/*.md` 不进帮助页）与 `bans-system/worker/_worker.js` 的 `RULE_CATALOG`（只取类别做模糊化）。帮助页禁止出现规则 ID、判据、阈值、权重、接口路径与源码文件名，构建时会自动校验。
''', encoding="utf-8")
    print(f"OK help/index.html {len(page.encode('utf-8'))} bytes, rules={len(rules)}, articles={len(articles)}")


if __name__ == "__main__":
    main()
