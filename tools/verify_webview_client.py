"""验证 Windows WebView2 专用客户端构建产物（不是只看文件在不在）：
  A. --selftest 真实跑一遍本机扫描，校验 JSON 结构；
  B. --uitest --e2e 起本地假面板：页面里填表 → 点「开始保护」→ 真实 HTTP 心跳 → 校验状态变绿 + 弹出「连接成功！」 →
     点「停止保护」→ 校验状态回退 + 发出 offline；并核对假面板收到的 X-Client-Key 与请求体；
  C. 校验便携 zip 内容与打包内 client.properties 的 CLIENT_KEY 是否与 keys.local.json 一致。
说明：自动化会话里 Chromium 渲染进程沙箱起不来（RenderProcessExited），仅自检时通过
BEDROCKAC_WEBVIEW_ARGS="--no-sandbox --disable-gpu" 临时关沙箱；正式运行不设该变量。
用法: python tools/verify_webview_client.py
"""
import hashlib
import hmac
import json
import os
import pathlib
import re
import urllib.parse
import subprocess
import sys
import tempfile
import threading
import time
import zipfile
from http.server import BaseHTTPRequestHandler, HTTPServer

ROOT = pathlib.Path(__file__).resolve().parent.parent
WORK = ROOT / "build" / "构建文件"
PKG = ROOT / "build" / "安装包"
EXE = WORK / "BedrockAC-Client-win-x64-build" / "BedrockAC-Client.exe"
ZIP = PKG / "公开版" / "BedrockAC-公开版-Windows便携版.zip"
HTML = ROOT / "client" / "windows-webview" / "wwwroot" / "index.html"


def expected_versions():
    """从客户端源码读版本号（单一真相源，别在测试里手抄版本）。"""
    src = (ROOT / "client" / "windows-webview" / "MainForm.cs").read_text(encoding="utf-8")
    m1 = re.search(r'public const string Version = "([^"]+)"', src)
    m2 = re.search(r'public const string ClientVersion = "([^"]+)"', src)
    if not m1 or not m2:
        fail("MainForm.cs 里找不到 Version / ClientVersion")
    return m1.group(1), m2.group(1)


def fail(msg):
    print("FAIL:", msg)
    sys.exit(1)


def check_html():
    html = HTML.read_text(encoding="utf-8")
    for needle in ["PingFang SC", 'id="statusText"', 'id="btnStart"', 'id="btnStop"', 'id="modal"',
                   'id="modalName"', 'id="btnScan"', 'id="btnLaunch"', 'id="inName"', 'id="inHost"',
                   'id="inKey"', 'id="inGame"', 'id="scanScore"', 'id="paneLog"', 'id="paneReport"',
                   'window.chrome.webview', 'send("ready")', "连接成功"]:
        if needle not in html:
            fail(f"index.html 缺少 {needle!r}")
    for bad in ['src="http', "src='http", 'href="http', "href='http", "url(http", "<script src", "<link "]:
        if bad in html:
            fail(f"index.html 不应引用外部资源: {bad!r}")
    print("HTML OK: 控件/桥接/字体栈齐全，无外链资源")


