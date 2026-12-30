package com.bedrock.ac;

/**
 * 客户端设备环境检测器：移植自 tom_jerry_ac/core/.../AcDetector.java
 * （网易《猫和老鼠》7.55.0 易盾 / UniSDK DRPF 口径的纯 JVM 重写，路线 B）。
 *
 * <p>只保留规则与权重骨架，不复用任何网易 .so / Java 桩；权重与阈值可由 AcConfig 覆盖，
 * 把某条规则权重设为 0 即等于关闭该规则。
 */
public final class AcDetector {

    public static final String[] SU_PATHS = {
        "/sbin/su", "/system/bin/su", "/system/xbin/su", "/data/local/xbin/su",
        "/data/local/bin/su", "/system/sd/xbin/su", "/system/bin/failsafe/su",
        "/data/local/su",
    };

    private static final String[] EMU_BUILD_KEYS = {
        "FINGERPRINT", "MODEL", "BRAND", "HARDWARE", "PRODUCT", "MANUFACTURER", "DEVICE",
    };

    private static final String[] EMU_TOKENS = {
        "generic", "goldfish", "vbox86", "genymotion", "emulator", "sdk_gphone",
        "andy", "ttvm_hdragon", "nox", "bluestacks", "mumu", "microvirt", "droid4x",
    };

    private static final String[] EMU_NODES = {
        "/dev/qemu_pipe", "/dev/socket/qemud", "/dev/socket/genyd",
        "/system/lib/libc_malloc_debug_qemu.so", "/sys/qemu_trace", "/system/bin/qemud",
    };

    private static final String[] HOOK_TOKENS = {
        "frida", "gum-js-loop", "gmain", "gadget", "xposed", "substrate",
        "libsandhook", "libepic", "libriru", "zygisk", "riru", "edxposed", "lsposed",
        "libwhale", "libpine", "libdobby",
    };

    private static final String[] HOOK_THREAD_TOKENS = {
        "gum-js-loop", "frida", "gmain", "gdbus", "pool-frida",
    };

    /** ACE apk_path 口径：临时目录 / 外置存储 / 双开 / 重打包的典型路径特征。 */
    private static final String[] BAD_PATH_TOKENS = {
        "/data/local/tmp", "/sdcard/", "/storage/emulated/", "/tmp/", "/temp/",
        "/parallel/", "parallel-space", "dual", "clone", "virtualapp", "magisk", "双开",
    };

    /** ACE inline_hook 的 JVM 等价物：运行时挂载的 instrumentation agent。 */
    private static final String[] AGENT_PREFIXES = {
        "-javaagent:", "-agentlib:", "-agentpath:",
    };

    /** 默认权重，与 tom_jerry_ac 保持同口径。 */
    public static final class Weights {
        public int rootPath = 30;
        public int rootExec = 40;
        public int rootProps = 25;
        public int emuBuild = 20;
        public int emuNode = 15;
        public int emuHoudini = 10;
        public int debugger = 35;
        public int hookMaps = 40;
        public int hookThread = 25;
        public int hookPort = 20;
        public int rwxSegments = 30;
        public int memfd = 25;
        public int sensorFlat = 10;
        public int cpuBound = 5;
        public int clockSkew = 10;
        public int signature = 40;
        public int aceCert = 40;
        public int acePath = 25;
        public int aceHook = 45;
        public int memElf = 60;
        public int memHook = 55;
        public int memHidden = 45;
        public int memExec = 50;
    }

    private final Probe probe;
    private final AcConfig cfg;
    private volatile boolean memoryScanEnabled = true;
    private final Weights def = new Weights();
    private int rwxThreshold = 8;
    private String expectedSignatureSha1;
    private String expectedCertMd5;

    public AcDetector(Probe probe) { this(probe, AcConfig.defaults()); }

    public AcDetector(Probe probe, AcConfig cfg) {
        if (probe == null || cfg == null) { throw new IllegalArgumentException("probe/cfg 不能为 null"); }
        this.probe = probe;
        this.cfg = cfg;
        this.rwxThreshold = (int) Math.max(1, cfg.threshold("rwxAnonExec", 8));
    }

    public AcDetector expectSignature(String sha1) {
        this.expectedSignatureSha1 = sha1 == null ? null : sha1.toLowerCase().replace(":", "");
        return this;
    }

    /** 期望的签名证书 MD5（ACE 的 CertMD5 口径）；设了才启用 ace.cert 校验。 */
    public AcDetector expectCertMd5(String md5) {
        this.expectedCertMd5 = md5 == null || md5.isBlank() ? null
                : md5.toLowerCase().replace(":", "").replace(" ", "").trim();
        return this;
    }

