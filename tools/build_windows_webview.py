"""构建 Windows WebView2 客户端（两套）：
  公开版：build/构建文件/BedrockAC-Client-win-x64-public → build/安装包/公开版/BedrockAC-Client-Public-win-x64.zip
          配置 host=bans.example.com、clientKey=占位、name 空；无真实服务器信息
  服务器版：build/构建文件/BedrockAC-Client-win-x64-server → build/安装包/服务器版/BedrockAC-Client-Server-win-x64.zip
          预置 keys.local 的 BANS_HOST / CLIENT_KEY / PLAYER_NAME
（dotnet publish 只跑一次，两份目录仅配置文件不同；另把公开版同步到旧路径 安装包/不需安装版/ 兼容安装器脚本）
用法: python tools/build_windows_webview.py [--edition public|server|both]（默认 both）
"""
import json
import pathlib
import shutil
import subprocess
import sys
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
WORK = ROOT / "build" / "构建文件"
PKG = ROOT / "build" / "安装包"
PROJ = ROOT / "client" / "windows-webview" / "BedrockAcClient.csproj"
BASE = WORK / "BedrockAC-Client-win-x64-build"
ZIP_TOP = "BedrockAC-Client-win/"

USAGE = """BedrockAC 专用客户端 v2.0（Windows · WebView2）
================================================
【免安装版（本压缩包）】
1. 解压后双击 BedrockAC-Client.exe 打开客户端（无需 Java，无需 .NET）。
2. 运行需要系统自带的 Microsoft Edge WebView2 运行时：
   Windows 11 与已更新的 Windows 10 均自带；若提示缺失，安装微软官方
   「WebView2 Evergreen Runtime」后重开即可。
3. 面板地址与客户端密钥已随包配置好（公开版需自行填写）。
4. 点击「开始保护」：首次心跳成功后状态变绿「连接成功 · 保护中（服务器已确认 …）」，
   并弹出「连接成功！」提示，此时再启动 Minecraft 进服。
5. 游戏和本客户端都要保持运行；点「停止保护」或关闭本窗口后，服务器会在约 6 秒内
   提示「请运行反作弊客户端」并踢出（OP 豁免）。
6. 「立即扫描本机」可查看本机环境检测报告；「启动 Minecraft」一键打开基岩版。
7. 提示 401：客户端密钥不对（联系服主重发）；403：服务端未配置专用客户端门控。
8. 配置文件 client.properties 与本程序在同一目录，界面里可点「打开配置文件位置」。
"""


def load_keys():
    kp = ROOT / "bans-system" / "keys.local.json"
    if kp.is_file():
        try:
            return json.loads(kp.read_text(encoding="utf-8"))
        except Exception:
            return {}
    return {}


