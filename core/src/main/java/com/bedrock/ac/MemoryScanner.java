package com.bedrock.ac;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * 内存扫描（ACE 的 ms_scan_* 口径移植，纯 JVM 只读自身进程 /proc）：
 * <ul>
 *   <li>{@code mem.hidden}：可执行映射来自 memfd / ashmem / (deleted) / 临时目录 / 双开等——模块不落盘；</li>
 *   <li>{@code mem.elf}：匿名/私有可执行内存里出现 ELF 头（7F 45 4C 46）——内存加载的 .so / 注入器；</li>
 *   <li>{@code mem.hook}：可执行内存里命中 hook/外挂框架特征串（frida gum/lsposed/zygisk/riru/magisk/sandhook…）；</li>
 *   <li>{@code mem.exec}：私有可写可执行（RWX）内存段（桌面端在 C# 客户端做，本类不重复计 hook.rwx）。</li>
 * </ul>
 * 只读自身进程；读取失败/拿不到 maps 返回空（绝不误报）；有区域数（96）与总扫描字节（2MB）上限，避免拖慢游戏。
 */
public final class MemoryScanner {

    public record Hit(String rule, String detail) { }

    private static final int MAX_MAPS_TEXT = 1 << 20;
    private static final int MAX_REGIONS_SCAN = 96;
    private static final int BYTES_PER_REGION = 48 * 1024;
    private static final int MAX_TOTAL_SCAN = 2 * 1024 * 1024;
    private static final int ELF_SEARCH_LIMIT = 4096;

    /** 可执行段来源可疑：不落盘 / 临时目录 / 双开 / 调试注入常见路径 */
    private static final String[] HIDDEN_PATH_TOKENS = {
        "memfd:", "/dev/ashmem", "(deleted)", "/data/local/tmp", "/data/adb/",
        "/sdcard/", "/storage/emulated/", "/tmp/", "/temp/", "/dev/zero",
        "magisk", "zygisk", "riru", "lsposed",
    };

    /** hook / 外挂框架特征串（ASCII 与 UTF-16LE 两种编码都查） */
    static final String[] HOOK_TOKENS = {
        "frida", "gum-js-loop", "frida-agent", "frida-gadget", "pool-frida",
        "xposed", "lsposed", "edxposed", "substrate", "cydia",
        "zygisk", "riru", "magisk", "magiskd",
        "sandhook", "libsandhook", "libepic", "libdobby", "libpine", "libwhale",
        "ms_hook_opcode", "inline_hook_opcode", "ano_application",
        "horion", "ambrosial", "lunahack", "packetlogger", "cheatengine", "x64dbg",
    };

    private MemoryScanner() { }

    public static List<Hit> scan(Probe probe) {
        List<Hit> hits = new ArrayList<>();
        if (probe == null) { return hits; }
        String maps;
        try { maps = probe.readText("/proc/self/maps", MAX_MAPS_TEXT); }
        catch (Throwable t) { return hits; }
        if (maps == null || maps.isBlank()) { return hits; }

        List<Region> regions = parseMaps(maps);
        Set<String> hiddenPaths = new LinkedHashSet<>();
        boolean elfFound = false;
        String elfWhere = "";
        Set<String> hookTokens = new LinkedHashSet<>();

        int scannedRegions = 0;
        int scannedBytes = 0;
        for (Region rg : regions) {
            if (!rg.exec) { continue; }
            if (isHiddenPath(rg.path)) hiddenPaths.add(shortPath(rg.path));
            // 只对匿名/私有可执行段或来源可疑路径读内容；正常系统库/应用自带 .so 不读（减少开销与误报）
            if (!rg.anonymous && !isHiddenPath(rg.path)) { continue; }
            if (scannedRegions >= MAX_REGIONS_SCAN || scannedBytes >= MAX_TOTAL_SCAN) { continue; }
            long size = rg.end - rg.start;
            if (size <= 0) { continue; }
            int want = (int) Math.min(Math.min(size, BYTES_PER_REGION), MAX_TOTAL_SCAN - scannedBytes);
            if (want < 16) { continue; }
            byte[] buf = null;
            try { buf = probe.readMemory(rg.start, want); }
            catch (Throwable t) { buf = null; }
            if (buf == null || buf.length < 4) { continue; }
            scannedRegions++;
            scannedBytes += buf.length;

            if (!elfFound && hasElfMagic(buf)) {
                elfFound = true;
                elfWhere = String.format(Locale.ROOT, "0x%x(%s,%dKB)", rg.start, rg.path.isEmpty() ? "anon" : shortPath(rg.path), size / 1024);
            }
            for (String tok : matchHookTokens(buf)) hookTokens.add(tok);
            if (hookTokens.size() >= 6) { hookTokens.add("*"); }
        }

        if (!hiddenPaths.isEmpty()) {
            hits.add(new Hit(Rules.MEM_HIDDEN, "可执行段来自内存/临时/可疑路径: " + String.join(", ", hiddenPaths)));
        }
        if (elfFound) {
            hits.add(new Hit(Rules.MEM_ELF, "可执行内存中发现 ELF 头（内存加载模块/注入器）@" + elfWhere));
        }
        if (!hookTokens.isEmpty()) {
            Set<String> shown = new LinkedHashSet<>(hookTokens);
            shown.remove("*");
            hits.add(new Hit(Rules.MEM_HOOK, "可执行内存命中 hook/外挂框架特征: " + String.join(", ", shown)));
        }
        return hits;
    }

