package com.bedrock.ac;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * 桌面端（Windows / Linux / macOS）检测 —— 补足只有 Android 才有的设备规则。
 *
 * <p>桌面基岩客户端没有 APK 环境，纯 JVM 伴生进程能做的是「进程 / 环境变量 / 程序目录 / Linux /proc」
 * 四类只读检查，不碰游戏进程内存（那需要 native agent，本包不做）。四条规则：
 * <ul>
 *   <li>{@code desk.preload}：注入型环境变量 LD_PRELOAD / DYLD_INSERT_LIBRARIES / WINEDLLOVERRIDES /
 *       *_JAVA_OPTIONS 里的 -javaagent（dll 劫持 / 动态库注入 / JVM agent）</li>
 *   <li>{@code desk.tool}：本机在跑内存修改/调试/注入工具（Cheat Engine、x64dbg、OllyDbg、IDA、Frida、
 *       Process Hacker/System Informer、ArtMoney、Scylla…）</li>
 *   <li>{@code desk.proxy_dll}：程序/游戏目录放了代理 DLL（dinput8.dll、version.dll、winmm.dll、dxgi.dll…）</li>
 *   <li>{@code desk.emulator}：桌面在跑 Android 模拟器/投屏（MuMu、Nox、BlueStacks、LDPlayer、MEmu、Genymotion、PlayCover）</li>
 * </ul>
 *
 * <p>Linux 桌面还白捡了现有 17 条 Android 规则里的 /proc 规则：hook.maps / hook.thread / hook.port /
 * hook.rwx / proc.memfd / dbg.tracer / cpu.bound / clock.skew（见 DesktopClientPlugin.FileProbe 对 /proc 的读取）。
 */
public final class DesktopChecks {

    public record Hit(String rule, int weight, String detail) { }

    public static final String[] PROXY_DLLS = {
        "dinput8.dll", "version.dll", "winmm.dll", "dxgi.dll", "dsound.dll", "d3d9.dll",
        "d3d11.dll", "d3d12.dll", "opengl32.dll", "xinput1_3.dll", "xinput1_4.dll",
        "xinput9_1_0.dll", "d3dcompiler_47.dll", "ucrtbase.dll", "vcruntime140.dll",
        "msvcp140.dll", "dbghelp.dll", "winsta.dll", "nvngx.dll", "secur32.dll",
    };

    public static final String[] TOOL_TOKENS = {
        "cheatengine", "cheat engine", "x64dbg", "x32dbg", "ollydbg", "ida64", "idaq64",
        "idaq.exe", "idaw.exe", "ida.exe", "frida", "systeminformer", "processhacker",
        "procexp64", "procexp.exe", "artmoney", "scylla", "x64netdumper", "megadumper",
        "lunarhack", "horion", "ambrosial", "packetlogger", "wireshark", "httpdebugger",
    };

    public static final String[] EMULATOR_TOKENS = {
        "mumuplayer", "mumunemu", "mumu", "nox.exe", "noxplayer", "bluestacks", "hd-player",
        "ldplayer", "dnplayer", "memu", "microvirt", "genymotion", "playcover", "nox_main",
    };

    private DesktopChecks() { }