    /** 勿扰：鸿蒙/卓易通等环境客户端无法扫内存时关闭 checkMemory（其余规则照常）。 */
    public AcDetector memoryScan(boolean enabled) {
        this.memoryScanEnabled = enabled;
        return this;
    }

    public AcDetector rwxThreshold(int value) {
        this.rwxThreshold = Math.max(1, value);
        return this;
    }

    private int w(String rule, int fallback) { return cfg.weight(rule, fallback); }

    public Report scan() {
        Report r = new Report().side("client");
        r.device("model", probe.buildField("MODEL"));
        r.device("brand", probe.buildField("BRAND"));
        r.device("hardware", probe.buildField("HARDWARE"));
        r.device("fingerprint", probe.buildField("FINGERPRINT"));
        r.device("os_ver", String.valueOf(probe.sdkInt()));
        r.device("cert_md5", probe.selfCertMd5());
        r.device("path", probe.selfPath());

        checkRootPaths(r);
        checkRootExec(r);
        checkRootProps(r);
        checkEmulatorBuild(r);
        checkEmulatorNodes(r);
        checkHoudini(r);
        checkDebugger(r);
        checkHookMaps(r);
        checkHookThreads(r);
        checkHookPorts(r);
        checkExecSegments(r);
        checkMemfd(r);
        checkSensor(r);
        checkCpuBinding(r);
        checkClock(r);
        checkSignature(r);
        checkAceCert(r);
        checkAcePath(r);
        checkAceHook(r);
        checkMemory(r);
        return r.finish();
    }

    // ------------------------------------------------------------ ACE 检测能力移植

    private void checkAceCert(Report r) {
        if (expectedCertMd5 == null) { return; }
        String actual = probe.selfCertMd5();
        if (actual == null || actual.isBlank()) {
            r.hit(Rules.ACE_CERT, w(Rules.ACE_CERT, def.aceCert), "读不到证书 MD5（CertMD5 无法校验）");
            return;
        }
        String norm = actual.toLowerCase().replace(":", "").replace(" ", "").trim();
        if (!norm.equals(expectedCertMd5)) {
            r.hit(Rules.ACE_CERT, w(Rules.ACE_CERT, def.aceCert),
                    "CertMD5 不符: " + norm + " != " + expectedCertMd5);
        }
    }

    private void checkAcePath(Report r) {
        String path = probe.selfPath();
        if (path == null || path.isBlank()) { return; }
        String low = path.toLowerCase().replace('\\', '/');
        for (String token : BAD_PATH_TOKENS) {
            if (low.contains(token)) {
                r.hit(Rules.ACE_PATH, w(Rules.ACE_PATH, def.acePath),
                        "安装路径命中 '" + token + "': " + path);
                return;
            }
        }
    }

    private void checkAceHook(Report r) {
        String[] args = probe.runtimeArgs();
        if (args == null || args.length == 0) { return; }
        StringBuilder hits = new StringBuilder();
        for (String a : args) {
            if (a == null) { continue; }
            String low = a.toLowerCase();
            for (String prefix : AGENT_PREFIXES) {
                if (low.startsWith(prefix)) {
                    if (hits.length() > 0) { hits.append(", "); }
                    hits.append(a);
                    break;
                }
            }
        }
        if (hits.length() > 0) {
            r.hit(Rules.ACE_HOOK, w(Rules.ACE_HOOK, def.aceHook), "运行时挂载 agent: " + hits);
        }
    }

    private void checkRootPaths(Report r) {
        StringBuilder hit = new StringBuilder();
        for (String path : SU_PATHS) {
            if (probe.exists(path)) {
                if (hit.length() > 0) { hit.append(','); }
                hit.append(path);
            }
        }
        if (hit.length() > 0) {
            r.flagRoot(true).hit(Rules.ROOT_PATH, w(Rules.ROOT_PATH, def.rootPath), "存在 su 文件: " + hit);
        }
    }

    private void checkRootExec(Report r) {
        String out = probe.exec("which", "su");
        if (out != null && !out.isBlank()) {
            r.flagRoot(true).hit(Rules.ROOT_EXEC, w(Rules.ROOT_EXEC, def.rootExec), "which su -> " + out.trim());
            return;
        }
        out = probe.exec("su", "-c", "id");
        if (out != null && out.contains("uid=0")) {
            r.flagRoot(true).hit(Rules.ROOT_EXEC, w(Rules.ROOT_EXEC, def.rootExec), "su -c id -> " + out.trim());
        }
    }