def main():
    want = set()
    if "--edition" in sys.argv:
        val = sys.argv[sys.argv.index("--edition") + 1] if len(sys.argv) > sys.argv.index("--edition") + 1 else "both"
        want = {"public", "server", "personal"} if val in ("both", "all") else {val}
    else:
        want = {"public", "server", "personal"}
    if not PROJ.is_file():
        sys.exit("缺 client/windows-webview/BedrockAcClient.csproj")
    if BASE.exists():
        shutil.rmtree(BASE, ignore_errors=True)
    BASE.mkdir(parents=True, exist_ok=True)
    # 清掉旧 obj/bin 并禁用常驻编译服务：否则 CreateAppHost 可能踩到被上一轮 singlefilehost 映射占住的 apphost → MSB4018
    for stale in (PROJ.parent / "obj", PROJ.parent / "bin"):
        shutil.rmtree(stale, ignore_errors=True)
    cmd = [
        "dotnet", "publish", str(PROJ), "-c", "Release", "-r", "win-x64",
        "--self-contained", "true",
        "-p:PublishSingleFile=true", "-p:IncludeNativeLibrariesForSelfExtract=true",
        "-p:EnableCompressionInSingleFile=true", "-p:DebugType=none", "-p:DebugSymbols=false",
        "-o", str(BASE), "--nologo", "-v", "quiet", "--disable-build-servers",
    ]
    r = subprocess.run(cmd, capture_output=True, text=False)
    out = (r.stdout or b"").decode("utf-8", "replace") + (r.stderr or b"").decode("gb18030", "replace")
    exe = BASE / "BedrockAC-Client.exe"
    if r.returncode != 0 or not exe.is_file():
        print(out[-2500:])
        sys.exit("dotnet publish 失败")
    for xml in BASE.glob("*.xml"):
        try:
            xml.unlink()
        except Exception:
            pass
    if not (BASE / "wwwroot" / "index.html").is_file():
        sys.exit("发布目录缺少 wwwroot/index.html")

    keys = load_keys()
    player_name = str(keys.get("PLAYER_NAME") or "").strip()
    host = keys.get("BANS_HOST") or "bans.example.com"
    client_key = keys.get("CLIENT_KEY") or "REPLACE_WITH_CLIENT_KEY"
    bat = (
        "@echo off\r\n"
        "cd /d \"%~dp0\"\r\n"
        "if exist \"BedrockAC-Client.exe\" (start \"\" \"BedrockAC-Client.exe\" & exit /b)\r\n"
        "start \"\" javaw -Dfile.encoding=UTF-8 -jar \"BedrockAC-Client.jar\"\r\n"
    )

    for edition in ("public", "server", "personal"):
        if edition not in want:
            continue
        if edition in ("server", "personal") and not (keys.get("BANS_HOST") and keys.get("CLIENT_KEY")):
            print("WARN keys.local 缺 BANS_HOST/CLIENT_KEY：跳过 " + edition + " Windows 客户端")
            continue
        if edition == "personal" and not player_name:
            print("WARN 缺 keys.local PLAYER_NAME：跳过个人版 Windows 客户端")
            continue
        out_dir = WORK / ("BedrockAC-Client-win-x64-" + edition)
        if out_dir.exists():
            shutil.rmtree(out_dir, ignore_errors=True)
        shutil.copytree(BASE, out_dir)

        if edition == "server":
            props = ("name=\nhost=" + host + "\nclientKey=" + client_key + "\n"
                     "minecraftPath=\nheartbeatSeconds=300\n")
            pkg_name = "服务器版"
            zip_name = "BedrockAC-服务器版-Windows便携版.zip"
            print(f"SERVER   Windows: host={host} key=set（不预置玩家名）")
        elif edition == "personal":
            props = ("name=" + player_name + "\nhost=" + host + "\nclientKey=" + client_key + "\n"
                     "minecraftPath=\nheartbeatSeconds=300\n")
            pkg_name = "个人版"
            zip_name = "BedrockAC-个人版-Windows便携版.zip"
            print(f"PERSONAL Windows: player={player_name} host={host} key=set")
        else:
            props = ("name=\nhost=bans.example.com\nclientKey=YOUR_CLIENT_KEY_FROM_SERVER_OWNER\n"
                     "minecraftPath=\nheartbeatSeconds=300\n")
            pkg_name = "公开版"
            zip_name = "BedrockAC-公开版-Windows便携版.zip"
        (out_dir / "client.properties").write_text(props + "channel=" + edition + "\n", encoding="utf-8")
        (out_dir / "client.properties.example").write_text(
            "name=\nhost=bans.example.com\nclientKey=YOUR_CLIENT_KEY_FROM_SERVER_OWNER\n"
            "minecraftPath=\nheartbeatSeconds=300\n", encoding="utf-8")
        (out_dir / "使用说明.txt").write_text(USAGE, encoding="utf-8")
        (out_dir / "启动反作弊客户端.bat").write_bytes(bat.encode("ascii", "ignore"))

        pkg_dir = PKG / pkg_name
        pkg_dir.mkdir(parents=True, exist_ok=True)
        zpath = pkg_dir / zip_name
        if zpath.exists():
            try:
                zpath.chmod(0o666)
            except Exception:
                pass
            zpath.unlink()
        with zipfile.ZipFile(zpath, "w", zipfile.ZIP_DEFLATED) as z:
            for p in sorted(out_dir.rglob("*")):
                if p.is_file():
                    z.write(p, ZIP_TOP + p.relative_to(out_dir).as_posix())
        print(f"WEBVIEW {edition.upper()} ZIP -> {zpath} ({zpath.stat().st_size} bytes)")



if __name__ == "__main__":
    main()
