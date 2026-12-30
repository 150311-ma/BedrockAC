package com.bedrock.ac.client;

import android.content.Context;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Build;
import android.os.Debug;
import android.os.SystemClock;
import android.provider.Settings;

import com.bedrock.ac.HarmonyDetect;
import com.bedrock.ac.Probe;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.io.RandomAccessFile;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.List;

/**
 * Android 基岩版客户端的 {@link Probe} 实现 — 移植自 tom_jerry_ac/android/.../AndroidProbe.java。
 * 负责把系统读取集中到一处，AcDetector 的 16 条规则一行不改。
 */
public final class AndroidProbe implements Probe {

    private final Context context;
    private volatile float accelVariance = Float.NaN;

    public AndroidProbe(Context context) {
        this.context = context.getApplicationContext();
    }

    /** 采一次加速度计方差（约 600ms），结果缓存给 accelVariance()。 */
    public void sampleAccel(long millis) {
        SensorManager sm = (SensorManager) context.getSystemService(Context.SENSOR_SERVICE);
        if (sm == null) { return; }
        Sensor accel = sm.getDefaultSensor(Sensor.TYPE_ACCELEROMETER);
        if (accel == null) { return; }
        final List<float[]> samples = new ArrayList<>();
        SensorEventListener listener = new SensorEventListener() {
            @Override public void onSensorChanged(SensorEvent event) { samples.add(event.values.clone()); }
            @Override public void onAccuracyChanged(Sensor sensor, int accuracy) { }
        };
        sm.registerListener(listener, accel, SensorManager.SENSOR_DELAY_GAME);
        try {
            Thread.sleep(Math.max(200, millis));
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        } finally {
            sm.unregisterListener(listener);
        }
        accelVariance = variance(samples);
    }

    private static float variance(List<float[]> samples) {
        if (samples.size() < 8) { return Float.NaN; }
        float[] mean = new float[3];
        for (float[] s : samples) {
            for (int i = 0; i < 3 && i < s.length; i++) { mean[i] += s[i]; }
        }
        for (int i = 0; i < 3; i++) { mean[i] /= samples.size(); }
        float sum = 0f;
        for (float[] s : samples) {
            for (int i = 0; i < 3 && i < s.length; i++) {
                float d = s[i] - mean[i];
                sum += d * d;
            }
        }
        return sum / samples.size();
    }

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

    @Override public String prop(String name) {
        String out = exec("getprop", name);
        return out == null ? null : out.trim();
    }

    @Override public String exec(String... argv) {
        Process process = null;
        try {
            process = new ProcessBuilder(argv).redirectErrorStream(true).start();
            try (InputStream in = process.getInputStream()) {
                ByteArrayOutputStream out = new ByteArrayOutputStream(256);
                byte[] buf = new byte[1024];
                int n;
                while ((n = in.read(buf)) > 0) {
                    out.write(buf, 0, n);
                    if (out.size() > 1 << 16) { break; }
                }
                process.waitFor();
                return out.toString("UTF-8");
            }
        } catch (Throwable t) { return ""; }
        finally { if (process != null) { process.destroy(); } }
    }

    @Override public int[] tids() {
        String[] names = list("/proc/self/task");
        int[] out = new int[names.length];
        int n = 0;
        for (String name : names) {
            try { out[n++] = Integer.parseInt(name); } catch (NumberFormatException ignore) { }
        }
        int[] trimmed = new int[n];
        System.arraycopy(out, 0, trimmed, 0, n);
        return trimmed;
    }

    @Override public String threadName(int tid) {
        return readText("/proc/self/task/" + tid + "/comm", 128);
    }

    @Override public long elapsedRealtimeMs() { return SystemClock.elapsedRealtime(); }

    @Override public long procUptimeMs() {
        String text = readText("/proc/uptime", 128);
        if (text == null) { return -1; }
        int sp = text.indexOf(' ');
        try {
            String head = sp > 0 ? text.substring(0, sp) : text.trim();
            return (long) (Double.parseDouble(head) * 1000);
        } catch (NumberFormatException e) { return -1; }
    }

    @Override public String buildField(String name) {
        return switch (name) {
            case "MODEL" -> Build.MODEL;
            case "BRAND" -> Build.BRAND;
            case "MANUFACTURER" -> Build.MANUFACTURER;
            case "DEVICE" -> Build.DEVICE;
            case "PRODUCT" -> Build.PRODUCT;
            case "HARDWARE" -> Build.HARDWARE;
            case "FINGERPRINT" -> Build.FINGERPRINT;
            case "TAGS" -> Build.TAGS;
            default -> null;
        };
    }

    @Override public int sdkInt() { return Build.VERSION.SDK_INT; }
    @Override public boolean debuggerConnected() { return Debug.isDebuggerConnected(); }

    @Override public String selfSignatureSha1() {
        try {
            PackageManager pm = context.getPackageManager();
            PackageInfo info = pm.getPackageInfo(context.getPackageName(), PackageManager.GET_SIGNATURES);
            Signature[] sigs = info.signatures;
            if (sigs == null || sigs.length == 0) { return null; }
            MessageDigest md = MessageDigest.getInstance("SHA-1");
            byte[] digest = md.digest(sigs[0].toByteArray());
            StringBuilder sb = new StringBuilder(digest.length * 2);
            for (byte b : digest) { sb.append(String.format("%02x", b)); }
            return sb.toString();
        } catch (Throwable t) { return null; }
    }