    private void checkRootProps(Report r) {
        String tags = probe.buildField("TAGS");
        if (tags != null && tags.contains("test-keys")) {
            r.flagRoot(true).hit(Rules.ROOT_PROPS, w(Rules.ROOT_PROPS, def.rootProps), "Build.TAGS 含 test-keys: " + tags);
        }
        if ("1".equals(probe.prop("ro.debuggable"))) {
            r.flagRoot(true).hit(Rules.ROOT_PROPS, w(Rules.ROOT_PROPS, def.rootProps), "ro.debuggable=1");
        }
        String ctx = probe.readText("/proc/self/attr/current", 256);
        if (ctx != null) {
            String low = ctx.toLowerCase();
            if (low.contains("ksu") || low.contains("magisk") || low.contains("su:")) {
                r.flagRoot(true).hit(Rules.ROOT_PROPS, w(Rules.ROOT_PROPS, def.rootProps), "SELinux 上下文 " + ctx.trim());
            }
        }
    }

    private void checkEmulatorBuild(Report r) {
        StringBuilder hits = new StringBuilder();
        for (String key : EMU_BUILD_KEYS) {
            String value = probe.buildField(key);
            if (value == null) { continue; }
            String low = value.toLowerCase();
            for (String token : EMU_TOKENS) {
                if (low.contains(token)) {
                    if (hits.length() > 0) { hits.append("; "); }
                    hits.append(key).append('=').append(value);
                    break;
                }
            }
        }
        if (hits.length() > 0) {
            r.flagEmulator(true).hit(Rules.EMU_BUILD, w(Rules.EMU_BUILD, def.emuBuild), hits.toString());
        }
    }

    private void checkEmulatorNodes(Report r) {
        StringBuilder hits = new StringBuilder();
        for (String node : EMU_NODES) {
            if (probe.exists(node)) {
                if (hits.length() > 0) { hits.append(','); }
                hits.append(node);
            }
        }
        if (hits.length() > 0) {
            r.flagEmulator(true).hit(Rules.EMU_NODE, w(Rules.EMU_NODE, def.emuNode), "模拟器节点: " + hits);
        }
    }

    private void checkHoudini(Report r) {
        String bridge = probe.prop("ro.dalvik.vm.native.bridge");
        boolean lib = probe.exists("/system/lib64/libhoudini.so") || probe.exists("/system/lib/libhoudini.so");
        if ((bridge != null && bridge.toLowerCase().contains("houdini")) || lib) {
            r.flagEmulator(true).hit(Rules.EMU_HOUDINI, w(Rules.EMU_HOUDINI, def.emuHoudini),
                    "ARM 翻译层: bridge=" + bridge + " libhoudini=" + lib);
        }
    }

    private void checkDebugger(Report r) {
        if (probe.debuggerConnected()) {
            r.flagDebugger(true).hit(Rules.DBG_API, w(Rules.DBG_API, def.debugger), "Debug.isDebuggerConnected()=true");
        }
        String status = probe.readText("/proc/self/status", 4096);
        if (status != null) {
            for (String line : status.split("\n")) {
                if (line.startsWith("TracerPid:")) {
                    String value = line.substring("TracerPid:".length()).trim();
                    if (!"0".equals(value)) {
                        r.flagDebugger(true).hit(Rules.DBG_TRACER, w(Rules.DBG_TRACER, def.debugger), "TracerPid=" + value);
                    }
                    break;
                }
            }
        }
    }

    private void checkHookMaps(Report r) {
        String maps = probe.readText("/proc/self/maps", 1 << 20);
        if (maps == null) { return; }
        String low = maps.toLowerCase();
        StringBuilder hits = new StringBuilder();
        for (String token : HOOK_TOKENS) {
            if (low.contains(token)) {
                if (hits.length() > 0) { hits.append(','); }
                hits.append(token);
            }
        }
        if (hits.length() > 0) {
            r.hit(Rules.HOOK_MAPS, w(Rules.HOOK_MAPS, def.hookMaps), "maps 命中: " + hits);
        }
    }

    private void checkHookThreads(Report r) {
        int[] tids = probe.tids();
        if (tids == null || tids.length == 0) { return; }
        StringBuilder hits = new StringBuilder();
        for (int tid : tids) {
            String name = probe.threadName(tid);
            if (name == null) { continue; }
            String low = name.toLowerCase();
            for (String token : HOOK_THREAD_TOKENS) {
                if (low.contains(token)) {
                    if (hits.length() > 0) { hits.append(','); }
                    hits.append(tid).append(':').append(name.trim());
                    break;
                }
            }
        }
        if (hits.length() > 0) {
            r.hit(Rules.HOOK_THREAD, w(Rules.HOOK_THREAD, def.hookThread), "可疑线程: " + hits);
        }
    }

    private void checkHookPorts(Report r) {
        // /proc/net/tcp 本地端口为 16 进制小端：27042=0x69A2->"A269"，27043=0x69A3->"A369"
        for (String file : new String[] {"/proc/net/tcp", "/proc/net/tcp6"}) {
            String tcp = probe.readText(file, 1 << 16);
            if (tcp == null) { continue; }
            String upper = tcp.toUpperCase();
            if (upper.contains("A269") || upper.contains("A369")) {
                r.hit(Rules.HOOK_PORT, w(Rules.HOOK_PORT, def.hookPort), file + " 有 27042/27043 监听");
                return;
            }
        }
    }

