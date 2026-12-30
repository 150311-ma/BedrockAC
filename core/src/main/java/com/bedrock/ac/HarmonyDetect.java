package com.bedrock.ac;

import java.util.Locale;
import java.util.Map;

/**
 * 华为/鸿蒙设备档案判定（客户端用华为字段判断：纯血鸿蒙 vs AOSP 兼容版/卓易通 vs 普通 Android）。
 *
 * <p>判定规则（只看系统字段，不扫内存、不依赖 /proc）：
 * <ul>
 *   <li>没有任何华为/鸿蒙字段 → ANDROID；</li>
 *   <li>命中鸿蒙原生字段（harmony/hongmeng/hmos/openharmony/arkui/hw_sc/ro.build.version.harmony 等）
 *       且没有 AOSP 兼容标记 → PURE_HARMONYOS（客户端跳过扫描，服务端按服务端检测档，不开设备规则）；</li>
 *   <li>华为设备且出现 AOSP 兼容标记（aosp/generic/gsi/treble/aosp_arm64/ro.build.flavor=aosp 等）→ AOSP_COMPAT
 *       （卓易通/兼容容器：允许扫描，但客户端不做内存扫描，只扫 API/字段/包/端口等能力）；</li>
 *   <li>华为设备只有 Android/EMUI 字段、没有鸿蒙原生字段 → AOSP_COMPAT（按兼容 Android 处理）。</li>
 * </ul>
 * 结果同时给出扫描策略：full（普通 Android）/ no_memory（AOSP 兼容）/ skip（纯血鸿蒙）。
 */
public final class HarmonyDetect {

    public enum DeviceClass { ANDROID, AOSP_COMPAT, PURE_HARMONYOS }

    private static final String[] HUAWEI_TOKENS = { "huawei", "honor", "harmony", "hongmeng", "hmos", "openharmony", "arkui", "kirin", "hisilicon", "hisi", "emui", "hw_sc" };
    private static final String[] HARMONY_TOKENS = { "harmony", "hongmeng", "hmos", "openharmony", "arkui", "ro.build.version.harmony", "hw_sc.build", "hw_sc.product", "hw_sc.system" };
    private static final String[] AOSP_TOKENS = { "aosp", "generic", "gsi", "treble", "aosp_arm64", "ro.build.flavor=aosp", "android-x86", "open source" };

    private HarmonyDetect() { }

    /** 字段表（key 随意，value 为 Build 字段或 getprop 值）；对 null/空安全。 */
    public static DeviceClass classify(Map<String, String> fields) {
        if (fields == null || fields.isEmpty()) { return DeviceClass.ANDROID; }
        StringBuilder all = new StringBuilder();
        boolean huawei = false, harmony = false, aosp = false;
        for (Map.Entry<String, String> e : fields.entrySet()) {
            String k = e.getKey() == null ? "" : e.getKey().toLowerCase(Locale.ROOT);
            String v = e.getValue() == null ? "" : e.getValue().toLowerCase(Locale.ROOT);
            if (v.isEmpty()) { continue; }
            all.append(k).append('=').append(v).append('\n');
            for (String t : HUAWEI_TOKENS) { if (k.contains(t) || v.contains(t)) { huawei = true; break; } }
            for (String t : HARMONY_TOKENS) { if (k.contains(t) || v.contains(t)) { harmony = true; break; } }
            for (String t : AOSP_TOKENS) { if (k.contains(t) || v.contains(t)) { aosp = true; break; } }
        }
        if (!huawei) { return DeviceClass.ANDROID; }
        if (harmony && !aosp) { return DeviceClass.PURE_HARMONYOS; }
        // 华为设备 + AOSP 标记（卓易通/GSI/AOSP 兼容），或只有 EMUI/Android 字段 → 兼容档
        return DeviceClass.AOSP_COMPAT;
    }

    public static String scanPolicyOf(DeviceClass cls) {
        if (cls == DeviceClass.PURE_HARMONYOS) { return "skip"; }
        if (cls == DeviceClass.AOSP_COMPAT) { return "no_memory"; }
        return "full";
    }

    public static String scanPolicyOf(String cls) {
        if (cls == null) { return "full"; }
        try { return scanPolicyOf(DeviceClass.valueOf(cls)); } catch (Exception e) { return "full"; }
    }

    /** 客户端上报用的平台名：纯血鸿蒙 HarmonyOS；AOSP 兼容 AndroidHarmonyOS；普通 Android。 */
    public static String platformOf(DeviceClass cls) {
        if (cls == DeviceClass.PURE_HARMONYOS) { return "HarmonyOS"; }
        if (cls == DeviceClass.AOSP_COMPAT) { return "AndroidHarmonyOS"; }
        return "Android";
    }
}