    @Override public float accelVariance() { return accelVariance; }
    @Override public int pid() { return android.os.Process.myPid(); }

    /** ACE 上报口径的 CertMD5：签名证书原始字节的 MD5。 */
    @Override public String selfCertMd5() {
        try {
            PackageInfo info = context.getPackageManager()
                    .getPackageInfo(context.getPackageName(), PackageManager.GET_SIGNATURES);
            Signature[] sigs = info.signatures;
            if (sigs == null || sigs.length == 0) { return null; }
            MessageDigest md = MessageDigest.getInstance("MD5");
            byte[] digest = md.digest(sigs[0].toByteArray());
            StringBuilder sb = new StringBuilder(digest.length * 2);
            for (byte b : digest) { sb.append(String.format("%02x", b)); }
            return sb.toString();
        } catch (Throwable t) { return null; }
    }

    /** 华为字段档案（只读 Build + getprop，不扫内存）：纯血鸿蒙 / AOSP 兼容(卓易通) / 普通 Android。 */
    @Override public String harmonyClass() {
        try { return HarmonyDetect.classify(harmonyFields()).name(); }
        catch (Throwable t) { return "ANDROID"; }
    }

    public java.util.Map<String, String> harmonyFields() {
        java.util.Map<String, String> f = new java.util.HashMap<>();
        f.put("brand", safe(Build.BRAND));
        f.put("manufacturer", safe(Build.MANUFACTURER));
        f.put("model", safe(Build.MODEL));
        f.put("device", safe(Build.DEVICE));
        f.put("product", safe(Build.PRODUCT));
        f.put("hardware", safe(Build.HARDWARE));
        f.put("fingerprint", safe(Build.FINGERPRINT));
        f.put("display", safe(Build.DISPLAY));
        f.put("tags", safe(Build.TAGS));
        String[] props = {
            "ro.build.version.harmony", "ro.build.version.harmony.version",
            "hw_sc.build.platform.version", "hw_sc.build.os.apiversion",
            "ro.build.version.emui", "ro.build.version.release",
            "ro.build.version.incremental", "ro.build.flavor",
            "ro.product.system.name", "ro.board.platform", "ro.boot.hardware",
            "ro.hardware", "ro.product.board", "ro.build.characteristics",
        };
        for (String k : props) {
            try { String v = prop(k); if (v != null && !v.isEmpty()) f.put(k, safe(v)); } catch (Throwable ignored) { }
        }
        return f;
    }

    private static String safe(String s) { return s == null ? "" : s; }

    /** ACE 的 apk_path：客户端包体在磁盘上的实际路径。 */
    @Override public String selfPath() {
        try { return context.getPackageCodePath(); } catch (Throwable t) { return null; }
    }

    /**
     * 设备机器码（HWID）：ANDROID_ID + Build(BRAND/DEVICE/MODEL/HARDWARE/FINGERPRINT) + 固定盐 → SHA-256 前 16 字节（32 位大写 hex）。
     * 同一设备/同一应用签名下稳定（恢复出厂/换机才变化），随心跳上报供服务端做机器码封禁与数据校验。
     */
    public String machineCode() {
        try {
            String androidId = "";
            try { androidId = Settings.Secure.getString(context.getContentResolver(), Settings.Secure.ANDROID_ID); } catch (Throwable ignored) { }
            String raw = "BedrockAC-Device-v1|aid=" + (androidId == null ? "" : androidId)
                    + "|brand=" + Build.BRAND + "|device=" + Build.DEVICE
                    + "|model=" + Build.MODEL + "|hw=" + Build.HARDWARE
                    + "|fp=" + Build.FINGERPRINT;
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] digest = md.digest(raw.getBytes(java.nio.charset.StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder(32);
            for (int i = 0; i < 16; i++) { sb.append(String.format("%02X", digest[i])); }
            return sb.toString();
        } catch (Throwable t) {
            return "00000000000000000000000000000000";
        }
    }

    /**
     * 只读自身进程内存（/proc/self/mem），供 MemoryScanner 做 ACE 风格内存扫描。
     * 某些 ROM/SELinux 策略下可能拒绝读取——返回 null，扫描器会跳过，不误报、不影响客户端。
     */
    @Override public byte[] readMemory(long address, int maxBytes) {
        if (address <= 0 || maxBytes <= 0) { return null; }
        RandomAccessFile raf = null;
        try {
            raf = new RandomAccessFile("/proc/self/mem", "r");
            raf.seek(address);
            byte[] buf = new byte[Math.min(maxBytes, 1 << 20)];
            int n = raf.read(buf);
            if (n <= 0) { return null; }
            if (n == buf.length) { return buf; }
            byte[] out = new byte[n];
            System.arraycopy(buf, 0, out, 0, n);
            return out;
        } catch (Throwable t) {
            return null;
        } finally {
            if (raf != null) { try { raf.close(); } catch (Throwable ignored) { } }
        }
    }
}