    // ── 纯函数部分（可单测）──────────────────────────────────────────────────

    static final class Region {
        final long start, end;
        final String perms, path;
        final boolean exec, anonymous;
        Region(long start, long end, String perms, String path) {
            this.start = start; this.end = end; this.perms = perms == null ? "" : perms;
            this.path = path == null ? "" : path;
            this.exec = this.perms.indexOf('x') >= 0;
            this.anonymous = this.path.isEmpty() || this.path.startsWith("[");
        }
    }

    static List<Region> parseMaps(String maps) {
        List<Region> out = new ArrayList<>();
        for (String raw : maps.split("\\R")) {
            String line = raw.trim();
            if (line.isEmpty()) { continue; }
            String[] parts = line.split("\\s+", 6);
            if (parts.length < 2) { continue; }
            int dash = parts[0].indexOf('-');
            if (dash <= 0) { continue; }
            long start, end;
            try {
                start = Long.parseUnsignedLong(parts[0].substring(0, dash), 16);
                end = Long.parseUnsignedLong(parts[0].substring(dash + 1), 16);
            } catch (NumberFormatException e) { continue; }
            String path = parts.length >= 6 ? parts[5].trim() : "";
            out.add(new Region(start, end, parts[1], path));
        }
        return out;
    }

    static boolean isHiddenPath(String path) {
        if (path == null || path.isEmpty()) { return false; }
        String low = path.toLowerCase(Locale.ROOT);
        for (String t : HIDDEN_PATH_TOKENS) {
            if (low.contains(t)) { return true; }
        }
        return false;
    }

    static boolean hasElfMagic(byte[] buf) {
        if (buf == null || buf.length < 4) { return false; }
        int limit = Math.min(buf.length - 3, ELF_SEARCH_LIMIT);
        for (int i = 0; i < limit; i++) {
            if (buf[i] == 0x7f && buf[i + 1] == 'E' && buf[i + 2] == 'L' && buf[i + 3] == 'F') { return true; }
        }
        return false;
    }

    static List<String> matchHookTokens(byte[] buf) {
        List<String> out = new ArrayList<>();
        if (buf == null || buf.length < 4) { return out; }
        String ascii = new String(buf, StandardCharsets.ISO_8859_1).toLowerCase(Locale.ROOT);
        String utf16 = "";
        try {
            int even = buf.length & ~1;
            if (even >= 4) { utf16 = new String(buf, 0, even, StandardCharsets.UTF_16LE).toLowerCase(Locale.ROOT); }
        } catch (Throwable ignored) { utf16 = ""; }
        for (String tok : HOOK_TOKENS) {
            if (ascii.contains(tok) || (!utf16.isEmpty() && utf16.contains(tok))) { out.add(tok); }
        }
        return out;
    }

    private static String shortPath(String p) {
        if (p == null) { return ""; }
        String s = p.trim();
        return s.length() > 64 ? "…" + s.substring(s.length() - 63) : s;
    }
}
