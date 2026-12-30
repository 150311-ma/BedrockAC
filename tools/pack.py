"""把编译后的 class 精确打成 3 个交付 jar，占位桩与测试类不会混进去。

用法: python tools/pack.py build/构建文件/verify build/构建文件
"""
import pathlib
import sys
import zipfile

verify = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "build/构建文件/verify")
out = pathlib.Path(sys.argv[2] if len(sys.argv) > 2 else "build/构建文件")
out.mkdir(parents=True, exist_ok=True)
base = verify / "com/bedrock/ac"


def classes(subdir=None):
    folder = base if subdir is None else base / subdir
    return sorted(folder.glob("*.class")) if folder.is_dir() else []


def pack(name, groups, extras=()):
    target = out / name
    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as z:
        for files in groups:
            for p in files:
                z.write(p, p.relative_to(verify).as_posix())
        for src, arc in extras:
            src = pathlib.Path(src)
            if src.exists():
                z.write(src, arc)
    print(f"{name}: {target.stat().st_size} bytes")


pack("bedrock-ac-core.jar", [classes()])
pack("bedrock-ac-client.jar", [classes(), classes("client")])
pack("BedrockAC-server-plugin.jar", [classes(), classes("server")],
     [("server/resources/plugin.yml", "plugin.yml")])


def pack_with_main(name, groups, main_class):
    """带 Main-Class 的可执行 jar（专用客户端 GUI）。"""
    target = out / name
    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("META-INF/MANIFEST.MF",
                   "Manifest-Version: 1.0\r\nMain-Class: " + main_class + "\r\n\r\n")
        for files in groups:
            for p in files:
                z.write(p, p.relative_to(verify).as_posix())
    print(f"{name}: {target.stat().st_size} bytes")


pack_with_main("BedrockAC-Client.jar", [classes(), classes("client")], "com.bedrock.ac.client.DedicatedClient")
