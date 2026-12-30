package com.bedrock.ac.client;

import com.bedrock.ac.AcConfig;
import com.bedrock.ac.AcDetector;
import com.bedrock.ac.AcPlugin;
import com.bedrock.ac.Attestation;
import com.bedrock.ac.Probe;
import com.bedrock.ac.Report;
import com.bedrock.ac.Rules;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.RandomAccessFile;
import java.lang.management.ManagementFactory;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Windows / PC 基岩版客户端的 Java 伴生插件（独立进程，无第三方依赖）。
 *
 * <pre>
 *   java -cp ... com.bedrock.ac.client.DesktopClientPlugin &lt;游戏日志路径&gt; &lt;共享密钥&gt; [完整性清单路径]
 * </pre>
 *
 * <p>它 tail 游戏日志里的 "[BedrockAC] 挑战码 nonce|expire"，本地跑完 16 条环境规则后
 * 输出 "/ac verify &lt;响应串&gt;"，由启动器 / 剪贴板自动发进游戏。
 * 这层存在的理由：基岩客户端本体是 C++，不提供 Java 插件 API，
 * 所以 PC 端可装载的 Java 插件形态是「伴生进程 + 命令通道」。
 */
public final class DesktopClientPlugin implements AcPlugin {

    private static final Pattern CHALLENGE = Pattern.compile("\\[BedrockAC\\]\\s*挑战码\\s*(\\S+\\|\\d+)");
    private final AcConfig cfg;
    private final FileProbe probe;
    private final Path manifest;
    private final Path aceManifestDir;
    private final Path acePublicKey;

    public DesktopClientPlugin(AcConfig cfg, Path manifest) {
        this(cfg, manifest, null, null);
    }

    public DesktopClientPlugin(AcConfig cfg, Path manifest, Path aceManifestDir, Path acePublicKey) {
        this.cfg = cfg == null ? AcConfig.defaults() : cfg;
        this.probe = new FileProbe();
        this.manifest = manifest;
        this.aceManifestDir = aceManifestDir;
        this.acePublicKey = acePublicKey;
    }

    @Override public String name() { return "bedrock-ac-desktop-client"; }
    @Override public void onEnable() { }
    @Override public void onDisable() { }
    @Override public void onReport(Report report) { System.out.println(report.summary()); }

    public Report scan() {
        AcDetector detector = new AcDetector(probe, cfg);
        String certMd5 = cfg.text("ace.certMd5", null);
        if (certMd5 != null) { detector.expectCertMd5(certMd5); }
        Report r = detector.scan();
        if (manifest != null) {
            List<String> bad = ClientTamperCheck.verify(manifest, manifest.getParent());
            if (!bad.isEmpty()) {
                r.hit(Rules.SIG_KERNEL, cfg.weight(Rules.SIG_KERNEL, 40),
                        "客户端文件完整性异常: " + bad);
            }
        }
        if (aceManifestDir != null && acePublicKey != null) {
            try {
                java.security.PublicKey pk = com.bedrock.ac.AceIntegrity.loadPublicKey(acePublicKey);
                List<String> bad = ClientTamperCheck.verifyAce(aceManifestDir, aceManifestDir.getParent(), pk);
                if (!bad.isEmpty()) {
                    r.hit(Rules.ACE_INTEGRITY, cfg.weight(Rules.ACE_INTEGRITY, 80),
                            "ACE 清单校验失败: " + bad);
                }
            } catch (Exception e) {
                r.hit(Rules.ACE_INTEGRITY, cfg.weight(Rules.ACE_INTEGRITY, 80),
                        "ACE 清单校验异常: " + e.getMessage());
            }
        }
        // 桌面端检测（Windows / Linux / macOS，基岩版在这些设备上同样能跑）：
        // 注入环境变量 / 调试修改工具进程 / 程序目录代理 DLL / 模拟器
        try {
            Map<String, String> env = System.getenv();
            List<String> procs = new ArrayList<>();
            try {
                ProcessHandle.allProcesses().forEach(ph -> {
                    try {
                        ph.info().command().ifPresent(c -> {
                            int i = Math.max(c.lastIndexOf('/'), c.lastIndexOf('\\'));
                            procs.add(i >= 0 ? c.substring(i + 1) : c);
                        });
                    } catch (Throwable ignored) { }
                });
            } catch (Throwable ignored) { }
            List<Path> dirs = new ArrayList<>();
            try {
                String sp = probe.selfPath();
                if (sp != null && !sp.isBlank()) {
                    Path sp2 = Path.of(sp);
                    Path d = sp2.toFile().isDirectory() ? sp2 : sp2.getParent();
                    if (d != null) { dirs.add(d); }
                }
            } catch (Throwable ignored) { }
            try {
                String gameDir = System.getProperty("bedrockac.gameDir");
                if (gameDir != null && !gameDir.isBlank()) { dirs.add(Path.of(gameDir)); }
            } catch (Throwable ignored) { }
            com.bedrock.ac.DesktopChecks.into(r, cfg, env, procs, dirs);
        } catch (Throwable ignored) { }
        return r.finish();
    }

