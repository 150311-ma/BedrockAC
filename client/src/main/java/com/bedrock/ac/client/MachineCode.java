package com.bedrock.ac.client;

import java.io.InputStream;
import java.net.NetworkInterface;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Enumeration;
import java.util.List;
import java.util.Locale;
import java.util.Properties;
import java.util.concurrent.TimeUnit;

/**
 * 设备机器码（HWID）——与 Windows WebView 客户端同一口径：
 * 固定盐 BedrockAC-Device-v1 + 平台稳定标识（Windows: MachineGuid + 计算机名；Linux/Android: /etc/machine-id + 主机名；macOS/其它: 网卡 MAC 排序 + 主机名）
 * → SHA-256 取前 16 字节 → 32 位大写十六进制。服务端要求 16~64 位十六进制，作为设备封禁与上报校验依据。
 */
public final class MachineCode {

    private static final String SALT = "BedrockAC-Device-v1";
    private static volatile String cached;

    private MachineCode() { }

    public static String code() {
        String c = cached;
        if (c != null) { return c; }
        synchronized (MachineCode.class) {
            if (cached == null) { cached = compute(); }
            return cached;
        }
    }

    private static String compute() {
        try {
            String os = System.getProperty("os.name", "").toLowerCase(Locale.ROOT);
            List<String> parts = new ArrayList<>();
            parts.add(SALT);
            if (os.contains("win")) {
                // ★ 与 Windows WebView 客户端（MachineId.cs）完全同一口径：
                //   BedrockAC-Device-v1|guid=<HKLM\SOFTWARE\Microsoft\Cryptography\MachineGuid>|mach=<COMPUTERNAME>
                //   guid 读不到时才追加 mac=<网卡(去隧道/回环)排序前3>；不再用 Java 的 InetAddress 主机名（可能返回小写/FQDN/随网络变化）
                String guid = firstNonEmpty(windowsMachineGuid(), "");
                String host = firstNonEmpty(System.getenv("COMPUTERNAME"), envHostName(), "");
                parts.add("guid=" + guid);
                parts.add("mach=" + host);
                if (guid.isEmpty()) { parts.add("mac=" + macList()); }
            } else {
                String host = firstNonEmpty(System.getenv("HOSTNAME"), envHostName(), "");
                String mid = firstNonEmpty(readSmall("/etc/machine-id"), readSmall("/var/lib/dbus/machine-id"),
                        readSmall("/sys/class/dmi/id/product_uuid"), "");
                parts.add("mid=" + mid);
                parts.add("mach=" + host);
                if (mid.isEmpty()) { parts.add("mac=" + macList()); }
            }
            return digestOf(parts.toArray(new String[0]));
        } catch (Throwable t) {
            return "00000000000000000000000000000000";
        }
    }

    private static String envHostName() {
        try {
            String h = java.net.InetAddress.getLocalHost().getHostName();
            return h == null ? "" : h.trim();
        } catch (Throwable t) { return ""; }
    }

    /** 按固定顺序拼接段 → SHA-256 前 16 字节 → 32 位大写 hex（测试可直接验证与 Windows 口径一致）。 */
    public static String digestOf(String... parts) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(String.join("|", parts).getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder(32);
            for (int i = 0; i < 16; i++) { sb.append(String.format("%02X", digest[i])); }
            return sb.toString();
        } catch (Throwable t) { return "00000000000000000000000000000000"; }
    }

    private static String windowsMachineGuid() {
        // /reg:64 强制读 64 位注册表视图（32 位 JVM 下默认会落 WOW6432Node，读不到 MachineGuid → 回落到 MAC 导致设备码变化）
        String g = queryRegGuid(new String[]{"reg", "query", "HKLM\\SOFTWARE\\Microsoft\\Cryptography", "/v", "MachineGuid", "/reg:64"});
        if (!g.isEmpty()) { return g; }
        return queryRegGuid(new String[]{"reg", "query", "HKLM\\SOFTWARE\\Microsoft\\Cryptography", "/v", "MachineGuid"});
    }

    private static String queryRegGuid(String[] cmd) {
        Process p = null;
        try {
            p = new ProcessBuilder(cmd).redirectErrorStream(true).start();
            if (!p.waitFor(1800, TimeUnit.MILLISECONDS)) { p.destroyForcibly(); return ""; }
            String out;
            try (InputStream in = p.getInputStream()) { out = new String(in.readAllBytes(), StandardCharsets.ISO_8859_1); }
            int i = out.indexOf("MachineGuid");
            if (i < 0) { return ""; }
            int j = out.indexOf("REG_SZ", i);
            if (j < 0) { return ""; }
            String tail = out.substring(j + 6).trim();
            int nl = tail.indexOf('\n'); if (nl >= 0) { tail = tail.substring(0, nl).trim(); }
            int cr = tail.indexOf('\r'); if (cr >= 0) { tail = tail.substring(0, cr).trim(); }
            return tail;
        } catch (Throwable t) {
            return "";
        } finally {
            if (p != null) { try { p.destroy(); } catch (Throwable ignored) { } }
        }
    }

    private static String macList() {
        try {
            List<String> macs = new ArrayList<>();
            Enumeration<NetworkInterface> en = NetworkInterface.getNetworkInterfaces();
            if (en != null) {
                while (en.hasMoreElements()) {
                    NetworkInterface ni = en.nextElement();
                    try {
                        String nmLow = String.valueOf(ni.getName() == null ? "" : ni.getName()).toLowerCase(Locale.ROOT)
                                + " " + String.valueOf(ni.getDisplayName() == null ? "" : ni.getDisplayName()).toLowerCase(Locale.ROOT);
                        boolean tunnel = nmLow.contains("tunnel") || nmLow.contains("teredo") || nmLow.contains("isatap");
                        if (!ni.isLoopback() && !tunnel) {
                            byte[] hw = ni.getHardwareAddress();
                            if (hw != null && hw.length >= 6) {
                                StringBuilder sb = new StringBuilder();
                                for (byte b : hw) { sb.append(String.format("%02X", b)); }
                                macs.add(sb.toString());
                            }
                        }
                    } catch (Throwable ignored) { }
                }
            }
            Collections.sort(macs);
            if (macs.size() > 3) { macs = macs.subList(0, 3); }
            return String.join(",", macs);
        } catch (Throwable t) { return ""; }
    }

    private static String readSmall(String path) {
        try {
            Path p = Path.of(path);
            if (!Files.isRegularFile(p)) { return ""; }
            String s = Files.readString(p, StandardCharsets.ISO_8859_1).trim();
            return s.length() > 128 ? s.substring(0, 128) : s;
        } catch (Throwable t) { return ""; }
    }

    private static String firstNonEmpty(String... xs) {
        for (String x : xs) { if (x != null && !x.trim().isEmpty()) { return x.trim(); } }
        return "";
    }
}
