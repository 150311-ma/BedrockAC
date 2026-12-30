"""发布客户端热更新到 Worker KV（clientUpdate:<channel> 元数据 + clientApk:<channel> base64 APK）。

用法:
  python tools/publish_client_update.py --both --notes "修复...；优化..."
  python tools/publish_client_update.py --channel personal --file build/安装包/个人版/BedrockAC-Personal.apk --notes "..."
不传 --version / --version-code 时用 aapt2 dump badging 自动读取 APK 里的 versionName / versionCode。
"""
import argparse
import base64
import hashlib
import json
import os
import pathlib
import re
import subprocess
import sys
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
KEYS = ROOT / "bans-system" / "keys.local.json"
FILES = {
    "personal": ROOT / "build" / "安装包" / "个人版" / "BedrockAC-个人版.apk",
    "server": ROOT / "build" / "安装包" / "服务器版" / "BedrockAC-服务器版.apk",
    "public": ROOT / "build" / "安装包" / "公开版" / "BedrockAC-公开版.apk",
}
JAR_FILES = {
    "personal": ROOT / "build" / "安装包" / "个人版" / "BedrockAC-个人版.jar",
    "server": ROOT / "build" / "安装包" / "服务器版" / "BedrockAC-服务器版.jar",
    "public": ROOT / "build" / "安装包" / "公开版" / "BedrockAC-公开版.jar",
}


def jar_version():
    """jar 版本以 DedicatedClient.VERSION 为唯一真相源（自动读取，不手抄）。"""
    src = (ROOT / "client/src/main/java/com/bedrock/ac/client/DedicatedClient.java").read_text(encoding="utf-8")
    m = re.search(r'VERSION\s*=\s*"([^"]+)"', src)
    return m.group(1) if m else "1.0.0"


def find_aapt2():
    cands = [os.environ.get("ANDROID_SDK_ROOT"), os.environ.get("ANDROID_HOME"),
             str(pathlib.Path.home() / "AppData" / "Local" / "Android" / "Sdk"),
             "D:/AISdk", "D:/Android/Sdk"]
    for c in cands:
        if not c:
            continue
        sdk = pathlib.Path(c)
        bt = sdk / "build-tools"
        if bt.is_dir():
            for d in sorted(bt.iterdir(), reverse=True):
                exe = d / ("aapt2.exe" if os.name == "nt" else "aapt2")
                if exe.is_file():
                    return exe
    return None


def apk_version(path):
    aapt2 = find_aapt2()
    if not aapt2:
        sys.exit("找不到 aapt2，请手动传 --version / --version-code")
    out = subprocess.run([str(aapt2), "dump", "badging", str(path)], capture_output=True, text=True, encoding="utf-8", errors="replace").stdout
    m = re.search(r"versionCode='(\d+)' versionName='([^']+)'", out)
    if not m:
        sys.exit("解析 APK 版本失败：" + out[:200])
    return m.group(2), int(m.group(1))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--channel", choices=["personal", "server", "public"])
    ap.add_argument("--file")
    ap.add_argument("--version")
    ap.add_argument("--version-code", type=int)
    ap.add_argument("--notes", default="")
    ap.add_argument("--both", action="store_true", help="发布 personal+server+public 三个渠道")
    ap.add_argument("--all", action="store_true", help="同 --both")
    a = ap.parse_args()
    keys = json.loads(KEYS.read_text(encoding="utf-8"))
    host = keys["BANS_HOST"]
    admin = keys["ADMIN_KEY"]
    jobs = []
    if a.both or getattr(a, "all", False):
        jobs = [("personal", FILES["personal"]), ("server", FILES["server"]), ("public", FILES["public"])]
    else:
        if not a.channel or not a.file:
            sys.exit("需要 --channel 与 --file，或用 --both")
        jobs = [(a.channel, pathlib.Path(a.file))]
    for channel, file in jobs:
        if not file.is_file():
            sys.exit("缺 APK：" + str(file))
        data = file.read_bytes()
        sha = hashlib.sha256(data).hexdigest()
        ver, vc = (a.version, a.version_code) if (a.version and a.version_code and len(jobs) == 1) else apk_version(file)
        body = json.dumps({
            "channel": channel, "version": ver, "versionCode": vc, "sha256": sha,
            "size": len(data), "notes": a.notes,
            "apkBase64": base64.b64encode(data).decode("ascii"),
        }).encode("utf-8")
        req = urllib.request.Request("https://" + host + "/api/admin/client/update", data=body, method="POST",
                                     headers={"Content-Type": "application/json", "X-Admin-Key": admin, "User-Agent": "Mozilla/5.0"})
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                out = r.read().decode("utf-8", "replace")
            print(f"PUBLISH {channel}: {ver} (code {vc}, {len(data)} B, sha256 {sha[:12]}…) -> {out[:160]}")
        except Exception as e:
            print(f"FAIL {channel}: {e}")
            sys.exit(1)
    if a.both or getattr(a, "all", False):
        jv = jar_version()
        for ch in ("personal", "server", "public"):
            jf = JAR_FILES[ch]
            if not jf.is_file():
                print(f"WARN 缺 jar {jf}")
                continue
            d = jf.read_bytes()
            body = json.dumps({"channel": ch, "version": jv, "notes": a.notes, "size": len(d),
                               "jarBase64": base64.b64encode(d).decode("ascii")}).encode("utf-8")
            req = urllib.request.Request("https://" + host + "/api/admin/client/jar", data=body, method="POST",
                                         headers={"Content-Type": "application/json", "X-Admin-Key": admin, "User-Agent": "Mozilla/5.0"})
            try:
                with urllib.request.urlopen(req, timeout=60) as r:
                    r.read()
                print(f"PUBLISH jar {ch}: {jv} ({len(d)} B, sha256 {hashlib.sha256(d).hexdigest()[:12]}…)")
            except Exception as e:
                print(f"FAIL jar {ch}: {e}")
                sys.exit(1)
        desktop = {"windows": "2.0.5", "jar": jv}
        for plat, dver in desktop.items():
            for ch in ("personal", "server", "public"):
                body = json.dumps({"platform": plat, "channel": ch, "version": dver, "notes": a.notes}).encode("utf-8")
                req = urllib.request.Request("https://" + host + "/api/admin/client/version", data=body, method="POST",
                                             headers={"Content-Type": "application/json", "X-Admin-Key": admin, "User-Agent": "Mozilla/5.0"})
                try:
                    with urllib.request.urlopen(req, timeout=20) as r:
                        r.read()
                    print(f"PUBLISH desktop {plat}/{ch}: {dver}")
                except Exception as e:
                    print(f"FAIL desktop {plat}/{ch}: {e}")


if __name__ == "__main__":
    main()
