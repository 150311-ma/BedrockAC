"""把 BedrockBans 行为包部署到 BDS SFTP：上传脚本（注入 BDS_KEY）、追加到世界行为包清单。
凭据从环境变量读，或回落到 bans-system/keys.local.json（SFTP_HOST/PORT/USER/PASS）；密钥从 keys.local.json 读。
"""
import hashlib
import json
import os
import pathlib
import time

import paramiko

ROOT = pathlib.Path(__file__).resolve().parent.parent
BACKUP = ROOT / "build" / "构建文件" / "remote-backup"
REMOTE_PACK = "/behavior_packs/BedrockBans"
REMOTE_WORLD_PACKS = "/worlds/Bedrock level/world_behavior_packs.json"
PACK_UUID = "90762137-0b93-4fe3-aa9e-931f84ca30a1"
PACK_VERSION = [1, 0, 0]


def sftp_cred(name, default=None):
    if os.environ.get(name):
        return os.environ[name]
    try:
        k = json.loads((ROOT / "bans-system" / "keys.local.json").read_text(encoding="utf-8"))
        v = k.get(name)
        if v not in (None, ""):
            return v
    except (OSError, ValueError):
        pass
    return default


def connect():
    t = paramiko.Transport((sftp_cred("SFTP_HOST"), int(sftp_cred("SFTP_PORT", 22))))
    t.connect(username=sftp_cred("SFTP_USER"), password=sftp_cred("SFTP_PASS"))
    return t, paramiko.SFTPClient.from_transport(t)


def md5(b):
    return hashlib.md5(b).hexdigest()


def ensure_dir(s, path):
    cur = ""
    for p in [x for x in path.split("/") if x]:
        cur += "/" + p
        try:
            s.stat(cur)
        except IOError:
            s.mkdir(cur)


def render_main(src, keys):
    """上传前在内存中注入域名与密钥占位符（不写回源文件）。"""
    out = src
    for token, field in (("__BANS_HOST__", "BANS_HOST"), ("__BDS_KEY__", "BDS_KEY")):
        if token not in out:
            continue
        val = str(keys.get(field) or "").strip()
        if not val:
            raise RuntimeError(f"keys.local.json 缺少 {field}（用于替换 {token}）")
        out = out.replace(token, val)
    left = [t for t in ("__BANS_HOST__", "__BDS_KEY__") if t in out]
    if left:
        raise RuntimeError("main.js 仍有未替换占位符: " + ", ".join(left))
    return out


def main():
    keys = json.loads((ROOT / "bans-system" / "keys.local.json").read_text(encoding="utf-8"))
    main_js = render_main((ROOT / "bds-bans" / "scripts" / "main.js").read_text(encoding="utf-8"), keys)
    manifest = (ROOT / "bds-bans" / "manifest.json").read_bytes()

    stamp = time.strftime("%Y%m%d-%H%M%S")
    t, s = connect()
    try:
        ensure_dir(s, REMOTE_PACK)
        ensure_dir(s, REMOTE_PACK + "/scripts")
        for rel, data in (("manifest.json", manifest), ("scripts/main.js", main_js.encode("utf-8"))):
            remote = REMOTE_PACK + "/" + rel
            # 旧版停止备份：不再保存旧版远端文件
            with s.open(remote, "wb") as f:
                f.write(data)
            back = s.open(remote).read()
            print("UPLOAD", remote, "md5", md5(data), "verified", md5(data) == md5(back))
            if md5(data) != md5(back):
                raise RuntimeError("md5 mismatch " + remote)

        raw = s.open(REMOTE_WORLD_PACKS).read()
        packs = json.loads(raw.decode("utf-8"))
        if not any(isinstance(p, dict) and p.get("pack_id") == PACK_UUID for p in packs):
            packs.append({"pack_id": PACK_UUID, "version": PACK_VERSION})
            data = (json.dumps(packs, indent=2, ensure_ascii=False) + "\n").encode("utf-8")
            with s.open(REMOTE_WORLD_PACKS, "wb") as f:
                f.write(data)
            print("WORLD PACKS updated:", [p.get("pack_id") for p in packs])
        else:
            print("WORLD PACKS already contains", PACK_UUID)
    finally:
        s.close()
        t.close()


if __name__ == "__main__":
    main()
