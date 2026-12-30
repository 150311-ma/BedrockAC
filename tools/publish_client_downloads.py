"""发布客户端下载中心文件到 Worker KV（分块存储，供 /dl/<channel>/<id> 流式下载）。

- 每个文件按 20MB 分块写入 KV：`dl:<channel>:<id>:<idx>`（二进制）
- 元数据：`dlMeta:<channel>:<id>`（JSON），索引：`dlIndex`（JSON，公开给 /api/public/client/files）
- 帮助中心「客户端下载」页直接链接到 /dl/<channel>/<id>
用法: python tools/publish_client_downloads.py [--force]
"""
import argparse
import hashlib
import json
import pathlib
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
KEYS = ROOT / "bans-system" / "keys.local.json"
PKG = ROOT / "build" / "安装包"
CHUNK = 4 * 1024 * 1024  # 4MB / 块（大块 KV 冷读慢、首字节延迟高；4MB 配合 Worker 并发预取与边缘缓存更快）

CHANNELS = [
    ("public", "公开版", "公开版", "公开分发：玩家首次使用需填写服主提供的客户端密钥"),
    ("server", "服务器版", "服务器版", "本服务器专用：预置服务器地址与密钥，填玩家名即可连接"),
]
# 个人版不再在帮助中心公开分发（如需清理旧 KV：脚本会自动删除 personal 通道已发布的分块）
PRUNE_CHANNELS = ["personal"]

SPECS = [
    ("windows-exe", "BedrockAC-{cn}-Windows安装包.exe", "Windows 安装版", "windows",
     "application/vnd.microsoft.portable-executable"),
    ("windows-portable", "BedrockAC-{cn}-Windows便携版.zip", "Windows 便携版", "windows",
     "application/zip"),
    ("android-apk", "BedrockAC-{cn}.apk", "Android 安装包（APK）", "android",
     "application/vnd.android.package-archive"),
    ("jar", "BedrockAC-{cn}-jar版.zip", "jar 轻量版（Windows / macOS / Linux，需 Java 17+）", "jar",
     "application/zip"),
]


def get_keys():
    k = json.loads(KEYS.read_text(encoding="utf-8"))
    token = k.get("CF_API_TOKEN")
    acc = k.get("CF_ACCOUNT_ID")
    kv = k.get("CF_KV_ID")
    if not token:
        sys.exit("缺少 CF_API_TOKEN")
    if not acc:
        sys.exit("缺少 CF_ACCOUNT_ID")
    return token, acc, kv


def api(token, acc, method, kv, key, body=None, ctype="application/octet-stream", timeout=180):
    url = f"https://api.cloudflare.com/client/v4/accounts/{acc}/storage/kv/namespaces/{kv}/values/" + urllib.parse.quote(key, safe="")
    req = urllib.request.Request(url, data=body, method=method,
                                 headers={"Authorization": "Bearer " + token, "Content-Type": ctype})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            raw = r.read().decode("utf-8", "replace")
            return r.status, raw
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", "replace")


