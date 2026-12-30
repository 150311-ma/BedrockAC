package com.bedrock.ac.dedicated;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Locale;

/**
 * 客户端热更新（应用内自更新）：
 *   1) GET /api/client/update?channel=personal|server|public 查最新 versionCode / sha256 / 下载地址
 *   2) 下载 APK 到 cacheDir/update/update.apk 并校验 sha256
 *   3) 通过 ApkProvider 临时授权 + 系统安装器覆盖安装（同签名升级，保留设备注册/配置数据）
 */
public final class Updater {
    private static final long MIN_APK_BYTES = 1024;
    private static final long MAX_APK_BYTES = 30L * 1024 * 1024;
    private static volatile boolean busy = false;

    private Updater() { }

    /** 渠道来自 assets/edition.properties：personal（个人版）/ server（服务器版）/ public（公开版）。 */
    public static String channel(Context c) {
        try (InputStream in = c.getAssets().open("edition.properties")) {
            java.util.Properties p = new java.util.Properties();
            p.load(in);
            String ch = p.getProperty("channel", "").trim();
            if (!ch.isEmpty()) return ch;
        } catch (Exception ignored) { }
        try (InputStream in = c.getAssets().open("personal.properties")) { return "personal"; }
        catch (Exception e) { return "public"; }
    }

    public static long currentVersionCode(Context c) {
        try {
            PackageInfo pi = c.getPackageManager().getPackageInfo(c.getPackageName(), 0);
            return Build.VERSION.SDK_INT >= 28 ? pi.getLongVersionCode() : (long) pi.versionCode;
        } catch (Exception e) { return 0; }
    }

    public static String currentVersionName(Context c) {
        try {
            PackageInfo pi = c.getPackageManager().getPackageInfo(c.getPackageName(), 0);
            return pi.versionName == null ? "" : pi.versionName;
        } catch (Exception e) { return ""; }
    }

    private static String normHost(String raw) {
        String h = raw == null ? "" : raw.trim();
        if (h.isEmpty()) return "";
        if (!h.startsWith("http://") && !h.startsWith("https://")) h = "https://" + h;
        while (h.endsWith("/")) h = h.substring(0, h.length() - 1);
        return h;
    }

    private static String readAll(InputStream in) throws Exception {
        if (in == null) return "";
        StringBuilder sb = new StringBuilder();
        try (BufferedReader br = new BufferedReader(new InputStreamReader(in, "UTF-8"))) {
            String line; while ((line = br.readLine()) != null && sb.length() < 8000) sb.append(line);
        }
        return sb.toString();
    }

    private static JSONObject fetchInfo(String host, String key, String channel) throws Exception {
        HttpURLConnection conn = (HttpURLConnection) new URL(host + "/api/client/update?channel=" + channel).openConnection();
        conn.setConnectTimeout(8000); conn.setReadTimeout(10000);
        conn.setRequestProperty("X-Client-Key", key);
        try {
            int code = conn.getResponseCode();
            String txt = readAll(code >= 400 ? conn.getErrorStream() : conn.getInputStream());
            if (code == 404) return null;
            if (code != 200) throw new RuntimeException("HTTP " + code);
            JSONObject j = new JSONObject(txt);
            return j.optBoolean("ok", false) ? j : null;
        } finally {
            conn.disconnect();
        }
    }

    /** 检查更新：有新版本弹窗；silent=true 时无更新/失败不打扰（服务器版启动自动检查用）。 */
    public static void checkAndPrompt(Activity act, boolean silent) {
        SharedPreferences prefs = act.getSharedPreferences("bedrockac_client", Context.MODE_PRIVATE);
        String host = normHost(prefs.getString("host", ""));
        String key = prefs.getString("clientKey", "");
        if (host.isEmpty() || key.isEmpty()) {
            if (!silent) Toast.makeText(act, "请先完成面板地址 / 客户端密钥配置", Toast.LENGTH_SHORT).show();
            return;
        }
        final String channel = channel(act);
        final long cur = currentVersionCode(act);
        if (!silent) Toast.makeText(act, "正在检查更新…", Toast.LENGTH_SHORT).show();
        new Thread(() -> {
            final Handler ui = new Handler(Looper.getMainLooper());
            try {
                JSONObject info = fetchInfo(host, key, channel);
                if (info == null) {
                    if (!silent) ui.post(() -> Toast.makeText(act, "已是最新版本（" + currentVersionName(act) + "）", Toast.LENGTH_SHORT).show());
                    return;
                }
                final long vc = info.optLong("versionCode", 0);
                final String ver = info.optString("version", "");
                final String notes = info.optString("notes", "");
                if (vc <= cur) {
                    if (!silent) ui.post(() -> Toast.makeText(act, "已是最新版本（" + currentVersionName(act) + "）", Toast.LENGTH_SHORT).show());
                    return;
                }
                prefs.edit().putString("upd_version", ver).putLong("upd_version_code", vc)
                        .putString("upd_sha256", info.optString("sha256", ""))
                        .putString("upd_url", info.optString("url", ""))
                        .putString("upd_notes", notes).apply();
                ui.post(() -> {
                    try {
                        if (silent) {
                            // 自动更新（所有版本统一）：发现新版本直接下载并调起系统安装器，保留设备注册与配置
                            Toast.makeText(act, "发现新版本 " + ver + "，正在自动下载更新…", Toast.LENGTH_SHORT).show();
                            startDownload(act);
                            return;
                        }
                        new AlertDialog.Builder(act)
                                .setTitle("发现新版本 " + ver)
                                .setMessage((notes.isEmpty() ? "建议更新到最新版本。" : notes) + "\n\n下载完成后调起系统安装，设备注册与配置会保留。")
                                .setPositiveButton("立即更新", (d, w) -> startDownload(act))
                                .setNegativeButton("稍后", null)
                                .show();
                    } catch (Exception ignored) { }
                });
            } catch (Exception e) {
                if (!silent) {
                    final String msg = e.getMessage() == null ? e.toString() : e.getMessage();
                    ui.post(() -> Toast.makeText(act, "检查更新失败：" + msg, Toast.LENGTH_SHORT).show());
                }
            }
        }, "bedrockac-update-check").start();
    }

