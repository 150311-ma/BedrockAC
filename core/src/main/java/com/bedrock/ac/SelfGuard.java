package com.bedrock.ac;

import java.io.InputStream;
import java.lang.management.ManagementFactory;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * 客户端自保护（加固）：检测客户端自身被调试 / 被挂 Java 代理 / 被 ptrace / 被注入框架。
 * 复用现有规则目录（dbg.api / dbg.tracer / ace.hook / hook.maps），不新增规则 ID；
 * 已命中同一规则时不重复计分（避免与 AcDetector 的环境扫描叠加）。
 */
public final class SelfGuard {

    public static final class Finding {
        public final String rule;
        public final int weight;
        public final String detail;

        Finding(String rule, int weight, String detail) {
            this.rule = rule;
            this.weight = weight;
            this.detail = detail;
        }
    }

    private static final String[] DEBUG_TOKENS = {"jdwp", "-xdebug", "-xrunjdwp"};
    private static final String[] AGENT_TOKENS = {"-javaagent", "-agentpath", "-agentlib:"};
    private static final String[] HOOK_MAP_TOKENS = {
            "frida", "gadget.so", "gadget.dll", "xposed", "liblspd", "lsposed", "riru", "substrate", "cycript"
    };
    private static final int PROC_MAX_BYTES = 262144;

    private SelfGuard() { }

    /** 纯函数：由 JVM 参数 / 环境变量 / /proc 文本判定可疑项（便于测试与跨平台复用）。 */
    public static List<Finding> inspect(List<String> jvmArgs, Map<String, String> env, String procStatus, String procMaps) {
        List<Finding> out = new ArrayList<>();
        StringBuilder argBuf = new StringBuilder();
        if (jvmArgs != null) {
            for (String a : jvmArgs) {
                if (a != null && !a.isBlank()) {
                    argBuf.append(a.toLowerCase(Locale.ROOT)).append(' ');
                }
            }
        }
        if (env != null) {
            String jdkOpts = env.get("JDK_JAVA_OPTIONS");
            if (jdkOpts != null && !jdkOpts.isBlank()) {
                argBuf.append(jdkOpts.toLowerCase(Locale.ROOT)).append(' ');
            }
        }
        String args = argBuf.toString().trim();
        if (!args.isEmpty()) {
            if (containsAny(args, DEBUG_TOKENS)) {
                out.add(new Finding(Rules.DBG_API, 35, "JVM 调试参数: " + crop(args)));
            }
            if (containsAny(args, AGENT_TOKENS) && !args.contains("-agentlib:jdwp")) {
                out.add(new Finding(Rules.ACE_HOOK, 45, "JVM 代理注入参数: " + crop(args)));
            }
        }
        if (procStatus != null && !procStatus.isEmpty()) {
            int tracer = tracerPid(procStatus);
            if (tracer > 0) {
                out.add(new Finding(Rules.DBG_TRACER, 35, "进程被 ptrace 调试跟踪（TracerPid=" + tracer + "）"));
            }
        }
        if (procMaps != null && !procMaps.isEmpty()) {
            List<String> hits = new ArrayList<>();
            for (String line : procMaps.split("\n")) {
                parseMapsLine(line.toLowerCase(Locale.ROOT), hits);
            }
            if (!hits.isEmpty()) {
                out.add(new Finding(Rules.HOOK_MAPS, 40, "进程内存映射命中注入框架: " + String.join(", ", hits)));
            }
        }
        return out;
    }

    private static void parseMapsLine(String low, List<String> hits) {
        if (low.isEmpty() || hits.size() >= 4) {
            return;
        }
        for (String tok : HOOK_MAP_TOKENS) {
            if (low.contains(tok) && !hits.contains(tok)) {
                hits.add(tok);
            }
        }
    }

    /** 扫描当前进程并把发现写入报告（不重复计已命中的规则）。 */
    public static Report apply(Report r, AcConfig cfg) {
        if (r == null) {
            return null;
        }
        AcConfig c = cfg == null ? AcConfig.defaults() : cfg;
        try {
            List<String> args = ManagementFactory.getRuntimeMXBean().getInputArguments();
            Map<String, String> env = System.getenv();
            String status = readProc("/proc/self/status");
            String maps = readProc("/proc/self/maps");
            for (Finding f : inspect(args, env, status, maps)) {
                if (!r.hasRule(f.rule)) {
                    r.hit(f.rule, c.weight(f.rule, f.weight), f.detail);
                    if (Rules.DBG_API.equals(f.rule) || Rules.DBG_TRACER.equals(f.rule)) {
                        r.flagDebugger(true);
                    }
                }
            }
        } catch (Throwable ignored) {
            // 自保护绝不抛到宿主线程
        }
        return r.finish();
    }

    private static String readProc(String path) {
        try {
            Path p = Path.of(path);
            if (!Files.isRegularFile(p)) {
                return null;
            }
            try (InputStream in = Files.newInputStream(p)) {
                byte[] buf = in.readNBytes(PROC_MAX_BYTES);
                return new String(buf, StandardCharsets.UTF_8);
            }
        } catch (Throwable e) {
            return null;
        }
    }

    private static int tracerPid(String status) {
        for (String line : status.split("\n")) {
            String s = line.trim();
            if (s.startsWith("TracerPid:")) {
                try {
                    return Integer.parseInt(s.substring("TracerPid:".length()).trim());
                } catch (NumberFormatException ignored) {
                    return 0;
                }
            }
        }
        return 0;
    }

    private static boolean containsAny(String text, String[] tokens) {
        for (String t : tokens) {
            if (text.contains(t)) {
                return true;
            }
        }
        return false;
    }

    private static String crop(String s) {
        return s.length() > 120 ? s.substring(0, 120) + "…" : s;
    }
}