def ensure_kv_ns(token, acc, kv):
    if kv:
        return kv
    url = f"https://api.cloudflare.com/client/v4/accounts/{acc}/storage/kv/namespaces?per_page=100"
    req = urllib.request.Request(url, headers={"Authorization": "Bearer " + token})
    with urllib.request.urlopen(req, timeout=60) as r:
        j = json.loads(r.read().decode("utf-8"))
    for ns in j.get("result") or []:
        if ns.get("title") == "bedrock-bans":
            return ns["id"]
    sys.exit("找不到 KV 命名空间 bedrock-bans")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--force", action="store_true", help="忽略已发布校验，强制重新上传")
    a = ap.parse_args()
    token, acc, kv = get_keys()
    kv = ensure_kv_ns(token, acc, kv)

    index_files = []
    total_bytes = 0
    t0 = time.time()
    for ch_id, ch_name, folder, ch_note in CHANNELS:
        for fid, pattern, label, platform, ctype in SPECS:
            fn = pattern.format(cn=folder)
            path = PKG / folder / fn
            if not path.is_file():
                print("SKIP 缺文件", path)
                continue
            data = path.read_bytes()
            sha = hashlib.sha256(data).hexdigest()
            meta_key = f"dlMeta:{ch_id}:{fid}"
            chunks = max(1, (len(data) + CHUNK - 1) // CHUNK)
            unchanged = False
            if not a.force:
                st, raw = api(token, acc, "GET", kv, meta_key, timeout=30)
                if st == 200:
                    try:
                        old = json.loads(raw)
                        unchanged = old.get("sha256") == sha and int(old.get("chunks") or 0) == chunks
                    except ValueError:
                        pass
            if not unchanged:
                for i in range(chunks):
                    part = data[i * CHUNK:(i + 1) * CHUNK]
                    st, raw = 0, ""
                    for attempt in range(4):
                        try:
                            st, raw = api(token, acc, "PUT", kv, f"dl:{ch_id}:{fid}:{i}", part)
                        except Exception as e:  # 网络抖动 / 远端强制断开：退避重试
                            st, raw = 0, str(e)
                        if st == 200:
                            break
                        time.sleep(2 + attempt * 2)
                    if st != 200:
                        sys.exit(f"上传失败 {ch_id}/{fid} 块 {i}: HTTP {st} {raw[:200]}")
                # 清理旧的多余分块
                st, raw = api(token, acc, "GET", kv, meta_key, timeout=30)
                if st == 200:
                    try:
                        old_n = int(json.loads(raw).get("chunks") or 0)
                        for i in range(chunks, old_n):
                            api(token, acc, "DELETE", kv, f"dl:{ch_id}:{fid}:{i}", timeout=30)
                    except ValueError:
                        pass
                meta = {
                    "channel": ch_id, "id": fid, "label": label, "platform": platform,
                    "filename": fn, "size": len(data), "sha256": sha, "chunks": chunks,
                    "contentType": ctype, "updatedAt": int(time.time() * 1000),
                }
                st, raw = api(token, acc, "PUT", kv, meta_key, json.dumps(meta, ensure_ascii=False).encode("utf-8"),
                              ctype="application/json")
                if st != 200:
                    sys.exit(f"写元数据失败 {meta_key}: HTTP {st} {raw[:200]}")
                print(f"UPLOAD {ch_id}/{fid}  {fn}  {len(data)/1048576:.1f}MB  {chunks} 块  sha256={sha[:12]}…")
            else:
                st, raw = api(token, acc, "GET", kv, meta_key, timeout=30)
                meta = json.loads(raw)
                print(f"OK     {ch_id}/{fid}  {fn}  未变化跳过上传")
            total_bytes += len(data)
            index_files.append({
                "channel": ch_id, "channelName": ch_name, "channelNote": ch_note,
                "id": fid, "label": label, "platform": platform,
                "filename": meta.get("filename", fn), "size": int(meta.get("size") or len(data)),
                "sha256": meta.get("sha256", sha), "updatedAt": int(meta.get("updatedAt") or 0),
                "url": f"/dl/{ch_id}/{fid}",
            })
    # 清理已下线的渠道（个人版）：删除旧元数据与分块
    for pch in PRUNE_CHANNELS:
        for fid, _pat, _lab, _plat, _ct in SPECS:
            mk = f"dlMeta:{pch}:{fid}"
            st, raw = api(token, acc, "GET", kv, mk, timeout=30)
            if st != 200:
                continue
            try:
                oldn = int(json.loads(raw).get("chunks") or 0)
            except ValueError:
                oldn = 0
            for i in range(oldn):
                api(token, acc, "DELETE", kv, f"dl:{pch}:{fid}:{i}", timeout=30)
            api(token, acc, "DELETE", kv, mk, timeout=30)
            print(f"PRUNE  {pch}/{fid} 已删除（渠道下线）")
    index = {"ok": True, "updatedAt": int(time.time() * 1000), "files": index_files}
    st, raw = api(token, acc, "PUT", kv, "dlIndex", json.dumps(index, ensure_ascii=False).encode("utf-8"),
                  ctype="application/json")
    if st != 200:
        sys.exit(f"写索引失败: HTTP {st} {raw[:200]}")
    print(f"DONE {len(index_files)} 个文件 / {total_bytes/1048576:.1f}MB 用时 {time.time()-t0:.0f}s -> dlIndex")


if __name__ == "__main__":
    main()
