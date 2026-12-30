package com.bedrock.ac;

/** 规则名常量，避免两处硬编码字符串导致名单腐烂。 */
public final class Rules {

    private Rules() { }

    // ---- 设备 / 客户端环境规则（移植自 tom_jerry_ac 的 16 条） ----
    public static final String ROOT_PATH = "root.path";
    public static final String ROOT_EXEC = "root.exec";
    public static final String ROOT_PROPS = "root.props";
    public static final String EMU_BUILD = "emu.build";
    public static final String EMU_NODE = "emu.node";
    public static final String EMU_HOUDINI = "emu.houdini";
    public static final String DBG_API = "dbg.api";
    public static final String DBG_TRACER = "dbg.tracer";
    public static final String HOOK_MAPS = "hook.maps";
    public static final String HOOK_THREAD = "hook.thread";
    public static final String HOOK_PORT = "hook.port";
    public static final String HOOK_RWX = "hook.rwx";
    public static final String PROC_MEMFD = "proc.memfd";
    public static final String SENSOR_FLAT = "sensor.flat";
    public static final String CPU_BOUND = "cpu.bound";
    public static final String CLOCK_SKEW = "clock.skew";
    public static final String SIG_KERNEL = "sig.kernel";

    // ---- ACE 检测能力移植（腾讯 ACE 模块实测：__acinfo 清单 + CertMD5 / apk_path / inline hook） ----
    /** ACE 格式完整性清单（__acinfo.tsc/tsd + RSA-2048 签名）不符。 */
    public static final String ACE_INTEGRITY = "ace.integrity";
    /** 签名证书指纹（ACE CertMD5）不符或读不到。 */
    public static final String ACE_CERT = "ace.cert";
    /** 安装路径可疑（ACE apk_path：临时目录 / 双开 / 重打包）。 */
    public static final String ACE_PATH = "ace.path";
    /** 运行时挂了注入 agent（ACE inline hook 的 JVM 等价检测点）。 */
    public static final String ACE_HOOK = "ace.hook";
    // ---- 内存扫描（ACE ms_scan_* 口径移植：扫 /proc/self/maps + 自身可执行内存内容/特征）----
    /** 私有/匿名可执行内存中发现 ELF 头（内存加载的 .so / 注入器）。 */
    public static final String MEM_ELF = "mem.elf";
    /** 可执行内存中发现 hook / 外挂框架特征字符串（frida/xposed/zygisk/riru/magisk/sandhook…）。 */
    public static final String MEM_HOOK = "mem.hook";
    /** 可执行段来自 memfd / ashmem / (deleted) / 临时目录 / 双开路径（内存加载、不落盘模块）。 */
    public static final String MEM_HIDDEN = "mem.hidden";
    /** 私有 RWX（可写+可执行）内存段（桌面进程注入/壳常用）。 */
    public static final String MEM_EXEC = "mem.exec";
    // ---- 桌面端（Windows / Linux / macOS）检测 ----
    public static final String DESK_PRELOAD = "desk.preload";
    public static final String DESK_TOOL = "desk.tool";
    public static final String DESK_PROXY_DLL = "desk.proxy_dll";
    public static final String DESK_EMULATOR = "desk.emulator";

}