    /**
     * 纯函数：喂进环境变量、进程名列表、目录里的文件名列表，返回命中的规则。
     * 测试直接调这个；线上由 {@link #into} 从真实系统收集后调用。
     */
    public static List<Hit> evaluate(Map<String, String> env, List<String> processNames, List<String> filesInDirs) {
        List<Hit> hits = new ArrayList<>();
        Map<String, String> up = new HashMap<>();
        if (env != null) {
            for (Map.Entry<String, String> e : env.entrySet()) {
                if (e.getKey() != null) { up.put(e.getKey().toUpperCase(Locale.ROOT), e.getValue() == null ? "" : e.getValue()); }
            }
        }
        // 1) 注入环境变量
        Set<String> preload = new LinkedHashSet<>();
        String v = up.get("LD_PRELOAD");
        if (v != null && !v.isBlank()) { preload.add("LD_PRELOAD=" + crop(v)); }
        v = up.get("DYLD_INSERT_LIBRARIES");
        if (v != null && !v.isBlank()) { preload.add("DYLD_INSERT_LIBRARIES=" + crop(v)); }
        v = up.get("WINEDLLOVERRIDES");
        if (v != null && !v.isBlank() && !"d3d11=n;d3d10=n;dxgi=n;d3d9=n".equalsIgnoreCase(v.trim())) {
            preload.add("WINEDLLOVERRIDES=" + crop(v));
        }
        for (String key : new String[] {"JAVA_TOOL_OPTIONS", "_JAVA_OPTIONS"}) {
            v = up.get(key);
            if (v != null && (v.toLowerCase(Locale.ROOT).contains("-javaagent") || v.toLowerCase(Locale.ROOT).contains("-agentpath")
                    || v.toLowerCase(Locale.ROOT).contains("-agentlib"))) {
                preload.add(key + "=" + crop(v));
            }
        }
        if (!preload.isEmpty()) {
            hits.add(new Hit(Rules.DESK_PRELOAD, 45, "注入型环境变量: " + String.join("; ", preload)));
        }
        // 2) 调试/修改/注入工具进程
        Set<String> tools = new LinkedHashSet<>();
        Set<String> emus = new LinkedHashSet<>();
        if (processNames != null) {
            for (String raw : processNames) {
                if (raw == null || raw.isBlank()) { continue; }
                String low = baseName(raw).toLowerCase(Locale.ROOT);
                if (low.equals("javaw.exe") || low.equals("java") || low.equals("java.exe")) { continue; }
                for (String t : TOOL_TOKENS) {
                    if (low.contains(t) && tools.size() < 4) { tools.add(low); break; }
                }
                for (String t : EMULATOR_TOKENS) {
                    if (low.contains(t) && emus.size() < 4) { emus.add(low); break; }
                }
            }
        }
        if (!tools.isEmpty()) {
            hits.add(new Hit(Rules.DESK_TOOL, 40, "运行中的调试/修改/注入工具: " + String.join(", ", tools)));
        }
        if (!emus.isEmpty()) {
            hits.add(new Hit(Rules.DESK_EMULATOR, 20, "桌面运行中的模拟器: " + String.join(", ", emus)));
        }
        // 3) 程序目录里的代理 DLL（DLL 劫持式外挂/注入器常用）
        Set<String> proxies = new LinkedHashSet<>();
        if (filesInDirs != null) {
            for (String raw : filesInDirs) {
                if (raw == null) { continue; }
                String low = baseName(raw).toLowerCase(Locale.ROOT);
                for (String d : PROXY_DLLS) {
                    if (low.equals(d)) { proxies.add(low); break; }
                }
            }
        }
        if (!proxies.isEmpty()) {
            hits.add(new Hit(Rules.DESK_PROXY_DLL, 40, "程序/游戏目录存在代理 DLL: " + String.join(", ", proxies)));
        }
        return hits;
    }

    /** 线上入口：把命中的桌面规则写进报告（权重走 config 的 deviceWeights，缺省用内置默认）。 */
    public static void into(Report r, AcConfig cfg, Map<String, String> env, List<String> processNames, Collection<Path> dirs) {
        if (r == null) { return; }
        List<String> files = new ArrayList<>();
        if (dirs != null) {
            for (Path d : dirs) {
                if (d == null) { continue; }
                try (var st = java.nio.file.Files.list(d)) {
                    st.forEach(p -> files.add(p.getFileName().toString()));
                } catch (Throwable ignored) { }
            }
        }
        List<String> procs = processNames == null ? new ArrayList<>() : processNames;
        for (Hit h : evaluate(env, procs, files)) {
            int w = cfg == null ? h.weight() : cfg.weight(h.rule(), h.weight());
            r.hit(h.rule(), w, h.detail());
        }
    }

    private static String baseName(String path) {
        int i = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
        return i >= 0 ? path.substring(i + 1) : path;
    }

    private static String crop(String s) {
        String t = s.trim();
        return t.length() > 96 ? t.substring(0, 96) + "…" : t;
    }
}
