"""构建 Android 客户端（三套，无需 Gradle，直接用 Android SDK build-tools）：
  1) 个人版（Personal，自己手机用）
       build/安装包/个人版/BedrockAC-Personal.apk
       预置 BANS_HOST/CLIENT_KEY/PLAYER_NAME + personal.properties：打开即自动保护、自动拉起游戏、悬浮窗、技术细节、后台保活
  2) 服务器版（Server，发给自家服务器玩家）
       build/安装包/服务器版/BedrockAC-Client-Server.apk
       预置真实 BANS_HOST/CLIENT_KEY（不预置玩家名、不自动保护）；通用界面
  3) 公开版（Public，可公开分发）
       build/安装包/公开版/BedrockAC-Client-Public.apk + BedrockAC-Client-Public-android.zip
       host=bans.example.com + 占位 clientKey；无任何真实服务器信息
三套均带 assets/edition.properties(channel=personal|server|public) 供热更新分渠道。
用法: python tools/build_android_client.py [--all|--personal|--server|--public]（默认全部）
"""
import json
import os
import pathlib
import shutil
import subprocess
import sys
import tempfile
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
BUILD = ROOT / "build"
PKG = BUILD / "安装包"
LEGACY_INS = PKG / "需安装版"
WORK = pathlib.Path(tempfile.gettempdir()) / "_bedrock_android_build"

EDITIONS = {
    "personal": {"dir": "个人版", "apk": "BedrockAC-个人版.apk", "label": "BedrockAC 个人版", "ver": ("21", "1.1.0-personal")},
    "server": {"dir": "服务器版", "apk": "BedrockAC-服务器版.apk", "label": "BedrockAC 服务器版", "ver": ("20", "1.1.0-server")},
    "public": {"dir": "公开版", "apk": "BedrockAC-公开版.apk", "label": "BedrockAC 公开版", "ver": ("19", "1.1.0")},
}


def find_sdk():
    cands = [os.environ.get("ANDROID_SDK_ROOT"), os.environ.get("ANDROID_HOME"),
             str(pathlib.Path.home() / "AppData" / "Local" / "Android" / "Sdk"),
             "D:/Android/Sdk", "D:/AISdk"]
    for c in cands:
        if c and (pathlib.Path(c) / "platforms").is_dir() and (pathlib.Path(c) / "build-tools").is_dir():
            return pathlib.Path(c)
    sys.exit("没找到 Android SDK（platforms/build-tools）")


def run(cmd, **kw):
    print(">", " ".join(str(x) for x in cmd[:4]), "..." if len(cmd) > 4 else "")
    r = subprocess.run([str(x) for x in cmd], capture_output=True, text=True, encoding="utf-8", errors="replace", **kw)
    if r.returncode != 0:
        print(r.stdout[-4000:])
        print(r.stderr[-4000:])
        sys.exit("命令失败: " + str(cmd[0]))
    return r


def load_keys():
    kp = ROOT / "bans-system" / "keys.local.json"
    if kp.is_file():
        try:
            return json.loads(kp.read_text(encoding="utf-8"))
        except Exception:
            return {}
    return {}


def write_manifest(label):
    src = (ROOT / "android" / "AndroidManifest.xml").read_text(encoding="utf-8")
    src = src.replace('android:label="BedrockAC 专用客户端"', 'android:label="' + label + '"')
    m = WORK / ("AndroidManifest-" + label + ".xml")
    m.write_text(src, encoding="utf-8")
    return m


def build_assets(edition, keys):
    assets = WORK / ("assets-" + edition)
    assets.mkdir(parents=True, exist_ok=True)
    (assets / "edition.properties").write_text("channel=" + edition + "\n", encoding="utf-8")
    if edition == "public":
        (assets / "client.properties").write_text(
            "host=bans.example.com\nclientKey=YOUR_CLIENT_KEY_FROM_SERVER_OWNER\n", encoding="utf-8")
        return assets
    host = keys.get("BANS_HOST") or "bans.example.com"
    ckey = keys.get("CLIENT_KEY") or "REPLACE_WITH_CLIENT_KEY"
    (assets / "client.properties").write_text("host=" + host + "\nclientKey=" + ckey + "\n", encoding="utf-8")
    if edition == "personal":
        name = str(keys.get("PLAYER_NAME") or "").strip()
        if not name:
            return None
        (assets / "personal.properties").write_text(
            "name=" + name + "\nautoStart=true\nautoLaunch=true\noverlay=true\nautoBoot=true\n", encoding="utf-8")
    return assets