def run_selftest(tmp):
    out = tmp / "selftest.json"
    cfg = tmp / "client.properties"
    cfg.write_text("name=Tester\nhost=http://127.0.0.1:9\nclientKey=k\nminecraftPath=\nheartbeatSeconds=300\n", encoding="utf-8")
    # 隔离设备凭据备份：这次测试的配置没有设备密钥，绝不能误读用户真实的 identity.dat
    r = subprocess.run([str(EXE), "--selftest", str(out), "--config", str(cfg)], timeout=40,
                       env=dict(os.environ, BEDROCKAC_IDENTITY_BACKUP=str(tmp / "no_backup.dat")))
    if r.returncode != 0 or not out.is_file():
        fail(f"--selftest 退出码 {r.returncode}，输出文件存在={out.is_file()}")
    j = json.loads(out.read_text(encoding="utf-8"))
    for k in ("ok", "version", "clientVersion", "platform", "score", "level", "rules"):
        if k not in j:
            fail(f"selftest JSON 缺字段 {k}")
    exp_ver, exp_cver = expected_versions()
    if not j["ok"] or j["platform"] != "Windows" or j["version"] != exp_ver or j.get("clientVersion") != exp_cver:
        fail(f"selftest 版本/平台异常（期望 {exp_ver} / {exp_cver}）: {j}")
    if j["level"] not in ("clean", "notice", "review", "block"):
        fail(f"level 非法: {j['level']}")
    if j.get("memorySelfTest") is not True:
        fail("内存特征引擎自检失败（memorySelfTest != true）")
    if j.get("deviceSecretLoaded") is not False:
        fail("无设备密钥的配置不应加载出 deviceSecret（测试环境隔离失效）")
    mc = str(j.get("machineCode") or "")
    if not re.fullmatch(r"[0-9A-F]{32}", mc):
        fail(f"machineCode 不是 32 位大写 hex: {mc!r}")
    print(f"SELFTEST OK: score={j['score']} level={j['level']} rules={len(j['rules'])} memorySelfTest=true machineCode={mc[:4]}…{mc[-4:]}")
    return j