    public String respond(String challenge) {
        return Attestation.respond(challenge, scan().toJson(), cfg.secret());
    }

    public static void main(String[] args) throws Exception {
        if (args.length < 2) {
            System.out.println("用法: DesktopClientPlugin <游戏日志路径> <共享密钥> [完整性清单路径]"
                    + " [ACE清单目录] [ACE公钥.der]");
            return;
        }
        Path logPath = Path.of(args[0]);
        Path manifest = args.length > 2 && !args[2].isBlank() ? Path.of(args[2]) : null;
        Path aceManifestDir = args.length > 3 && !args[3].isBlank() ? Path.of(args[3]) : null;
        Path acePubKey = args.length > 4 && !args[4].isBlank() ? Path.of(args[4]) : null;
        AcConfig cfg = AcConfig.defaults();
        cfg.parse("{\"secret\":\"" + args[1].replace("\\", "\\\\").replace("\"", "\\\"") + "\"}");
        DesktopClientPlugin client = new DesktopClientPlugin(cfg, manifest, aceManifestDir, acePubKey);

        long pos = logPath.toFile().length();
        System.out.println("[bedrock-ac] 伴生插件已启动，监听 " + logPath);
        while (true) {
            Thread.sleep(400);
            File f = logPath.toFile();
            long len = f.length();
            if (len < pos) { pos = 0; }
            if (len == pos) { continue; }
            try (RandomAccessFile raf = new RandomAccessFile(f, "r")) {
                raf.seek(pos);
                byte[] buf = new byte[(int) Math.min(1 << 16, len - pos)];
                int n = raf.read(buf);
                if (n > 0) {
                    pos += n;
                    Matcher m = CHALLENGE.matcher(new String(buf, 0, n, StandardCharsets.UTF_8));
                    while (m.find()) {
                        String resp = client.respond(m.group(1));
                        if (resp != null) {
                            System.out.println("/ac verify " + resp);
                        }
                    }
                }
            } catch (IOException ignored) { }
        }
    }

    /** 纯 JVM 的桌面 Probe：不依赖 Android SDK，可在 Windows/Linux/macOS 上跑。 */
    public static final class FileProbe implements Probe {
        @Override public boolean exists(String path) {
            try { return new File(path).exists(); } catch (Throwable t) { return false; }
        }

        @Override public String readText(String path, int maxBytes) {
            try (InputStream in = new FileInputStream(new File(path))) {
                ByteArrayOutputStream out = new ByteArrayOutputStream(Math.min(maxBytes, 8192));
                byte[] buf = new byte[8192];
                int total = 0, n;
                while (total < maxBytes && (n = in.read(buf)) > 0) {
                    int keep = Math.min(n, maxBytes - total);
                    out.write(buf, 0, keep);
                    total += keep;
                }
                return out.toString("UTF-8");
            } catch (Throwable t) { return null; }
        }

        @Override public String[] list(String path) {
            try {
                String[] names = new File(path).list();
                return names == null ? new String[0] : names;
            } catch (Throwable t) { return new String[0]; }
        }

        @Override public String prop(String name) { return null; }
        @Override public String exec(String... argv) { return ""; }

