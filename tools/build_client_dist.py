"""构建轻量 jar 客户端（两套，JDK 17+；Swing GUI，Main-Class=com.bedrock.ac.client.DedicatedClient）：
  公开版：build/安装包/公开版/BedrockAC-Client-Public.jar + client.properties（占位 host/key）+ zip
  服务器版：build/安装包/服务器版/BedrockAC-Client-Server.jar + client.properties（预置 BANS_HOST/CLIENT_KEY/PLAYER_NAME）
另同步旧路径 build/安装包/不需安装版/ 与 build/构建文件/BedrockAC-Client/（给旧安装器/发布脚本用，内容为公开版）。
用法: python tools/build_client_dist.py
"""
import json
import pathlib
import shutil
import subprocess
import tempfile
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
BUILD = ROOT / "build"
WORK = BUILD / "构建文件"
PKG = BUILD / "安装包"
LEGACY_JAR = WORK / "BedrockAC-Client.jar"

USAGE = """BedrockAC 专用客户端 jar 版
==========================
1. 需要本机已安装 Java 17 或更高版本（命令行 java -version 可查）。
2. 双击「启动反作弊客户端.bat」启动；填好「玩家名（游戏 ID）」。
   服务器版已预置面板地址/客户端密钥/玩家名；公开版请向服主获取并填写。
3. 点击「开始保护」，看到状态变绿「保护中 · 服务器已确认」后再进入服务器。
4. 游戏和本客户端都要保持运行；停止保护或关闭后服务器会提示「请运行反作弊客户端」。
5. 配置文件 client.properties 与本客户端放在同一目录。
"""


def compile_jar():
    tmp = pathlib.Path(tempfile.mkdtemp(prefix="bedrock_jar_"))
    classes = tmp / "classes"
    classes.mkdir()
    srcs = [str(p) for p in sorted((ROOT / "core/src/main/java/com/bedrock/ac").glob("*.java"))]
    srcs += [str(p) for p in sorted((ROOT / "client/src/main/java/com/bedrock/ac/client").glob("*.java"))
             if p.name not in ("AndroidProbe.java", "BedrockAcClient.java")]
    r = subprocess.run(["javac", "--release", "17", "-encoding", "UTF-8", "-d", str(classes)] + srcs,
                       capture_output=True, text=True, encoding="utf-8", errors="replace")
    if r.returncode != 0:
        print((r.stderr or "")[-2000:])
        raise SystemExit("javac 编译 jar 客户端失败")
    jar = tmp / "BedrockAC-Client.jar"
    with zipfile.ZipFile(jar, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("META-INF/MANIFEST.MF",
                   "Manifest-Version: 1.0\r\nMain-Class: com.bedrock.ac.client.DedicatedClient\r\n\r\n")
        for p in sorted(classes.rglob("*.class")):
            z.write(p, p.relative_to(classes).as_posix())
    return jar, tmp


def bat_text(jar_name):
    return ("@echo off\r\n"
            "cd /d \"%~dp0\"\r\n"
            "if exist \"BedrockAC-Client.exe\" (start \"\" \"BedrockAC-Client.exe\" & exit /b)\r\n"
            "start \"\" javaw -Dfile.encoding=UTF-8 -jar \"" + jar_name + "\"\r\n")


def main():
    keys = {}
    kp = ROOT / "bans-system" / "keys.local.json"
    if kp.is_file():
        try:
            keys = json.loads(kp.read_text(encoding="utf-8"))
        except Exception:
            keys = {}
    host = keys.get("BANS_HOST") or "bans.example.com"
    client_key = keys.get("CLIENT_KEY") or "REPLACE_WITH_CLIENT_KEY"
    player_name = str(keys.get("PLAYER_NAME") or "").strip()

    tmp = None
    try:
        jar_src, tmp = compile_jar()
        WORK.mkdir(parents=True, exist_ok=True)
        shutil.copy2(jar_src, LEGACY_JAR)

        for edition in ("public", "server", "personal"):
            if edition == "server" and not (keys.get("BANS_HOST") and keys.get("CLIENT_KEY")):
                print("WARN keys.local 缺 BANS_HOST/CLIENT_KEY：跳过服务器版 jar")
                continue
            if edition == "personal" and not player_name:
                print("WARN 缺 keys.local PLAYER_NAME：跳过个人版 jar")
                continue
            if edition == "public":
                jar_name = "BedrockAC-公开版.jar"
                pkg_dir = PKG / "公开版"
                props = ("name=\nhost=bans.example.com\nclientKey=YOUR_CLIENT_KEY_FROM_SERVER_OWNER\n"
                         "minecraftPath=\nheartbeatSeconds=300\n")
                zip_name = "BedrockAC-公开版-jar版.zip"
                top = "BedrockAC-Client-Public/"
            elif edition == "server":
                jar_name = "BedrockAC-服务器版.jar"
                pkg_dir = PKG / "服务器版"
                props = ("name=\nhost=" + host + "\nclientKey=" + client_key + "\n"
                         "minecraftPath=\nheartbeatSeconds=300\n")
                zip_name = "BedrockAC-服务器版-jar版.zip"
                top = "BedrockAC-Client-Server/"
            else:
                jar_name = "BedrockAC-个人版.jar"
                pkg_dir = PKG / "个人版"
                props = ("name=" + player_name + "\nhost=" + host + "\nclientKey=" + client_key + "\n"
                         "minecraftPath=\nheartbeatSeconds=300\n")
                zip_name = "BedrockAC-个人版-jar版.zip"
                top = "BedrockAC-Personal/"
            pkg_dir.mkdir(parents=True, exist_ok=True)
            stage = tmp / ("dist-" + edition)
            stage.mkdir(parents=True, exist_ok=True)
            shutil.copy2(jar_src, stage / jar_name)
            (stage / "client.properties").write_text(props + "channel=" + edition + "\n", encoding="utf-8")
            (stage / "client.properties.example").write_text(
                "name=\nhost=bans.example.com\nclientKey=YOUR_CLIENT_KEY_FROM_SERVER_OWNER\n"
                "minecraftPath=\nheartbeatSeconds=300\n", encoding="utf-8")
            (stage / "使用说明.txt").write_text(USAGE, encoding="utf-8")
            (stage / "启动反作弊客户端.bat").write_bytes(bat_text(jar_name).encode("ascii", "ignore"))
            shutil.copy2(stage / jar_name, pkg_dir / jar_name)
            if edition == "public":
                # 旧路径兼容：build/构建文件/BedrockAC-Client/（旧安装器 / 桌面快捷方式可能直接引用这里）
                legacy_dir = WORK / "BedrockAC-Client"
                try:
                    legacy_dir.mkdir(parents=True, exist_ok=True)
                    shutil.copy2(stage / jar_name, legacy_dir / "BedrockAC-Client-Public.jar")
                    for lf in ("client.properties", "client.properties.example", "使用说明.txt", "启动反作弊客户端.bat"):
                        if (stage / lf).is_file():
                            shutil.copy2(stage / lf, legacy_dir / lf)
                except Exception as e:
                    print("WARN legacy sync:", e)
            zpath = pkg_dir / zip_name
            with zipfile.ZipFile(zpath, "w", zipfile.ZIP_DEFLATED) as z:
                for p in sorted(stage.rglob("*")):
                    if p.is_file():
                        z.write(p, top + p.relative_to(stage).as_posix())
            print(f"JAR {edition.upper()} OK -> {pkg_dir / jar_name} + {zip_name}")
    finally:
        if tmp is not None:
            shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    main()