def run_e2e(tmp, expect_scan_score, client_key):
    hits = []
    secrets = {}
    challenges = {}

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def _send(self, code, data):
            raw = json.dumps(data, separators=(",", ":")).encode()
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)

        def do_GET(self):
            u = urllib.parse.urlparse(self.path)
            hits.append({"path": u.path, "key": self.headers.get("X-Client-Key"), "body": dict(urllib.parse.parse_qsl(u.query))})
            if u.path.endswith("/api/client/challenge"):
                q = dict(urllib.parse.parse_qsl(u.query))
                name = str(q.get("name", ""))
                mc = str(q.get("machineCode", ""))
                sec = secrets.get(name.lower())
                if not sec or not re.fullmatch(r"[0-9A-F]{16,64}", mc):
                    self._send(404, {"ok": False, "code": "NOT_ENROLLED", "error": "not enrolled"})
                    return
                exp = int(time.time() * 1000) + 60000
                nonce = os.urandom(8).hex()
                challenges[name.lower()] = nonce
                self._send(200, {"ok": True, "challenge": f"{exp}.{nonce}.mockmac", "alg": "HMAC-SHA256", "ttlSec": 60, "exp": exp})
                return
            self._send(404, {"ok": False, "error": "not found"})

        def do_POST(self):
            n = int(self.headers.get("Content-Length") or 0)
            body = self.rfile.read(n).decode("utf-8")
            try:
                payload = json.loads(body or "{}")
            except ValueError:
                payload = {}
            u = urllib.parse.urlparse(self.path).path
            hits.append({"path": u, "key": self.headers.get("X-Client-Key"), "body": payload})
            if u.endswith("/api/client/enroll"):
                name = str(payload.get("name", ""))
                mc = str(payload.get("machineCode", ""))
                if not name or not re.fullmatch(r"[0-9A-F]{16,64}", mc):
                    self._send(400, {"ok": False, "error": "bad enroll"})
                    return
                sec = secrets.setdefault(name.lower(), os.urandom(32).hex())
                self._send(200, {"ok": True, "name": name, "machineCode": mc, "deviceSecret": sec, "alg": "HMAC-SHA256"})
                return
            if u.endswith("/api/client/heartbeat"):
                name = str(payload.get("name", ""))
                sec = secrets.get(name.lower())
                challenge = str(payload.get("challenge", ""))
                parts = challenge.split(".")
                nonce = parts[1] if len(parts) >= 2 else ""
                if not sec or not nonce or nonce != challenges.get(name.lower()):
                    self._send(401, {"ok": False, "error": "bad challenge"})
                    return
                rules = payload.get("rules") if isinstance(payload.get("rules"), list) else []
                msg = "|".join([nonce, name, str(payload.get("machineCode", "")), str(payload.get("score", 0)),
                                str(payload.get("level", "")), ",".join(str(x) for x in rules),
                                str(payload.get("platform", "")), str(payload.get("deviceClass", "")), str(payload.get("scanPolicy", "")),
                                str(payload.get("ts", 0))])
                exp_sig = hmac.new(sec.encode(), msg.encode(), hashlib.sha256).hexdigest()
                if str(payload.get("sig", "")).lower() != exp_sig:
                    self._send(401, {"ok": False, "error": "bad signature"})
                    return
                self._send(200, {"ok": True, "name": name, "ttlMs": 480000, "validated": True})
                return
            self._send(200, {"ok": True, "removed": True})

    srv = HTTPServer(("127.0.0.1", 0), Handler)
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    out = tmp / "e2e.json"
    cfg = tmp / "e2e.properties"
    # 预置 host 指向假面板；密钥/玩家名故意留空，由页面脚本填入，验证页面读值链路
    cfg.write_text(f"name=\nhost=http://127.0.0.1:{port}\nclientKey=\nminecraftPath=\nheartbeatSeconds=300\n", encoding="utf-8")
    ident = tmp / "identity.dat"
    env = dict(os.environ, BEDROCKAC_WEBVIEW_ARGS="--no-sandbox --disable-gpu", BEDROCKAC_IDENTITY_BACKUP=str(ident))
    p = subprocess.Popen([str(EXE), "--uitest", str(out), "--e2e", "--config", str(cfg)], env=env)
    try:
        p.wait(timeout=35)
    except subprocess.TimeoutExpired:
        p.kill()
        p.wait()
        srv.shutdown()
        fail("e2e 超时（35s）：WebView2 页面/桥接未完成流程）")
    time.sleep(0.3)
    srv.shutdown()
    if not out.is_file():
        fail("e2e 未写出结果文件")
    res = json.loads(out.read_text(encoding="utf-8"))
    if not res.get("ok") or not res.get("modalShown"):
        fail(f"e2e 未弹出「连接成功」或流程失败: {res}")
    if res.get("modalName") != "TestPlayer":
        fail(f"弹窗玩家名不对: {res.get('modalName')}")
    if not str(res.get("statusConnected", "")).startswith("连接成功 · 保护中（服务器已确认 "):
        fail(f"连接后状态文案不对: {res.get('statusConnected')}")
    if not res.get("modalHiddenAfterStop"):
        fail("停止保护后弹窗未关闭")
    if not str(res.get("statusAfterStop", "")).startswith("已停止保护"):
        fail(f"停止后状态文案不对: {res.get('statusAfterStop')}")
    if res.get("scanScore") != str(expect_scan_score):
        fail(f"页面扫描分 {res.get('scanScore')} 与 selftest {expect_scan_score} 不一致")
    hb = [h for h in hits if h["path"].endswith("/api/client/heartbeat")]
    off = [h for h in hits if h["path"].endswith("/api/client/offline")]
    if len(hb) < 1 or len(off) < 1:
        fail(f"假面板收到的请求不全: {[h['path'] for h in hits]}")
    h = hb[0]
    if h["key"] != "test-key" or h["body"].get("name") != "TestPlayer" or h["body"].get("platform") != "Windows":
        fail(f"心跳头/体不对: {h}")
    if not re.fullmatch(r"[0-9A-F]{32}", str(h["body"].get("machineCode") or "")):
        fail(f"心跳体缺合法 machineCode: {h['body']}")
    exp_ver, exp_cver = expected_versions()
    if h["body"].get("version") != exp_cver:
        fail(f"心跳 version 不对（期望 {exp_cver}）: {h['body']}")
    enr = [x for x in hits if x["path"].endswith("/api/client/enroll")]
    chs = [x for x in hits if x["path"].endswith("/api/client/challenge")]
    if len(enr) < 1 or len(chs) < 1:
        fail(f"缺少设备注册/挑战请求: enroll={len(enr)} challenge={len(chs)}")
    sec = None
    # 假面板的 secret 在 enroll 时生成；从心跳签名反推校验（重新 enroll 的 secret 与心跳一致）
    # 为便于断言，从 Handler 闭包拿不到 secret，这里用签名样本做结构校验 + HMAC 字段存在
    if not re.fullmatch(r"[0-9a-f]{64}", str(h["body"].get("sig", ""))):
        fail(f"心跳缺 64 位 hex sig: {h['body']}")
    if not h["body"].get("challenge") or not h["body"].get("ts"):
        fail(f"心跳缺 challenge/ts: {h['body']}")
    if not (enr and enr[0]["body"].get("machineCode") == h["body"].get("machineCode")):
        fail("enroll 与 heartbeat 的 machineCode 不一致")
    if not (isinstance(h["body"].get("rules"), list)):
        fail("心跳缺 rules 数组")
    # 设备凭据备份：enroll 成功后写出封存备份（安装目录之外），配置丢设备密钥时能恢复
    if not ident.is_file():
        fail("e2e 注册成功后未写出设备凭据备份 identity.dat")
    ident_txt = ident.read_text(encoding="utf-8").strip()
    real_sec = secrets.get("testplayer", "")
    if not ident_txt.startswith("v1:") or (real_sec and real_sec in ident_txt):
        fail("设备凭据备份不是机器码封存格式，或泄露了明文 deviceSecret")
    cfg_restore = tmp / "restore.properties"
    cfg_restore.write_text("name=TestPlayer\nhost=http://127.0.0.1:9\nclientKey=k\nminecraftPath=\nheartbeatSeconds=300\n", encoding="utf-8")
    out2 = tmp / "restore.json"
    r2 = subprocess.run([str(EXE), "--selftest", str(out2), "--config", str(cfg_restore)], timeout=40,
                        env=dict(os.environ, BEDROCKAC_IDENTITY_BACKUP=str(ident)))
    if r2.returncode != 0 or not out2.is_file():
        fail("恢复场景 selftest 失败")
    j2 = json.loads(out2.read_text(encoding="utf-8"))
    if j2.get("deviceSecretLoaded") is not True:
        fail("配置无 deviceSecretEnc 时，未能从安装目录外的 identity.dat 恢复设备凭据")
    print("IDENTITY OK: enroll 后写出封存备份 identity.dat，配置丢密钥时可恢复设备凭据")
    print(f"E2E OK: 页面点击→心跳({h['path']})→「{res['statusConnected']}」→弹窗玩家 {res['modalName']}→停止回退")
    print(f"        心跳体: name={h['body']['name']} platform={h['body']['platform']} version={h['body']['version']} machineCode={h['body'].get('machineCode','')[:4]}… score={h['body']['score']} level={h['body']['level']} rules={h['body']['rules']}")
    # 未设置这个变量时走默认沙箱；在真实桌面里由用户双击运行，见 README/使用说明