def main():
    want = [e for e in ("personal", "server", "public") if ("--" + e) in sys.argv]
    if not want or "--all" in sys.argv or "--both" in sys.argv:
        want = ["personal", "server", "public"]

    sdk = find_sdk()
    bt = sdk / "build-tools" / "35.0.0"
    if not bt.is_dir():
        bts = sorted((sdk / "build-tools").iterdir())
        if not bts:
            sys.exit("缺 build-tools")
        bt = bts[-1]
    android_jar = sdk / "platforms" / "android-35" / "android.jar"
    if not android_jar.is_file():
        plats = sorted((sdk / "platforms").iterdir())
        android_jar = plats[-1] / "android.jar"
    aapt2 = bt / "aapt2.exe"
    d8_jar = bt / "lib" / "d8.jar"
    apksigner_jar = bt / "lib" / "apksigner.jar"
    zipalign = bt / "zipalign.exe"

    if WORK.exists():
        shutil.rmtree(WORK)
    WORK.mkdir(parents=True, exist_ok=True)
    classes = WORK / "classes"; classes.mkdir(parents=True, exist_ok=True)
    dex = WORK / "dex"; dex.mkdir(parents=True, exist_ok=True)

    srcs = []
    for p in sorted((ROOT / "core/src/main/java/com/bedrock/ac").glob("*.java")):
        if p.name in ("DesktopChecks.java",):
            continue
        srcs.append(str(p))
    srcs += [str(ROOT / "client/src/main/java/com/bedrock/ac/client/AndroidProbe.java"),
             str(ROOT / "client/src/main/java/com/bedrock/ac/client/BedrockAcClient.java")]
    srcs += [str(p) for p in sorted((ROOT / "android/src/main/java").rglob("*.java"))]
    (WORK / "sources.txt").write_text("\n".join(srcs), encoding="utf-8")

    run(["javac", "--release", "17", "-encoding", "UTF-8", "-cp", str(android_jar), "-d", str(classes),
         "@" + str(WORK / "sources.txt")])
    jar_path = WORK / "classes.jar"
    run(["jar", "cf", str(jar_path), "-C", str(classes), "."])
    r8_jar = os.environ.get("R8_JAR") or ""
    if not r8_jar:
        cand = BUILD / "构建文件" / "r8-9.6.3.jar"
        if cand.is_file():
            r8_jar = str(cand)
    d8_cp = r8_jar if r8_jar else str(d8_jar)
    run(["java", "-cp", d8_cp, "com.android.tools.r8.D8", "--min-api", "26",
         "--lib", str(android_jar), "--output", str(dex), str(jar_path)])
    if not (dex / "classes.dex").is_file():
        sys.exit("D8 未产出 classes.dex")

    ks = BUILD / "构建文件" / "client-debug.keystore"
    if not ks.is_file():
        run(["keytool", "-genkeypair", "-keystore", str(ks), "-storepass", "bedrockac123",
             "-keypass", "bedrockac123", "-alias", "bedrockac", "-keyalg", "RSA", "-keysize", "2048",
             "-validity", "3650", "-dname", "CN=BedrockAC Client, O=BedrockAC, C=CN"])

    keys = load_keys()
    for edition in want:
        info = EDITIONS[edition]
        assets = build_assets(edition, keys)
        if assets is None:
            print("WARN 缺 keys.local PLAYER_NAME，跳过个人版")
            continue
        out_dir = PKG / info["dir"]; out_dir.mkdir(parents=True, exist_ok=True)
        out_apk = out_dir / info["apk"]
        manifest = write_manifest(info["label"])
        _build_apk(aapt2, android_jar, zipalign, apksigner_jar, ks, assets, manifest, info["ver"], out_apk)
        print(f"APK ({edition}) OK -> {out_apk} ({out_apk.stat().st_size} bytes)")
        if edition == "public":
            readme = ("BedrockAC 公开版客户端（Android）\n"
                      "1. 安装 BedrockAC-Client-Public.apk（Android 8.0+）；首次允许通知/悬浮窗权限。\n"
                      "2. 填「玩家名（游戏 ID）」、服务器面板地址与客户端密钥（向服主获取）。\n"
                      "3. 点「开始保护」，状态变绿「连接成功 · 保护中」后再进入 Minecraft。\n"
                      "4. 保持客户端运行；支持应用内「检查更新」热更新。\n")
            (WORK / "使用说明-公开版.txt").write_text(readme, encoding="utf-8")
            zj = out_dir / "BedrockAC-公开版-安卓.zip"
            with zipfile.ZipFile(zj, "w", zipfile.ZIP_DEFLATED) as z:
                z.write(out_apk, "BedrockAC-公开版.apk")
                z.write(WORK / "使用说明-公开版.txt", "使用说明.txt")


def _build_apk(aapt2, android_jar, zipalign, apksigner_jar, ks, assets, manifest, ver, out_apk):
    version_code, version_name = ver
    work_apk = out_apk.parent / "_build"
    work_apk.mkdir(parents=True, exist_ok=True)
    base = work_apk / "base.apk"
    run([str(aapt2), "link", "-o", str(base), "-I", str(android_jar),
         "--manifest", str(manifest), "-A", str(assets),
         "--min-sdk-version", "26", "--target-sdk-version", "34",
         "--version-code", version_code, "--version-name", version_name])
    unsigned = work_apk / "unsigned.apk"
    dex = WORK / "dex"
    with zipfile.ZipFile(base, "r") as zin, zipfile.ZipFile(unsigned, "w", zipfile.ZIP_DEFLATED) as zout:
        for item in zin.infolist():
            zout.writestr(item, zin.read(item.filename))
        zout.write(dex / "classes.dex", "classes.dex")
    aligned = work_apk / "aligned.apk"
    run([str(zipalign), "-f", "-p", "4", str(unsigned), str(aligned)])
    if out_apk.exists():
        out_apk.unlink()
    run(["java", "-jar", str(apksigner_jar), "sign", "--ks", str(ks), "--ks-pass", "pass:bedrockac123",
         "--key-pass", "pass:bedrockac123", "--out", str(out_apk), str(aligned)])
    run(["java", "-jar", str(apksigner_jar), "verify", "--verbose", str(out_apk)])
    shutil.rmtree(work_apk, ignore_errors=True)


if __name__ == "__main__":
    main()
