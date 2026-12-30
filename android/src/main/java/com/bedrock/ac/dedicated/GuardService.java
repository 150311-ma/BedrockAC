package com.bedrock.ac.dedicated;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.IBinder;
import android.provider.Settings;
import android.util.Log;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.LinearLayout;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.Properties;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/** 前台服务：向 Worker 发送专用客户端心跳（TTL 8 分钟）；停止时发送 offline；个人版支持悬浮窗状态与断线快速重试。 */
public final class GuardService extends Service {
    public static final String ACTION_START = "com.bedrock.ac.dedicated.START";
    public static final String ACTION_STOP = "com.bedrock.ac.dedicated.STOP";
    public static final String ACTION_REFRESH = "com.bedrock.ac.dedicated.REFRESH";
    private static final String CHANNEL = "bedrockac_guard";
    private static final int NOTIFY_ID = 1001;
    private static final String TAG = "BedrockAC";

    private ScheduledExecutorService exec;
    private ScheduledExecutorService annExec;
    private volatile String name = "";
    private volatile String host = "";
    private volatile String key = "";
    private SharedPreferences prefs;

    private boolean personal = false;
    private boolean overlayEnabled = true;
    private View overlayView;
    private TextView overlayText;
    private View overlayDot;
    private WindowManager windowManager;
    private String lastStatus = "";

    @Override public void onCreate() {
        super.onCreate();
        prefs = getSharedPreferences("bedrockac_client", MODE_PRIVATE);
        createChannel();
        try (InputStream in = getAssets().open("personal.properties")) {
            Properties p = new Properties();
            p.load(in);
            personal = true;
            overlayEnabled = Boolean.parseBoolean(p.getProperty("overlay", "true"));
        } catch (Exception ignored) { }
    }

    @Override public IBinder onBind(Intent intent) { return null; }