    /** 下载并调起系统安装；无「安装未知应用」权限时先去授权，返回后由 Activity onResume 续跑。 */
    public static void startDownload(Activity act) {
        if (busy) return;
        SharedPreferences prefs = act.getSharedPreferences("bedrockac_client", Context.MODE_PRIVATE);
        if (Build.VERSION.SDK_INT >= 26 && !act.getPackageManager().canRequestPackageInstalls()) {
            prefs.edit().putBoolean("upd_pending", true).apply();
            try {
                act.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + act.getPackageName())));
                Toast.makeText(act, "请允许本应用安装未知应用，返回后自动继续下载更新", Toast.LENGTH_LONG).show();
            } catch (Exception e) {
                Toast.makeText(act, "无法打开安装权限设置：" + e.getMessage(), Toast.LENGTH_SHORT).show();
            }
            return;
        }
        prefs.edit().putBoolean("upd_pending", false).apply();
        final String host = normHost(prefs.getString("host", ""));
        final String key = prefs.getString("clientKey", "");
        final String url = prefs.getString("upd_url", "");
        final String sha = prefs.getString("upd_sha256", "");
        final String ver = prefs.getString("upd_version", "");
        if (host.isEmpty() || key.isEmpty() || url.isEmpty() || sha.isEmpty()) {
            Toast.makeText(act, "缺少更新信息，请先点「检查更新」", Toast.LENGTH_SHORT).show();
            return;
        }
        busy = true;
        Toast.makeText(act, "开始下载更新 " + ver + "…", Toast.LENGTH_SHORT).show();
        new Thread(() -> {
            HttpURLConnection conn = null;
            String err = null;
            File outFile = null;
            try {
                File dir = new File(act.getCacheDir(), "update");
                if (!dir.exists() && !dir.mkdirs()) throw new RuntimeException("无法创建缓存目录");
                File tmp = new File(dir, "update.apk.tmp");
                outFile = new File(dir, "update.apk");
                String full = url.startsWith("http") ? url : host + url;
                full += (full.contains("?") ? "&" : "?") + "channel=" + channel(act);
                conn = (HttpURLConnection) new URL(full).openConnection();
                conn.setConnectTimeout(10000); conn.setReadTimeout(30000);
                conn.setRequestProperty("X-Client-Key", key);
                int code = conn.getResponseCode();
                if (code != 200) throw new RuntimeException("HTTP " + code);
                MessageDigest md = MessageDigest.getInstance("SHA-256");
                long total = 0;
                try (InputStream in = conn.getInputStream(); OutputStream os = new FileOutputStream(tmp)) {
                    byte[] buf = new byte[16384];
                    int n;
                    while ((n = in.read(buf)) > 0) {
                        os.write(buf, 0, n);
                        md.update(buf, 0, n);
                        total += n;
                        if (total > MAX_APK_BYTES) throw new RuntimeException("APK 过大");
                    }
                }
                if (total < MIN_APK_BYTES) throw new RuntimeException("下载内容过小");
                StringBuilder hex = new StringBuilder();
                for (byte b : md.digest()) hex.append(String.format(Locale.ROOT, "%02x", b));
                if (!hex.toString().equalsIgnoreCase(sha)) throw new RuntimeException("sha256 校验失败（下载不完整或被篡改）");
                if (outFile.exists() && !outFile.delete()) throw new RuntimeException("旧安装包清理失败");
                if (!tmp.renameTo(outFile)) throw new RuntimeException("保存安装包失败");
            } catch (Exception e) {
                err = e.getMessage() == null ? e.toString() : e.getMessage();
            } finally {
                if (conn != null) conn.disconnect();
                busy = false;
            }
            final String fmsg = err;
            final File apk = outFile;
            new Handler(Looper.getMainLooper()).post(() -> {
                if (fmsg != null) Toast.makeText(act, "更新下载失败：" + fmsg, Toast.LENGTH_LONG).show();
                else install(act, ver);
            });
        }, "bedrockac-update-dl").start();
    }

    private static void install(Activity act, String ver) {
        try {
            Uri uri = ApkProvider.uriFor();
            Intent it = new Intent(Intent.ACTION_VIEW);
            it.setDataAndType(uri, "application/vnd.android.package-archive");
            it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            try { act.grantUriPermission("com.android.packageinstaller", uri, Intent.FLAG_GRANT_READ_URI_PERMISSION); } catch (Exception ignored) { }
            try { act.grantUriPermission("com.google.android.packageinstaller", uri, Intent.FLAG_GRANT_READ_URI_PERMISSION); } catch (Exception ignored) { }
            act.startActivity(it);
            Toast.makeText(act, "更新 " + ver + " 已下载，请在系统弹窗点「更新 / 安装」", Toast.LENGTH_LONG).show();
        } catch (Exception e) {
            Toast.makeText(act, "调起系统安装器失败：" + e.getMessage(), Toast.LENGTH_LONG).show();
        }
    }
}
