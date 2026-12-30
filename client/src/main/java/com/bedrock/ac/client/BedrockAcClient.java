package com.bedrock.ac.client;

import android.content.Context;
import android.util.Log;

import com.bedrock.ac.AcConfig;
import com.bedrock.ac.AcDetector;
import com.bedrock.ac.HarmonyDetect;
import com.bedrock.ac.AcPlugin;
import com.bedrock.ac.Attestation;
import com.bedrock.ac.Report;
import com.bedrock.ac.Rules;
import com.bedrock.ac.SelfGuard;

import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Android 基岩版客户端插件 — 移植自 tom_jerry_ac/android/.../AcModule.java。
 *
 * <pre>
 *   BedrockAcClient.install(context);          // Application.onCreate
 *   String resp = BedrockAcClient.respond(challenge); // 收到服务端 /ac challenge 后
 *   // 游戏内发送 /ac verify &lt;resp&gt;
 * </pre>
 *
 * <p>基岩客户端官方不开放 Java 插件 API；Android 版客户端走 APK 集成 / 启动器注入这一层，
 * Windows 版走 DesktopClientPlugin 伴生进程（见 docs/架构与装载.md）。
 */
public final class BedrockAcClient implements AcPlugin {

    private static final String TAG = "bedrock-ac";
    private static volatile AndroidProbe probe;
    private static volatile AcDetector detector;
    private static volatile AcConfig cfg;
    private static volatile Context appCtx;
    private static ScheduledExecutorService watchdog;
    private static final AtomicBoolean scanning = new AtomicBoolean(false);

    private BedrockAcClient() { }

    @Override public String name() { return "bedrock-ac-client"; }

    public static synchronized void install(Context context) {
        install(context, AcConfig.defaults());
    }

    public static synchronized void install(Context context, AcConfig config) {
        if (probe != null) { return; }
        appCtx = context == null ? null : context.getApplicationContext();
        cfg = config == null ? AcConfig.defaults() : config;
        probe = new AndroidProbe(context);
        detector = new AcDetector(probe, cfg);
        String certMd5 = cfg.text("ace.certMd5", null);
        if (certMd5 != null) { detector.expectCertMd5(certMd5); }
        Log.i(TAG, "installed, sdk=" + probe.sdkInt() + " model=" + probe.buildField("MODEL"));
    }

    @Override public void onEnable() { /* Android 入口为 install(context, config) */ }
    @Override public void onDisable() { stopWatchdog(); }
    @Override public void onReport(Report report) { Log.i(TAG, report.summary()); }

    /** 当前设备档案：ANDROID / AOSP_COMPAT（卓易通）/ PURE_HARMONYOS。 */
    public static String deviceClass() {
        requireInstalled();
        return probe.harmonyClass();
    }

    public static String scanPolicy() {
        return HarmonyDetect.scanPolicyOf(deviceClass());
    }

    /**
     * 同步扫描：先扫华为字段判定环境，再决定是否扫描——
     * 纯血鸿蒙跳过设备/内存扫描（只交服务端检测档）；AOSP 兼容（卓易通）允许设备扫描但跳过内存扫描；普通 Android 全量。
     */
    public static Report scan() {
        requireInstalled();
        String cls = probe.harmonyClass();
        if ("PURE_HARMONYOS".equals(cls)) {
            Report skip = new Report().side("client")
                    .device("platform", "HarmonyOS")
                    .device("deviceClass", cls)
                    .device("model", probe.buildField("MODEL"));
            Log.i(TAG, "harmony pure: skip device/memory scan (server-side detection only)");
            return androidSelf(SelfGuard.apply(skip, cfg));
        }
        if (Float.isNaN(probe.accelVariance())) { probe.sampleAccel(600); }
        boolean allowMemory = !"AOSP_COMPAT".equals(cls);
        Report r = detector.memoryScan(allowMemory).scan().subject(probe.buildField("MODEL"));
        r.device("deviceClass", cls);
        r = androidSelf(SelfGuard.apply(r, cfg));
        Log.i(TAG, r.summary());
        return r;
    }

    /** Android 端自保护补充：调试器连接 / 可调试构建（与 SelfGuard 共用现有规则 ID，不重复计分）。 */
    private static Report androidSelf(Report r) {
        if (r == null) { return null; }
        try {
            if (android.os.Debug.isDebuggerConnected() || android.os.Debug.waitingForDebugger()) {
                if (!r.hasRule(Rules.DBG_API)) {
                    r.hit(Rules.DBG_API, cfg == null ? 35 : cfg.weight(Rules.DBG_API, 35), "Android 调试器已连接（Debug.isDebuggerConnected）");
                }
                r.flagDebugger(true);
            }
        } catch (Throwable ignored) { }
        try {
            if (appCtx != null && (appCtx.getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
                if (!r.hasRule(Rules.SIG_KERNEL)) {
                    r.hit(Rules.SIG_KERNEL, cfg == null ? 40 : cfg.weight(Rules.SIG_KERNEL, 40), "客户端为可调试构建（debuggable）");
                }
            }
        } catch (Throwable ignored) { }
        return r.finish();
    }

    /** 收到服务端挑战码后生成 /ac verify 的响应串。 */
    public static String respond(String challenge) {
        requireInstalled();
        return Attestation.respond(challenge, scan().toJson(), cfg.secret());
    }

    public static synchronized void startWatchdog(long periodMs, Callback callback) {
        requireInstalled();
        stopWatchdog();
        ScheduledExecutorService pool = Executors.newSingleThreadScheduledExecutor(r -> {
            Thread t = new Thread(r, "bedrock-ac-watchdog");
            t.setDaemon(true);
            return t;
        });
        pool.scheduleWithFixedDelay(() -> {
            if (!scanning.compareAndSet(false, true)) { return; }
            try {
                Report report = scan();
                if (callback != null) { callback.onReport(report); }
                else { Log.i(TAG, report.summary()); }
            } catch (Throwable t) {
                Log.w(TAG, "扫描异常: " + t);
            } finally {
                scanning.set(false);
            }
        }, periodMs, Math.max(1000, periodMs), TimeUnit.MILLISECONDS);
        watchdog = pool;
    }

    public static synchronized void stopWatchdog() {
        if (watchdog != null) {
            watchdog.shutdownNow();
            watchdog = null;
        }
    }

    public interface Callback { void onReport(Report report); }

    private static void requireInstalled() {
        if (probe == null || detector == null) {
            throw new IllegalStateException("先调用 BedrockAcClient.install(context)");
        }
    }
}