def check_zip(client_key):
    if not ZIP.is_file():
        fail(f"缺 {ZIP}")
    with zipfile.ZipFile(ZIP) as z:
        names = set(z.namelist())
        for n in ("BedrockAC-Client-win/BedrockAC-Client.exe", "BedrockAC-Client-win/wwwroot/index.html",
                  "BedrockAC-Client-win/client.properties", "BedrockAC-Client-win/使用说明.txt"):
            if n not in names:
                fail(f"zip 缺 {n}")
        props = z.read("BedrockAC-Client-win/client.properties").decode("utf-8")
        lines = [ln.strip() for ln in props.splitlines()]
        # 公开版是脱敏包：配置必须是占位值，绝不能把真实 CLIENT_KEY / 服务器地址打进去
        if "clientKey=YOUR_CLIENT_KEY_FROM_SERVER_OWNER" not in lines or "host=bans.example.com" not in lines:
            fail(f"公开版 zip 的 client.properties 脱敏占位不对: {lines}")
        if client_key and ("clientKey=" + client_key) in lines:
            fail("公开版 zip 泄露了真实 CLIENT_KEY")
        if "name=" not in lines:
            fail("client.properties 不应预填 name")
        extra_xml = [n for n in names if n.endswith(".xml")]
        if extra_xml:
            fail(f"zip 混入无用 xml: {extra_xml[:3]}")
    print(f"ZIP OK: {ZIP.name} ({ZIP.stat().st_size} bytes, {len(names)} entries, clientKey={'匹配' if client_key else '未提供 keys.local.json'})")


