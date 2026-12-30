"""生成 Windows 图形安装程序 build/安装包/BedrockAC-Client-Setup-v1.0.exe
用 .NET 9 WinForms 单文件自包含 exe（自带 .NET 运行时，不依赖 WiX/MSI）：
把 build/安装包/BedrockAC-Client-win-x64.zip 嵌为资源，运行时解压安装到
%LOCALAPPDATA%\\Programs\\BedrockAC-Client，创建桌面/开始菜单快捷方式与卸载项。
用法: python tools/build_windows_installer.py
前置: 已运行 build_client_dist.py（存在 build/安装包/BedrockAC-Client-win-x64.zip）
测试: exe --silent --dir <目录> --no-shortcuts
"""
import pathlib, shutil, subprocess, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
PKG = ROOT / "build" / "安装包"
EDITIONS = [
    # (edition, 便携 zip, 输出目录, 输出 exe 名)
    ("public", PKG / "公开版" / "BedrockAC-公开版-Windows便携版.zip", PKG / "公开版", "BedrockAC-公开版-Windows安装包.exe"),
    ("server", PKG / "服务器版" / "BedrockAC-服务器版-Windows便携版.zip", PKG / "服务器版", "BedrockAC-服务器版-Windows安装包.exe"),
    ("personal", PKG / "个人版" / "BedrockAC-个人版-Windows便携版.zip", PKG / "个人版", "BedrockAC-个人版-Windows安装包.exe"),
]
FINAL_LEGACY = PKG / "需安装版" / "BedrockAC-Client-Setup-v1.0.exe"
PROJECT_SRC = ROOT / "client" / "installer-windows"
WORK = ROOT / "build" / "构建文件" / "_setup_publish"

def main():
    for edition, portable_zip, out_dir, exe_name in EDITIONS:
        if not portable_zip.is_file():
            print(f"WARN 缺 {portable_zip}，跳过 {edition} 安装程序（先跑 build_windows_webview.py）")
            continue
        for attempt in range(8):
            if not WORK.exists():
                break
            shutil.rmtree(WORK, ignore_errors=True)
            if WORK.exists():
                import time
                time.sleep(0.4)
        proj = WORK / "project"
        proj.mkdir(parents=True, exist_ok=True)
        for name in ("Installer.csproj", "Program.cs"):
            shutil.copy2(PROJECT_SRC / name, proj / name)
        out = WORK / "out"
        cmd = [
            "dotnet", "publish", str(proj / "Installer.csproj"),
            "--disable-build-servers",
            "-c", "Release", "-r", "win-x64", "--self-contained", "true",
            "-p:PublishSingleFile=true", "-p:EnableCompressionInSingleFile=true",
            "-p:DebugType=none", "-p:DebugSymbols=false",
            "-p:PayloadZip=" + str(portable_zip.resolve()),
            "-o", str(out),
            "--nologo", "-v", "minimal",
        ]
        r = subprocess.run(cmd, capture_output=True, text=False)
        txt = (r.stdout or b"").decode("utf-8", "replace") + (r.stderr or b"").decode("gb18030", "replace")
        exe = out / "BedrockAC-Client-Setup.exe"
        if r.returncode != 0 or not exe.is_file():
            print(txt[-2500:])
            sys.exit("dotnet publish 生成安装程序失败: " + edition)
        final = out_dir / exe_name
        final.parent.mkdir(parents=True, exist_ok=True)
        if final.exists():
            try: final.chmod(0o666)
            except Exception: pass
            final.unlink()
        shutil.move(str(exe), str(final))
        shutil.rmtree(WORK, ignore_errors=True)
        print(f"SETUP {edition.upper()} OK -> {final} ({final.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