    private void createChannel() {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationManager nm = getSystemService(NotificationManager.class);
            NotificationChannel ch = new NotificationChannel(CHANNEL, "BedrockAC 专用客户端保护", NotificationManager.IMPORTANCE_LOW);
            ch.setDescription("专用客户端在线心跳与保护状态");
            nm.createNotificationChannel(ch);
            NotificationChannel ach = new NotificationChannel("bedrockac_ann", "BedrockAC 公告", NotificationManager.IMPORTANCE_HIGH);
            ach.setDescription("管理面板发布的多端公告（独立于游戏服务器）");
            nm.createNotificationChannel(ach);
        }
    }

    private Notification buildNotification(String text) {
        Intent open = new Intent(this, MainActivity.class);
        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0);
        PendingIntent pi = PendingIntent.getActivity(this, 0, open, piFlags);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, CHANNEL) : new Notification.Builder(this);
        Intent stop = new Intent(this, GuardService.class);
        stop.setAction(ACTION_STOP);
        PendingIntent stopPi = PendingIntent.getService(this, 2, stop, piFlags);
        return b.setContentTitle(personal ? "BedrockAC 个人版" : "BedrockAC 专用客户端")
                .setContentText(text)
                .setSmallIcon(android.R.drawable.ic_lock_lock)
                .setContentIntent(pi)
                .addAction(android.R.drawable.ic_menu_close_clear_cancel, "停止保护（立即下线）", stopPi)
                .setOngoing(true)
                .build();
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent == null ? ACTION_START : intent.getAction();
        if (ACTION_STOP.equals(action)) {
            stopProtection();
            return START_NOT_STICKY;
        }
        if (intent != null) {
            name = intent.getStringExtra("name");
            host = intent.getStringExtra("host");
            key = intent.getStringExtra("clientKey");
        }
        if (name == null || name.isEmpty()) name = prefs.getString("name", "");
        if (host == null || host.isEmpty()) host = prefs.getString("host", "");
        if (key == null || key.isEmpty()) key = prefs.getString("clientKey", "");
        if (host != null) { while (host.endsWith("/")) host = host.substring(0, host.length() - 1); }
        if (Build.VERSION.SDK_INT >= 29) {
            startForeground(NOTIFY_ID, buildNotification("保护中 · 正在连接服务器…"), ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
        } else {
            startForeground(NOTIFY_ID, buildNotification("保护中 · 正在连接服务器…"));
        }
        ensureOverlay();
        if (ACTION_REFRESH.equals(action)) {
            if (exec == null) startExecutor();
            return personal ? START_STICKY : START_NOT_STICKY;
        }
        startExecutor();
        return personal ? START_STICKY : START_NOT_STICKY;
    }

    private synchronized void startExecutor() {
        stopExecutor();
        exec = Executors.newSingleThreadScheduledExecutor(r -> {
            Thread t = new Thread(r, "bedrockac-heartbeat");
            t.setDaemon(true);
            return t;
        });
        exec.execute(this::tick);
        // 保护期间每 20 秒复扫一次本机环境与内存（与 Windows / jar 客户端统一）
        try { exec.schedule(this::scanTick, 5, TimeUnit.SECONDS); } catch (Exception ignored) { }
        // 公告独立轮询：直连 Worker /api/public/announce，不依赖游戏服务器(BDS)在线
        annExec = Executors.newSingleThreadScheduledExecutor(r -> {
            Thread t = new Thread(r, "bedrockac-announce");
            t.setDaemon(true);
            return t;
        });
        annExec.scheduleWithFixedDelay(this::pollAnnounce, 2, 60, TimeUnit.SECONDS);
    }

    private void pollAnnounce() {
        try {
            String h = host;
            if (h == null || h.isEmpty()) return;
            HttpURLConnection c = (HttpURLConnection) new URL(h + "/api/public/announce").openConnection();
            c.setConnectTimeout(6000); c.setReadTimeout(8000);
            c.setRequestProperty("User-Agent", "BedrockAC-Client");
            try {
                if (c.getResponseCode() != 200) return;
                StringBuilder sb = new StringBuilder();
                try (BufferedReader br = new BufferedReader(new InputStreamReader(c.getInputStream(), StandardCharsets.UTF_8))) {
                    String ln; while ((ln = br.readLine()) != null && sb.length() < 8000) sb.append(ln);
                }
                JSONObject an = new JSONObject(sb.toString()).optJSONObject("announce");
                if (an == null) return;
                String id = an.optString("id", "");
                if (id.isEmpty()) return;
                String title = an.optString("title", ""), content = an.optString("content", ""), level = an.optString("level", "info");
                boolean fresh = !id.equals(prefs.getString("announceShown", "")) && !id.equals(prefs.getString("announceNotified", ""));
                prefs.edit().putString("announceId", id).putString("announceTitle", title)
                        .putString("announceContent", content).putString("announceLevel", level).apply();
                if (!fresh) return;
                prefs.edit().putString("announceNotified", id).apply();
                String tag = "urgent".equals(level) ? "【紧急】" : ("important".equals(level) ? "【重要】" : "");
                NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
                Intent open = new Intent(this, MainActivity.class);
                int pf = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0);
                PendingIntent pi = PendingIntent.getActivity(this, 3, open, pf);
                Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, "bedrockac_ann") : new Notification.Builder(this);
                b.setContentTitle(tag + "公告 · " + title).setContentText(content)
                        .setStyle(new Notification.BigTextStyle().bigText(content))
                        .setSmallIcon(android.R.drawable.ic_dialog_info).setAutoCancel(true).setContentIntent(pi);
                try { nm.notify(2001, b.build()); } catch (Exception ignored) { }
            } finally { c.disconnect(); }
        } catch (Exception ignored) { }
    }

    /** 保护期间周期复扫本机环境与内存（20 秒），结果写入 scanScore/scanLevel/scanRules 供心跳上报。 */
    private void scanTick() {
        try {
            com.bedrock.ac.Report rr = com.bedrock.ac.client.BedrockAcClient.scan();
            if (rr != null) {
                StringBuilder rb = new StringBuilder();
                for (com.bedrock.ac.Report.Evidence ev : rr.evidence()) {
                    if (rb.length() > 0) rb.append(',');
                    if (rb.length() < 200) rb.append(ev.rule);
                }
                prefs.edit().putInt("scanScore", rr.score()).putString("scanLevel", rr.level()).putString("scanRules", rb.toString()).apply();
            }
        } catch (Throwable ignored) { }
        ScheduledExecutorService e = exec;
        if (e != null && !e.isShutdown()) {
            try { e.schedule(this::scanTick, 20, TimeUnit.SECONDS); } catch (Exception ignored) { }
        }
    }

    /** 客户端版本（与 Windows / jar 一致：dedicated/<versionName>）。 */
    private String appVersion() {
        try {
            String vn = getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
            if (vn != null && vn.trim().length() > 0) return "dedicated/" + vn.trim();
        } catch (Exception ignored) { }
        return "dedicated/1.1.1";
    }

    /** 与服务端校验口径一致的平台名：Android / AndroidHarmonyOS(AOSP_COMPAT) / HarmonyOS(PURE_HARMONYOS)。 */
    private String platformOfDevice() {
        try {
            com.bedrock.ac.client.AndroidProbe pr = new com.bedrock.ac.client.AndroidProbe(this);
            com.bedrock.ac.HarmonyDetect.DeviceClass dc = com.bedrock.ac.HarmonyDetect.DeviceClass.valueOf(pr.harmonyClass());
            return com.bedrock.ac.HarmonyDetect.platformOf(dc);
        } catch (Throwable ignored) { return "Android"; }
    }

    private void tick() {
        boolean ok = false;
        try {
            ok = heartbeat();
        } catch (Throwable e) {
            Log.w(TAG, "heartbeat tick error", e);
        }
        final long next = ok ? 300 : 15;
        ScheduledExecutorService e = exec;
        if (e != null && !e.isShutdown()) {
            try { e.schedule(this::tick, next, TimeUnit.SECONDS); } catch (Exception ignored) { }
        }
    }

    private synchronized void stopExecutor() {
        ScheduledExecutorService e = exec;
        exec = null;
        if (e != null) { try { e.shutdownNow(); } catch (Exception ignored) { } }
        ScheduledExecutorService ae = annExec;
        annExec = null;
        if (ae != null) { try { ae.shutdownNow(); } catch (Exception ignored) { } }
    }

    private void updateStatus(String status, String notification) {
        prefs.edit().putString("status", status).apply();
        lastStatus = status;
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        try { nm.notify(NOTIFY_ID, buildNotification(notification == null ? status : notification)); } catch (Exception ignored) { }
        updateOverlay(status);
    }

    // ---------- 悬浮窗状态（个人版） ----------
    private int dp(int v) { return (int) (v * getResources().getDisplayMetrics().density + 0.5f); }

    private void ensureOverlay() {
        if (!overlayEnabled) return;
        if (overlayView != null) return;
        if (!Settings.canDrawOverlays(this)) return;
        try {
            windowManager = (WindowManager) getSystemService(WINDOW_SERVICE);
            LinearLayout box = new LinearLayout(this);
            box.setOrientation(LinearLayout.HORIZONTAL);
            box.setGravity(Gravity.CENTER_VERTICAL);
            box.setPadding(dp(10), dp(5), dp(12), dp(5));
            GradientDrawable bg = new GradientDrawable();
            bg.setColor(Color.parseColor("#CC0F172A"));
            bg.setCornerRadius(dp(20));
            bg.setStroke(dp(1), Color.parseColor("#553B82F6"));
            box.setBackground(bg);
            View dot = new View(this);
            dot.setBackground(dotDrawable(Color.parseColor("#FBBF24")));
            LinearLayout.LayoutParams dlp = new LinearLayout.LayoutParams(dp(9), dp(9));
            box.addView(dot, dlp);
            TextView tv = new TextView(this);
            tv.setTextColor(Color.WHITE);
            tv.setTextSize(12);
            tv.setTypeface(Typeface.DEFAULT_BOLD);
            tv.setText("连接中…");
            LinearLayout.LayoutParams tlp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            tlp.leftMargin = dp(6);
            box.addView(tv, tlp);
            final WindowManager.LayoutParams lp = new WindowManager.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT,
                    Build.VERSION.SDK_INT >= 26 ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY : WindowManager.LayoutParams.TYPE_PHONE,
                    WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,
                    PixelFormat.TRANSLUCENT);
            lp.gravity = Gravity.TOP | Gravity.START;
            lp.x = dp(10);
            lp.y = dp(180);
            box.setOnTouchListener(new View.OnTouchListener() {
                private float downX, downY;
                private int startX, startY;
                @Override public boolean onTouch(View v, MotionEvent ev) {
                    switch (ev.getActionMasked()) {
                        case MotionEvent.ACTION_DOWN:
                            downX = ev.getRawX(); downY = ev.getRawY(); startX = lp.x; startY = lp.y;
                            return true;
                        case MotionEvent.ACTION_MOVE:
                            lp.x = startX + (int) (ev.getRawX() - downX);
                            lp.y = startY + (int) (ev.getRawY() - downY);
                            try { windowManager.updateViewLayout(overlayView, lp); } catch (Exception ignored) { }
                            return true;
                        case MotionEvent.ACTION_UP:
                            if (Math.abs(ev.getRawX() - downX) < dp(6) && Math.abs(ev.getRawY() - downY) < dp(6)) {
                                try {
                                    Intent open = new Intent(GuardService.this, MainActivity.class);
                                    open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
                                    startActivity(open);
                                } catch (Exception ignored) { }
                            }
                            return true;
                        default:
                            return false;
                    }
                }
            });
            windowManager.addView(box, lp);
            overlayView = box; overlayText = tv; overlayDot = dot;
            updateOverlay(lastStatus);
        } catch (Exception e) {
            Log.w(TAG, "overlay add failed", e);
        }
    }

    private GradientDrawable dotDrawable(int color) {
        GradientDrawable d = new GradientDrawable();
        d.setShape(GradientDrawable.OVAL);
        d.setColor(color);
        return d;
    }

    private void removeOverlay() {
        try { if (windowManager != null && overlayView != null) windowManager.removeView(overlayView); } catch (Exception ignored) { }
        overlayView = null; overlayText = null; overlayDot = null;
    }

    private void updateOverlay(String status) {
        if (overlayText == null || overlayDot == null) return;
        String s = status == null ? "" : status;
        String label;
        int color;
        boolean bad = s.contains("401") || s.contains("403") || s.contains("拉黑") || s.contains("封禁")
                || s.contains("失败") || s.contains("未启用") || s.contains("异常") || s.contains("校验未通过") || s.contains("被拒");
        if (s.contains("已确认")) { label = "保护中"; color = Color.parseColor("#22C55E"); }
        else if (s.contains("已停止") || s.contains("未开始")) { label = "未保护"; color = Color.parseColor("#F87171"); }
        else if (bad) { label = "保护异常"; color = Color.parseColor("#F87171"); }
        else { label = "连接中…"; color = Color.parseColor("#FBBF24"); }
        try {
            overlayText.setText(label);
            overlayDot.setBackground(dotDrawable(color));
        } catch (Exception ignored) { }
    }

    // ---------- 设备凭据静态保护（AES-GCM 绑定本机机器码） ----------
    private String readSecret(String mc) {
        try {
            String sealed = prefs.getString("deviceSecretEnc", "");
            if (com.bedrock.ac.SecretBox.isSealed(sealed)) {
                String d = com.bedrock.ac.SecretBox.decrypt(sealed, mc);
                if (d != null) return d;
                prefs.edit().remove("deviceSecretEnc").remove("deviceSecret").apply();
                return "";
            }
            String old = prefs.getString("deviceSecret", "");
            if (old != null && !old.isEmpty()) {
                String enc = com.bedrock.ac.SecretBox.encrypt(old, mc);
                if (!enc.isEmpty()) prefs.edit().remove("deviceSecret").putString("deviceSecretEnc", enc).apply();
            }
            return old == null ? "" : old;
        } catch (Exception e) { return ""; }
    }

    private void writeSecret(String sec, String mc) {
        try {
            String enc = com.bedrock.ac.SecretBox.encrypt(sec, mc);
            SharedPreferences.Editor ed = prefs.edit().remove("deviceSecret");
            if (enc.isEmpty()) ed.putString("deviceSecret", sec); else ed.putString("deviceSecretEnc", enc);
            ed.apply();
        } catch (Exception e) { prefs.edit().putString("deviceSecret", sec).apply(); }
    }

    // ---------- 网络（同原协议） ----------
    private static String hmacHex(String secret, String msg) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            byte[] d = mac.doFinal(msg.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder(d.length * 2);
            for (byte b : d) sb.append(String.format("%02x", b));
            return sb.toString();
        } catch (Exception e) { return ""; }
    }

    private static String readAll(InputStream in) throws Exception {
        if (in == null) return "";
        StringBuilder sb = new StringBuilder();
        try (BufferedReader br = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8))) {
            String line; while ((line = br.readLine()) != null && sb.length() < 4000) sb.append(line);
        }
        return sb.toString();
    }

    /** 首次运行：POST /api/client/enroll 换取 deviceSecret；失败返回空串。 */
    private String enrollDevice(String name, String host, String key, String mc) {
        HttpURLConnection c = null;
        try {
            JSONObject b = new JSONObject();
            b.put("name", name); b.put("machineCode", mc); b.put("platform", platformOfDevice()); b.put("version", appVersion());
            c = (HttpURLConnection) new URL(host + "/api/client/enroll").openConnection();
            c.setRequestMethod("POST"); c.setConnectTimeout(8000); c.setReadTimeout(12000); c.setDoOutput(true);
            c.setRequestProperty("Content-Type", "application/json; charset=utf-8");
            c.setRequestProperty("X-Client-Key", key);
            try (OutputStream out = c.getOutputStream()) { out.write(b.toString().getBytes(StandardCharsets.UTF_8)); }
            int code = c.getResponseCode();
            String txt = readAll(code >= 400 ? c.getErrorStream() : c.getInputStream());
            if (code == 200) {
                String sec = new JSONObject(txt).optString("deviceSecret", "");
                if (sec.length() >= 32) {
                    writeSecret(sec, mc);
                    prefs.edit().putString("dbgEnroll", "注册成功（" + sec.length() + " 位密钥）").apply();
                    return sec;
                }
            }
            prefs.edit().putString("dbgEnroll", "注册失败 HTTP " + code).apply();
            if (code == 409) updateStatus("设备未注册或已绑定其他设备：请联系服主重置设备密钥", "设备未注册或已绑定其他设备");
            else updateStatus("设备注册失败 HTTP " + code, "设备注册失败 HTTP " + code);
            return "";
        } catch (Exception e) {
            Log.w(TAG, "enroll error", e);
            return "";
        } finally { if (c != null) c.disconnect(); }
    }

    private String fetchChallenge(String name, String host, String key, String mc) {
        HttpURLConnection c = null;
        try {
            String url = host + "/api/client/challenge?name=" + URLEncoder.encode(name, "UTF-8") + "&machineCode=" + URLEncoder.encode(mc, "UTF-8");
            c = (HttpURLConnection) new URL(url).openConnection();
            c.setRequestMethod("GET"); c.setConnectTimeout(8000); c.setReadTimeout(10000);
            c.setRequestProperty("X-Client-Key", key);
            int code = c.getResponseCode();
            String txt = readAll(code >= 400 ? c.getErrorStream() : c.getInputStream());
            if (code == 200) {
                String ch = new JSONObject(txt).optString("challenge", "");
                if (!ch.isEmpty()) return ch;
            }
            if (code == 403 || code == 404) {
                // 服务端对「未注册」统一返回 403 forbidden（防枚举）：清本地密钥后重新走注册
                prefs.edit().remove("deviceSecret").remove("deviceSecretEnc").apply();
                updateStatus("设备未注册：正在重新注册…", "设备未注册");
            } else if (code == 503) {
                updateStatus("服务端未配置 challenge 密钥（503）：请联系服主", "challenge 服务不可用（503）");
            } else {
                updateStatus("获取挑战失败 HTTP " + code, "获取挑战失败 HTTP " + code);
            }
        } catch (Exception e) { Log.w(TAG, "challenge error", e); }
        finally { if (c != null) c.disconnect(); }
        return "";
    }

    /** @return true=按正常周期（5 分钟）再试；false=20 秒后快速重试 */
    private boolean heartbeat() {
        if (name == null || name.trim().isEmpty()) return false;
        HttpURLConnection c = null;
        try {
            String nm = name.trim();
            android.content.Context ctx = this;
            com.bedrock.ac.client.AndroidProbe probeSvc = new com.bedrock.ac.client.AndroidProbe(ctx);
            String mc = probeSvc.machineCode();
            String devCls = probeSvc.harmonyClass();
            // 扫描结果由 scanTick 每 20 秒刷新（与 Windows / jar 统一），心跳直接读最新结果
            String sec = readSecret(mc);
            if (sec == null) sec = "";
            if (sec.isEmpty()) {
                sec = enrollDevice(nm, host, key, mc);
            } else {
                prefs.edit().putString("dbgEnroll", "已注册（本地设备密钥）").apply();
            }
            if (sec.isEmpty()) return false;
            String challenge = fetchChallenge(nm, host, key, mc);
            if (challenge.isEmpty()) {
                if (readSecret(mc).isEmpty()) {
                    sec = enrollDevice(nm, host, key, mc);
                    if (sec.isEmpty()) return false;
                    challenge = fetchChallenge(nm, host, key, mc);
                }
                if (challenge.isEmpty()) return false;
            }
            String[] chParts = challenge.split("\\.");
            String nonce = chParts.length >= 2 ? chParts[1] : "";

            int score = prefs.getInt("scanScore", 0);
            String level = prefs.getString("scanLevel", "clean");
            JSONArray rules = new JSONArray();
            java.util.List<String> ruleNames = new java.util.ArrayList<>();
            String rawRules = prefs.getString("scanRules", "");
            if (!rawRules.isEmpty()) {
                for (String r : rawRules.split(",")) {
                    if (!r.trim().isEmpty() && rules.length() < 12 && !ruleNames.contains(r.trim())) ruleNames.add(r.trim());
                }
            }
            for (String rn : ruleNames) rules.put(rn);
            long ts = System.currentTimeMillis() / 1000L;
            com.bedrock.ac.HarmonyDetect.DeviceClass dc = com.bedrock.ac.HarmonyDetect.DeviceClass.ANDROID;
            try { dc = com.bedrock.ac.HarmonyDetect.DeviceClass.valueOf(devCls); } catch (Exception ignored) { }
            String plat = com.bedrock.ac.HarmonyDetect.platformOf(dc);
            String policy = com.bedrock.ac.HarmonyDetect.scanPolicyOf(dc);
            prefs.edit().putString("dbgAt", new java.text.SimpleDateFormat("HH:mm:ss", java.util.Locale.CHINA).format(new java.util.Date()))
                    .putString("dbgMac", mc).putString("dbgClass", devCls).putString("dbgPlatform", plat).putString("dbgPolicy", policy).apply();
            String sigMsg = nonce + "|" + nm + "|" + mc + "|" + score + "|" + level + "|" + String.join(",", ruleNames) + "|"
                    + plat + "|" + devCls + "|" + policy + "|" + ts;
            String sig = hmacHex(sec, sigMsg);
            prefs.edit().putString("dbgSig", sig.length() > 16 ? sig.substring(0, 16) + "…" : sig)
                    .putString("dbgChallenge", challenge.length() > 24 ? challenge.substring(0, 24) + "…" : challenge)
                    .putString("dbgSecret", sec.length() + " 位 · " + (sec.length() > 8 ? sec.substring(0, 8) + "…" : sec))
                    .putString("dbgSigMsg", sigMsg).apply();

            JSONObject body = new JSONObject();
            body.put("name", nm);
            body.put("platform", com.bedrock.ac.HarmonyDetect.platformOf(dc));
            body.put("deviceClass", devCls);
            body.put("scanPolicy", com.bedrock.ac.HarmonyDetect.scanPolicyOf(dc));
            body.put("version", appVersion());
            body.put("machineCode", mc);
            body.put("score", score);
            body.put("level", level);
            body.put("rules", rules);
            body.put("challenge", challenge);
            body.put("ts", ts);
            body.put("sig", sig);
            c = (HttpURLConnection) new URL(host + "/api/client/heartbeat").openConnection();
            c.setRequestMethod("POST");
            c.setConnectTimeout(8000);
            c.setReadTimeout(12000);
            c.setDoOutput(true);
            c.setRequestProperty("Content-Type", "application/json; charset=utf-8");
            c.setRequestProperty("X-Client-Key", key);
            byte[] data = body.toString().getBytes(StandardCharsets.UTF_8);
            try (OutputStream out = c.getOutputStream()) { out.write(data); }
            int code = c.getResponseCode();
            String resp = readAll(code >= 400 ? c.getErrorStream() : c.getInputStream());
            prefs.edit().putInt("dbgHttp", code)
                    .putString("dbgResp", resp.length() > 400 ? resp.substring(0, 400) + "…" : resp).apply();
            if (code == 200 && resp.contains("\"ok\":true")) {
                try {
                    JSONObject an = new JSONObject(resp).optJSONObject("announce");
                    if (an != null && !an.optString("id", "").isEmpty()) {
                        prefs.edit().putString("announceId", an.optString("id", ""))
                                .putString("announceTitle", an.optString("title", ""))
                                .putString("announceContent", an.optString("content", ""))
                                .putString("announceLevel", an.optString("level", "info")).apply();
                    }
                } catch (Exception ignored) { }
                String t = new java.text.SimpleDateFormat("HH:mm:ss", java.util.Locale.CHINA).format(new java.util.Date());
                updateStatus("连接成功 · 保护中（服务器已确认 " + t + "）", "连接成功 · 保护中（" + nm + "）");
                return true;
            } else if (code == 401) {
                String err = "";
                try { err = new JSONObject(resp).optString("error", ""); } catch (Exception ignored) { }
                if (err.contains("签名") || err.contains("challenge") || err.contains("ts")) {
                    // 设备密钥失效：清除本地密钥，下一轮自动重新注册设备（与 Windows / jar 统一）
                    prefs.edit().remove("deviceSecret").remove("deviceSecretEnc").apply();
                    updateStatus("心跳校验失败（401）：" + err + " · 将自动重新注册设备", "心跳校验失败：设备密钥/签名不符，将重注册");
                } else {
                    updateStatus("连接被拒：客户端密钥无效（401）", "客户端密钥无效（401）");
                }
                return true;
            } else if (code == 403 && resp.contains("CLOUD_BANNED")) {
                updateStatus("此设备已被云端拉黑（检测到外挂环境）", "此设备已被云端拉黑（检测到外挂环境）");
                return true;
            } else if (code == 403 && resp.contains("HWID_BANNED")) {
                updateStatus("此设备已被封禁（机器码封禁）", "此设备已被封禁（机器码封禁）");
                return true;
            } else if (code == 403) {
                updateStatus("服务端未启用专用客户端门控（403）", "服务端未启用专用客户端门控（403）");
                return true;
            } else if (code == 409) {
                updateStatus("设备校验未通过（409）", "设备校验未通过（409）");
                return true;
            } else if (code == 503) {
                updateStatus("保护中 · 服务端 challenge 密钥未配置（503）", "challenge 不可用（503）");
                return false;
            } else if (code >= 400 && code < 500) {
                updateStatus("保护中 · 心跳异常 HTTP " + code, "心跳异常 HTTP " + code);
                return true;
            } else {
                updateStatus("保护中 · 服务器暂时不可用（将自动重试）", "服务器暂时不可用（自动重试）");
                return false;
            }
        } catch (Exception e) {
            Log.w(TAG, "heartbeat error", e);
            prefs.edit().putInt("dbgHttp", 0)
                    .putString("dbgResp", e.getClass().getSimpleName() + ": " + e.getMessage()).apply();
            updateStatus("保护中 · 暂时连不上服务器（将自动重试）", "暂时连不上服务器（自动重试）");
            return false;
        } finally {
            if (c != null) c.disconnect();
        }
    }

    private void sendOffline() {
        if (name == null || name.trim().isEmpty() || host == null || host.isEmpty()) return;
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(host + "/api/client/offline").openConnection();
            c.setRequestMethod("POST");
            c.setConnectTimeout(4000);
            c.setReadTimeout(6000);
            c.setDoOutput(true);
            c.setRequestProperty("Content-Type", "application/json; charset=utf-8");
            c.setRequestProperty("X-Client-Key", key);
            JSONObject body = new JSONObject();
            body.put("name", name.trim());
            try (OutputStream out = c.getOutputStream()) { out.write(body.toString().getBytes(StandardCharsets.UTF_8)); }
            c.getResponseCode();
        } catch (Exception ignored) {
        } finally { if (c != null) c.disconnect(); }
    }

    private void stopProtection() {
        stopExecutor();
        prefs.edit().putBoolean("enabled", false).apply();
        lastStatus = "已停止保护 · 请重新开始后再进入服务器";
        prefs.edit().putString("status", lastStatus).apply();
        updateOverlay(lastStatus);
        removeOverlay();
        // 先把 /api/client/offline 发完再 stopSelf（最多 10s 超时），避免进程先被杀掉导致会话残留到 TTL
        Thread t = new Thread(() -> {
            try { sendOffline(); } catch (Throwable ignored) { }
            try { if (Build.VERSION.SDK_INT >= 24) stopForeground(STOP_FOREGROUND_REMOVE); else stopForeground(true); } catch (Exception ignored) { }
            stopSelf();
        }, "bedrockac-offline");
        t.setDaemon(false);
        t.start();
    }

    @Override public void onTaskRemoved(Intent rootIntent) {
        if (personal && prefs.getBoolean("enabled", true)) {
            try {
                Intent i = new Intent(this, GuardService.class);
                i.setAction(ACTION_START);
                int pf = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0);
                PendingIntent pi = Build.VERSION.SDK_INT >= 26
                        ? PendingIntent.getForegroundService(this, 9, i, pf)
                        : PendingIntent.getService(this, 9, i, pf);
                AlarmManager am = (AlarmManager) getSystemService(ALARM_SERVICE);
                if (am != null) am.set(AlarmManager.RTC_WAKEUP, System.currentTimeMillis() + 1500, pi);
            } catch (Exception ignored) { }
        }
        super.onTaskRemoved(rootIntent);
    }

    @Override public void onDestroy() {
        stopExecutor();
        removeOverlay();
        super.onDestroy();
    }
}
