package com.bedrock.ac;

/**
 * 设备读取接口 — 移植自 tom_jerry_ac/core/.../Probe.java（网易 DRPF 口径的纯 JVM 重写）。
 *
 * <p>核心检测逻辑与平台无关：Android 基岩客户端实现本接口做设备风控；
 * PC 伴生插件与服务端单元测试都可以用文件/内存数据源实现它。
 * 所有读取方法要求「失败返回 null / false / 空集合」，绝不把宿主搞崩。
 */
public interface Probe {

    boolean exists(String path);

    String readText(String path, int maxBytes);

    String[] list(String path);

    /** 等价于 getprop <name>；非 Android 返回 null。 */
    String prop(String name);

    /** 只读命令，参数来自常量表；执行不了返回空串。 */
    String exec(String... argv);

    int[] tids();

    String threadName(int tid);

    long elapsedRealtimeMs();

    long procUptimeMs();

    /** android.os.Build 字段：MODEL / BRAND / HARDWARE / FINGERPRINT / TAGS 等。 */
    String buildField(String name);

    int sdkInt();

    boolean debuggerConnected();

    /** 自身 APK/程序签名 SHA-1（小写无冒号）；拿不到返回 null。 */
    String selfSignatureSha1();

    /** 加速度计方差；无传感器返回 Float.NaN。 */
    float accelVariance();

    int pid();

    // ---- ACE 口径的可选项：非 Android / 拿不到时保持默认（null / 空数组），不强制实现方适配 ----

    /** 签名证书 MD5（小写无冒号，ACE 上报字段 CertMD5）；拿不到返回 null。 */
    default String selfCertMd5() { return null; }

    /** 自身包体 / 程序路径（ACE 上报字段 apk_path）；拿不到返回 null。 */
    default String selfPath() { return null; }

    /** 进程启动参数（JVM 下用来发现 -javaagent / -agentlib 这类外挂注入）。 */
    default String[] runtimeArgs() { return new String[0]; }

    /**
     * 读取自身进程虚拟内存（ACE 内存扫描口径）：从 address 起最多 maxBytes 字节；读不到返回 null。
     * 默认返回 null（例如 Windows 无 /proc/self/mem）；Android / Linux 实现走 /proc/self/mem。
     * 只读自身进程，不碰其它进程内存；失败绝不抛异常。
     */
    default byte[] readMemory(long address, int maxBytes) { return null; }

    /**
     * 华为字段判定结果（不扫内存）：ANDROID / AOSP_COMPAT / PURE_HARMONYOS。
     * Android 实现读 Build + getprop 的华为/鸿蒙字段；其它平台默认 ANDROID。
     */
    default String harmonyClass() { return "ANDROID"; }
}