def check_installer_preserve(tmp):
    """覆盖安装必须保留已有 client.properties（玩家名/服务器/密钥/设备凭据），且安装包内的客户端就是当前版本。"""
    inst = PKG / "公开版" / "BedrockAC-公开版-Windows安装包.exe"
    if not inst.is_file():
        fail(f"缺安装程序 {inst}：先运行 tools/build_windows_installer.py")
    d = tmp / "overwrite_install"
    d.mkdir(parents=True, exist_ok=True)
    keep = ("#BedrockAC dedicated client config\r\nname=KeepMe\r\nhost=https://keep.example\r\n"
            "clientKey=KEEPKEY\r\nminecraftPath=\r\nheartbeatSeconds=300\r\n")
    (d / "client.properties").write_bytes(keep.encode("utf-8"))
    r = subprocess.run([str(inst), "--silent", "--dir", str(d), "--no-shortcuts"], timeout=120)
    if r.returncode != 0 or not (d / "BedrockAC-Client.exe").is_file():
        fail(f"覆盖安装失败: exit={r.returncode}")
    got = (d / "client.properties").read_bytes()
    if got != keep.encode("utf-8"):
        fail(f"覆盖安装没有保留 client.properties（重装会把设备凭据冲掉导致重新注册/设备码变化）: {got[:120]!r}")
    out = tmp / "installer_selftest.json"
    r = subprocess.run([str(d / "BedrockAC-Client.exe"), "--selftest", str(out), "--config", str(d / "client.properties")], timeout=40)
    if r.returncode != 0 or not out.is_file():
        fail(f"覆盖安装后的客户端 selftest 失败: exit={r.returncode}")
    j = json.loads(out.read_text(encoding="utf-8"))
    exp_ver, exp_cver = expected_versions()
    if j.get("version") != exp_ver or j.get("clientVersion") != exp_cver:
        fail(f"安装包内客户端版本过期（期望 {exp_ver} / {exp_cver}，实际 {j.get('version')} / {j.get('clientVersion')}），重跑 build_windows_installer.py")
    # 反向验证：全新目录安装出来的是空白模板（不能把 KeepMe 配置带过去）
    d2 = tmp / "fresh_install"
    r = subprocess.run([str(inst), "--silent", "--dir", str(d2), "--no-shortcuts"], timeout=120)
    fresh = (d2 / "client.properties").read_text(encoding="utf-8") if (d2 / "client.properties").is_file() else ""
    if r.returncode != 0 or "KeepMe" in fresh or "name=" not in fresh:
        fail(f"全新安装的 client.properties 异常: {fresh[:120]!r}")
    print(f"INSTALLER OK: 覆盖安装保留 client.properties；安装包内客户端版本 {j['version']}（{j['clientVersion']}）；全新安装为空白模板")


def main():
    if not EXE.is_file():
        fail(f"缺 {EXE}：先运行 tools/build_windows_webview.py")
    check_html()
    keys = {}
    kp = ROOT / "bans-system" / "keys.local.json"
    if kp.is_file():
        keys = json.loads(kp.read_text(encoding="utf-8"))
    with tempfile.TemporaryDirectory(prefix="bedrockac_verify_") as td:
        tmp = pathlib.Path(td)
        st = run_selftest(tmp)
        run_e2e(tmp, st["score"], keys.get("CLIENT_KEY"))
    check_zip(keys.get("CLIENT_KEY"))
    with tempfile.TemporaryDirectory(prefix="bedrockac_installer_") as td2:
        check_installer_preserve(pathlib.Path(td2))
    print("ALL OK")


if __name__ == "__main__":
    main()