        /** Linux/Android 桌面：/proc/self/mem 可读自身内存（Windows 没有 /proc → 返回 null，由 C# 客户端扫进程内存）。 */
        @Override public byte[] readMemory(long address, int maxBytes) {
            String os = System.getProperty("os.name", "").toLowerCase(Locale.ROOT);
            if (!os.contains("linux") && !os.contains("android")) { return null; }
            if (address <= 0 || maxBytes <= 0) { return null; }
            try (RandomAccessFile raf = new RandomAccessFile("/proc/self/mem", "r")) {
                raf.seek(address);
                byte[] buf = new byte[Math.min(maxBytes, 1 << 20)];
                int n = raf.read(buf);
                if (n <= 0) { return null; }
                if (n == buf.length) { return buf; }
                byte[] out = new byte[n];
                System.arraycopy(buf, 0, out, 0, n);
                return out;
            } catch (Throwable t) { return null; }
        }

        // ── Linux 桌面：/proc 真实存在，现有 Android 的 /proc 规则（maps/thread/port/rwx/memfd/tracer/cpu/clock）直接生效 ──
        private static final boolean LINUX = System.getProperty("os.name", "").toLowerCase(Locale.ROOT).contains("linux");

        @Override public int[] tids() {
            if (!LINUX) { return new int[0]; }
            String[] names = list("/proc/self/task");
            int[] out = new int[names.length];
            int n = 0;
            for (String name : names) {
                try { out[n++] = Integer.parseInt(name); } catch (NumberFormatException ignored) { }
            }
            int[] trimmed = new int[n];
            System.arraycopy(out, 0, trimmed, 0, n);
            return trimmed;
        }

        @Override public String threadName(int tid) {
            if (!LINUX) { return null; }
            String s = readText("/proc/self/task/" + tid + "/comm", 128);
            return s == null ? null : s.trim();
        }

        private static long linuxUptimeMs() {
            if (!LINUX) { return -1; }
            try {
                String t = java.nio.file.Files.readString(Path.of("/proc/uptime"), StandardCharsets.US_ASCII).trim();
                int sp = t.indexOf(' ');
                return (long) (Double.parseDouble(sp > 0 ? t.substring(0, sp) : t) * 1000.0);
            } catch (Throwable e) { return -1; }
        }

        @Override public long elapsedRealtimeMs() {
            long up = linuxUptimeMs();
            return up > 0 ? up : ManagementFactory.getRuntimeMXBean().getUptime();
        }

        @Override public long procUptimeMs() { return linuxUptimeMs(); }

        @Override public String buildField(String name) {
            return switch (name) {
                case "MODEL", "DEVICE", "PRODUCT" -> System.getProperty("os.name", "unknown");
                case "BRAND", "MANUFACTURER" -> System.getProperty("os.arch", "unknown");
                case "FINGERPRINT" -> System.getProperty("os.version", "unknown");
                case "TAGS" -> "release-keys";
                default -> null;
            };
        }

        @Override public int sdkInt() { return 0; }

        @Override public boolean debuggerConnected() {
            for (String arg : ManagementFactory.getRuntimeMXBean().getInputArguments()) {
                if (arg.contains("jdwp")) { return true; }
            }
            return false;
        }

        @Override public String selfSignatureSha1() { return null; }
        @Override public float accelVariance() { return Float.NaN; }

        @Override public String selfPath() {
            try {
                var src = DesktopClientPlugin.class.getProtectionDomain().getCodeSource();
                return src == null || src.getLocation() == null ? null : Path.of(src.getLocation().toURI()).toString();
            } catch (Throwable t) { return null; }
        }

        @Override public String[] runtimeArgs() {
            List<String> args = ManagementFactory.getRuntimeMXBean().getInputArguments();
            return args.toArray(new String[0]);
        }
        @Override public int pid() {
            String name = ManagementFactory.getRuntimeMXBean().getName();
            int at = name.indexOf('@');
            try { return at > 0 ? Integer.parseInt(name.substring(0, at)) : -1; }
            catch (NumberFormatException e) { return -1; }
        }
    }
}