    private void checkExecSegments(Report r) {
        String maps = probe.readText("/proc/self/maps", 1 << 20);
        if (maps == null) { return; }
        int anonExec = 0;
        int rwx = 0;
        for (String line : maps.split("\n")) {
            String[] f = line.trim().split("\\s+");
            if (f.length < 5) { continue; }
            String perms = f[1];
            if (perms.length() < 3 || perms.charAt(2) != 'x') { continue; }
            if (perms.charAt(1) == 'w') { rwx++; }
            String path = f.length >= 6 ? f[5] : "";
            if (path.isEmpty() || path.startsWith("[")) { anonExec++; }
        }
        if (anonExec > rwxThreshold) {
            r.hit(Rules.HOOK_RWX, w(Rules.HOOK_RWX, def.rwxSegments),
                    "匿名可执行段 " + anonExec + " 个（阈值 " + rwxThreshold + "）");
        }
        if (rwx > 0) {
            r.hit(Rules.HOOK_RWX, w(Rules.HOOK_RWX, def.rwxSegments), "rwx 段 " + rwx + " 个（JIT/注入）");
        }
    }

    private void checkMemfd(Report r) {
        String maps = probe.readText("/proc/self/maps", 1 << 20);
        if (maps == null) { return; }
        String low = maps.toLowerCase();
        if (low.contains("memfd:") || low.contains("/dev/ashmem/") && low.contains("(deleted)")) {
            r.hit(Rules.PROC_MEMFD, w(Rules.PROC_MEMFD, def.memfd), "存在内存加载的映射（memfd 或 deleted so）");
        }
    }

    private void checkSensor(Report r) {
        float variance = probe.accelVariance();
        if (Float.isNaN(variance)) { return; }
        if (variance == 0f) {
            r.flagEmulator(true).hit(Rules.SENSOR_FLAT, w(Rules.SENSOR_FLAT, def.sensorFlat),
                    "加速度计方差为 0（模拟器典型）");
        }
    }

    private void checkCpuBinding(Report r) {
        String status = probe.readText("/proc/" + probe.pid() + "/status", 8192);
        if (status == null) { status = probe.readText("/proc/self/status", 8192); }
        if (status == null) { return; }
        for (String line : status.split("\n")) {
            if (line.startsWith("Cpus_allowed_list:")) {
                String value = line.substring("Cpus_allowed_list:".length()).trim();
                if (!value.isEmpty() && !value.contains(",") && !value.contains("-")) {
                    r.hit(Rules.CPU_BOUND, w(Rules.CPU_BOUND, def.cpuBound), "进程被绑到单核 CPU" + value);
                }
                return;
            }
        }
    }

    private void checkClock(Report r) {
        long mono = probe.elapsedRealtimeMs();
        long uptime = probe.procUptimeMs();
        if (mono <= 0 || uptime <= 0) { return; }
        long skew = Math.abs(mono - uptime);
        if (skew > 2000) {
            r.hit(Rules.CLOCK_SKEW, w(Rules.CLOCK_SKEW, def.clockSkew),
                    "单调时钟与 /proc/uptime 相差 " + skew + "ms");
        }
    }

    /** 内存扫描（ACE ms_scan_* 口径）：ELF/注入器、hook 特征、内存/临时路径可执行段；只读自身进程，读不到就跳过。 */
    private void checkMemory(Report r) {
        if (!memoryScanEnabled) { return; }
        try {
            for (MemoryScanner.Hit h : MemoryScanner.scan(probe)) {
                String rule = h.rule();
                int defW = Rules.MEM_ELF.equals(rule) ? def.memElf
                        : Rules.MEM_HOOK.equals(rule) ? def.memHook
                        : Rules.MEM_HIDDEN.equals(rule) ? def.memHidden : def.memExec;
                r.hit(rule, w(rule, defW), h.detail());
            }
        } catch (Throwable ignored) { }
    }

    private void checkSignature(Report r) {
        if (expectedSignatureSha1 == null) { return; }
        String actual = probe.selfSignatureSha1();
        if (actual == null) {
            r.hit(Rules.SIG_KERNEL, w(Rules.SIG_KERNEL, def.signature), "读不到自身签名（无法校验）");
            return;
        }
        String norm = actual.toLowerCase().replace(":", "");
        if (!norm.equals(expectedSignatureSha1)) {
            r.hit(Rules.SIG_KERNEL, w(Rules.SIG_KERNEL, def.signature),
                    "签名不符: " + norm + " != " + expectedSignatureSha1);
        }
    }
}
