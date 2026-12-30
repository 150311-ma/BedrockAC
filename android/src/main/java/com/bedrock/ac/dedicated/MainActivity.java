package com.bedrock.ac.dedicated;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.Settings;
import android.text.Editable;
import android.text.InputType;
import android.text.TextWatcher;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import com.bedrock.ac.Report;
import com.bedrock.ac.client.BedrockAcClient;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Properties;

/**
 * BedrockAC 专用客户端（Android GUI）。
 * 通用版：填玩家名 → 开始保护 → 启动基岩版。
 * 个人版（assets 内含 personal.properties 时启用）：打开即自动保护、预置玩家名、自动拉起游戏、
 * 极简界面 + 悬浮窗状态（悬浮窗由 GuardService 维护）、后台保活引导。
 */
public final class MainActivity extends Activity {
    private static final int REQ_NOTIFY = 7001;
    private static final int BG = Color.parseColor("#0F172A");
    private static final int CARD = Color.parseColor("#161F31");
    private static final int FIELD = Color.parseColor("#0F172A");
    private static final int BORDER = Color.parseColor("#394863");
    private static final int TEXT = Color.parseColor("#E2E8F0");
    private static final int MUTED = Color.parseColor("#94A3B8");
    private static final int GREEN = Color.parseColor("#22C55E");
    private static final int BLUE = Color.parseColor("#3B82F6");
    private static final int RED = Color.parseColor("#F87171");
    private static final int AMBER = Color.parseColor("#FBBF24");
    private static final int PURPLE = Color.parseColor("#7C3AED");

    private EditText nameField, hostField, keyField;
    private TextView statusLabel, scanLabel, logView, techView;
    private SharedPreferences prefs;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private String lastLoggedStatus = "";
    private boolean resumed = false;

    private boolean personal = false;
    private boolean autoStart = false;
    private boolean autoLaunch = false;
    private boolean autoBoot = false;
    private String presetHost = "bans.example.com";
    private String presetKey = "";
    private String presetName = "";
    private boolean startedThisSession = false;
    private boolean autoLaunched = false;
    private boolean updateCheckedThisSession = false;
    private boolean announceFetching = false;
    private long lastAnnounceFetch = 0;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        prefs = getSharedPreferences("bedrockac_client", MODE_PRIVATE);
        Properties props = new Properties();
        try (InputStream in = getAssets().open("client.properties")) { props.load(in); } catch (Exception ignored) { }
        presetHost = normHost(props.getProperty("host", "bans.example.com"));
        presetKey = props.getProperty("clientKey", "");

        Properties pProps = new Properties();
        try (InputStream in = getAssets().open("personal.properties")) {
            pProps.load(in);
            personal = true;
        } catch (Exception ignored) { }

        if (personal) {
            autoStart = Boolean.parseBoolean(pProps.getProperty("autoStart", "true"));
            autoLaunch = Boolean.parseBoolean(pProps.getProperty("autoLaunch", "true"));
            autoBoot = Boolean.parseBoolean(pProps.getProperty("autoBoot", "true"));
            presetName = pProps.getProperty("name", "").trim();
            SharedPreferences.Editor ed = prefs.edit();
            ed.putBoolean("personal", true).putBoolean("autoBoot", autoBoot);
            if (prefs.getString("host", "").isEmpty()) ed.putString("host", presetHost);
            if (prefs.getString("clientKey", "").isEmpty()) ed.putString("clientKey", presetKey);
            if (prefs.getString("name", "").isEmpty() && !presetName.isEmpty()) ed.putString("name", presetName);
            ed.apply();
        }

        if (personal) buildPersonalUi(); else buildUi(presetHost, presetKey);
        updateStatus();
    }

    private int dp(int v) { return (int) (v * getResources().getDisplayMetrics().density + 0.5f); }

    private GradientDrawable box(int fill, int radiusDp, int strokeColor) {
        GradientDrawable g = new GradientDrawable();
        g.setColor(fill);
        g.setCornerRadius(dp(radiusDp));
        if (strokeColor != 0) g.setStroke(dp(1), strokeColor);
        return g;
    }

    private void buildPersonalUi() {
        ScrollView scroll = new ScrollView(this);
        scroll.setBackgroundColor(BG);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(dp(18), dp(24), dp(18), dp(18));
        scroll.addView(root);

        TextView title = new TextView(this);
        title.setText("BedrockAC 个人版");
        title.setTextColor(TEXT); title.setTextSize(20); title.setTypeface(Typeface.DEFAULT_BOLD);
        root.addView(title);
        TextView sub = new TextView(this);
        sub.setText("打开即自动保护 · 自动拉起游戏 · 悬浮窗显示状态");
        sub.setTextColor(MUTED); sub.setTextSize(12);
        sub.setPadding(0, dp(2), 0, dp(14));
        root.addView(sub);

        LinearLayout statusCard = new LinearLayout(this);
        statusCard.setOrientation(LinearLayout.VERTICAL);
        statusCard.setBackground(box(CARD, 14, BORDER));
        statusCard.setPadding(dp(14), dp(14), dp(14), dp(14));
        root.addView(statusCard);
        statusLabel = new TextView(this);
        statusLabel.setTextColor(AMBER); statusLabel.setTextSize(21); statusLabel.setTypeface(Typeface.DEFAULT_BOLD);
        statusLabel.setText("正在启动保护…");
        statusCard.addView(statusLabel);
        scanLabel = new TextView(this);
        scanLabel.setTextColor(MUTED); scanLabel.setTextSize(12);
        scanLabel.setText("本机环境：尚未扫描");
        scanLabel.setPadding(0, dp(4), 0, 0);
        statusCard.addView(scanLabel);

        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setBackground(box(CARD, 14, BORDER));
        card.setPadding(dp(12), dp(10), dp(12), dp(10));
        LinearLayout.LayoutParams clp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        clp.topMargin = dp(12);
        root.addView(card, clp);
        nameField = addField(card, "玩家名（游戏 ID）", prefs.getString("name", presetName), InputType.TYPE_CLASS_TEXT, "与进入游戏使用的 Xbox 玩家名一致");
        nameField.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int start, int count, int after) { }
            @Override public void onTextChanged(CharSequence s, int start, int before, int count) { }
            @Override public void afterTextChanged(Editable s) {
                if (prefs != null) prefs.edit().putString("name", s.toString().trim()).apply();
            }
        });

        LinearLayout row1 = new LinearLayout(this);
        row1.setOrientation(LinearLayout.HORIZONTAL);
        row1.setPadding(0, dp(10), 0, 0);
        Button launch = makeButton("启动 Minecraft", PURPLE, Color.WHITE);
        launch.setOnClickListener(v -> { autoLaunched = true; launchMinecraft(); });
        Button scan = makeButton("立即扫描本机", BLUE, Color.WHITE);
        scan.setOnClickListener(v -> scanNow());
        row1.addView(launch, lpWeight());
        row1.addView(space(dp(8)));
        row1.addView(scan, lpWeight());
        card.addView(row1);

        LinearLayout row2 = new LinearLayout(this);
        row2.setOrientation(LinearLayout.HORIZONTAL);
        row2.setPadding(0, dp(8), 0, 0);
        Button keep = makeButton("保活设置", Color.parseColor("#475569"), Color.WHITE);
        keep.setOnClickListener(v -> keepAliveSetup());
        Button techBtn = makeButton("技术细节", Color.parseColor("#0E7490"), Color.WHITE);
        techBtn.setOnClickListener(v -> toggleTech());
        Button logBtn = makeButton("运行日志", Color.parseColor("#334155"), Color.WHITE);
        logBtn.setOnClickListener(v -> toggleLog());
        row2.addView(keep, lpWeight());
        row2.addView(space(dp(6)));
        row2.addView(techBtn, lpWeight());
        row2.addView(space(dp(6)));
        row2.addView(logBtn, lpWeight());
        card.addView(row2);

        // 统一开始 / 停止按钮（与 Windows 客户端一致：可随时手动开始或停止保护）
        LinearLayout row3 = new LinearLayout(this);
        row3.setOrientation(LinearLayout.HORIZONTAL);
        row3.setPadding(0, dp(8), 0, 0);
        Button pStart = makeButton("开始保护", GREEN, Color.WHITE);
        pStart.setOnClickListener(v -> startProtection());
        Button pStop = makeButton("停止保护", Color.parseColor("#475569"), Color.WHITE);
        pStop.setOnClickListener(v -> stopProtection());
        row3.addView(pStart, lpWeight());
        row3.addView(space(dp(8)));
        row3.addView(pStop, lpWeight());
        card.addView(row3);

        LinearLayout row4 = new LinearLayout(this);
        row4.setOrientation(LinearLayout.HORIZONTAL);
        row4.setPadding(0, dp(8), 0, 0);
        Button updBtn = makeButton("检查更新", Color.parseColor("#0E7490"), Color.WHITE);
        updBtn.setOnClickListener(v -> Updater.checkAndPrompt(this, false));
        row4.addView(updBtn, lpWeight());
        card.addView(row4);

        logView = new TextView(this);
        logView.setTextColor(TEXT); logView.setTextSize(11);
        logView.setTypeface(Typeface.MONOSPACE);
        logView.setBackground(box(FIELD, 10, BORDER));
        logView.setPadding(dp(10), dp(8), dp(10), dp(8));
        logView.setTextIsSelectable(true);
        logView.setText("就绪。");
        logView.setVisibility(View.GONE);
        LinearLayout.LayoutParams llp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        llp.topMargin = dp(12);
        root.addView(logView, llp);

        techView = new TextView(this);
        techView.setTextColor(Color.parseColor("#A5F3FC")); techView.setTextSize(10.5f);
        techView.setTypeface(Typeface.MONOSPACE);
        techView.setBackground(box(FIELD, 10, BORDER));
        techView.setPadding(dp(10), dp(8), dp(10), dp(8));
        techView.setTextIsSelectable(true);
        techView.setText("等待首次心跳…");
        techView.setVisibility(View.GONE);
        root.addView(techView, llp);

        setContentView(scroll);
        String savedScan = prefs.getString("scanLabel", "");
        if (!savedScan.isEmpty()) scanLabel.setText(savedScan);
    }

    private void toggleLog() {
        if (logView == null) return;
        logView.setVisibility(logView.getVisibility() == View.VISIBLE ? View.GONE : View.VISIBLE);
    }

    private void toggleTech() {
        if (techView == null) return;
        boolean show = techView.getVisibility() != View.VISIBLE;
        techView.setVisibility(show ? View.VISIBLE : View.GONE);
        if (show) refreshTechDetails();
    }

    /** 仅个人版：展示内部技术细节（设备码/设备档案/密钥/挑战签名/心跳响应/扫描明细）。 */
    private void refreshTechDetails() {
        if (techView == null || techView.getVisibility() != View.VISIBLE) return;
        StringBuilder sb = new StringBuilder();
        sb.append("── 技术细节（仅个人版展示） ──\n");
        sb.append("客户端: dedicated/1.0.0 · BedrockAC 个人版\n");
        sb.append("玩家名: ").append(prefs.getString("name", "")).append('\n');
        sb.append("面板: ").append(prefs.getString("host", presetHost)).append('\n');
        sb.append("服务: ").append(prefs.getBoolean("enabled", false) ? "运行中" : "未运行")
                .append(" · ").append(prefs.getString("status", "—")).append('\n');
        String mac = prefs.getString("dbgMac", "");
        sb.append("设备码: ").append(mac.isEmpty() ? "（等待首次心跳）" : mac);
        if (!mac.isEmpty()) sb.append("  (").append(mac.length()).append(" hex)");
        sb.append('\n');
        sb.append("设备档案: ").append(prefs.getString("dbgClass", "—"))
                .append(" · 平台 ").append(prefs.getString("dbgPlatform", "—"))
                .append(" · 扫描策略 ").append(prefs.getString("dbgPolicy", "—")).append('\n');
        sb.append("设备密钥: ").append(prefs.getString("dbgEnroll", "未注册"));
        String ds = prefs.getString("dbgSecret", "");
        if (!ds.isEmpty()) sb.append(" · ").append(ds);
        sb.append('\n');
        sb.append("最近心跳: ").append(prefs.getString("dbgAt", "—"))
                .append(" · HTTP ").append(prefs.getInt("dbgHttp", -1)).append('\n');
        sb.append("挑战: ").append(prefs.getString("dbgChallenge", "—")).append('\n');
        sb.append("签名(HMAC-SHA256): ").append(prefs.getString("dbgSig", "—")).append('\n');
        sb.append("签名串: ").append(prefs.getString("dbgSigMsg", "—")).append('\n');
        sb.append("响应: ").append(prefs.getString("dbgResp", "—")).append('\n');
        sb.append("本机扫描: ").append(prefs.getString("scanLabel", "尚未扫描")).append('\n');
        String detail = prefs.getString("scanDetail", "");
        if (!detail.isEmpty()) sb.append("扫描明细:\n").append(detail).append('\n');
        sb.append("接口: /api/client/enroll · challenge · heartbeat · offline\n");
        techView.setText(sb.toString());
    }

    private void buildUi(String defHost, String defKey) {
        ScrollView scroll = new ScrollView(this);
        scroll.setBackgroundColor(BG);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(dp(18), dp(18), dp(18), dp(18));
        scroll.addView(root);

        TextView title = new TextView(this);
        title.setText("BedrockAC 专用客户端");
        title.setTextColor(TEXT); title.setTextSize(22); title.setTypeface(Typeface.DEFAULT_BOLD);
        root.addView(title);
        TextView sub = new TextView(this);
        sub.setText("Android 版 · 进入服务器前请保持本客户端运行；未运行时服务器会提示「请运行反作弊客户端」");
        sub.setTextColor(MUTED); sub.setTextSize(12);
        sub.setPadding(0, dp(2), 0, dp(12));
        root.addView(sub);

        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setBackground(box(CARD, 12, BORDER));
        card.setPadding(dp(12), dp(10), dp(12), dp(10));
        root.addView(card);

        nameField = addField(card, "玩家名（游戏 ID）", prefs.getString("name", ""), InputType.TYPE_CLASS_TEXT, "与进入游戏使用的 Xbox 玩家名一致");
        hostField = addField(card, "服务器面板地址", prefs.getString("host", defHost), InputType.TYPE_TEXT_VARIATION_URI, "如 bans.example.com");
        keyField = addField(card, "客户端密钥", prefs.getString("clientKey", defKey), InputType.TYPE_TEXT_VARIATION_PASSWORD, "由服主随客户端发放（CLIENT_KEY）");

        LinearLayout row1 = new LinearLayout(this);
        row1.setOrientation(LinearLayout.HORIZONTAL);
        row1.setPadding(0, dp(8), 0, 0);
        Button start = makeButton("开始保护", GREEN, Color.WHITE);
        start.setOnClickListener(v -> startProtection());
        Button stop = makeButton("停止保护", Color.parseColor("#475569"), Color.WHITE);
        stop.setOnClickListener(v -> stopProtection());
        row1.addView(start, lpWeight());
        row1.addView(space(dp(8)));
        row1.addView(stop, lpWeight());
        card.addView(row1);

        LinearLayout row2 = new LinearLayout(this);
        row2.setOrientation(LinearLayout.HORIZONTAL);
        row2.setPadding(0, dp(8), 0, 0);
        Button scan = makeButton("立即扫描本机", BLUE, Color.WHITE);
        scan.setOnClickListener(v -> scanNow());
        Button launch = makeButton("启动 Minecraft", PURPLE, Color.WHITE);
        launch.setOnClickListener(v -> launchMinecraft());
        row2.addView(scan, lpWeight());
        row2.addView(space(dp(8)));
        row2.addView(launch, lpWeight());
        card.addView(row2);

        LinearLayout row3 = new LinearLayout(this);
        row3.setOrientation(LinearLayout.HORIZONTAL);
        row3.setPadding(0, dp(8), 0, 0);
        Button upd = makeButton("检查更新", Color.parseColor("#0E7490"), Color.WHITE);
        upd.setOnClickListener(v -> Updater.checkAndPrompt(this, false));
        row3.addView(upd, lpWeight());
        card.addView(row3);

        LinearLayout statusCard = new LinearLayout(this);
        statusCard.setOrientation(LinearLayout.VERTICAL);
        statusCard.setBackground(box(CARD, 12, BORDER));
        statusCard.setPadding(dp(12), dp(10), dp(12), dp(10));
        LinearLayout.LayoutParams slp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        slp.topMargin = dp(12);
        root.addView(statusCard, slp);
        statusLabel = new TextView(this);
        statusLabel.setTextColor(AMBER); statusLabel.setTextSize(15); statusLabel.setTypeface(Typeface.DEFAULT_BOLD);
        statusLabel.setText("未开始保护");
        statusCard.addView(statusLabel);
        scanLabel = new TextView(this);
        scanLabel.setTextColor(MUTED); scanLabel.setTextSize(12);
        scanLabel.setText("本机环境：尚未扫描");
        scanLabel.setPadding(0, dp(2), 0, 0);
        statusCard.addView(scanLabel);

        TextView logTitle = new TextView(this);
        logTitle.setText("运行日志 / 本机检测报告");
        logTitle.setTextColor(MUTED); logTitle.setTextSize(12); logTitle.setTypeface(Typeface.DEFAULT_BOLD);
        logTitle.setPadding(0, dp(12), 0, dp(4));
        root.addView(logTitle);
        logView = new TextView(this);
        logView.setTextColor(TEXT); logView.setTextSize(11);
        logView.setTypeface(Typeface.MONOSPACE);
        logView.setBackground(box(FIELD, 10, BORDER));
        logView.setPadding(dp(10), dp(8), dp(10), dp(8));
        logView.setTextIsSelectable(true);
        logView.setText("就绪。");
        root.addView(logView);

        setContentView(scroll);
        nameField.setText(prefs.getString("name", ""));
        hostField.setText(prefs.getString("host", defHost));
        keyField.setText(prefs.getString("clientKey", defKey));
        String savedScan = prefs.getString("scanLabel", "");
        if (!savedScan.isEmpty()) scanLabel.setText(savedScan);
    }

    private LinearLayout.LayoutParams lpWeight() {
        return new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
    }
    private View space(int px) { View v = new View(this); v.setLayoutParams(new LinearLayout.LayoutParams(px, 1)); return v; }

    private EditText addField(LinearLayout parent, String label, String value, int inputType, String hint) {
        TextView l = new TextView(this);
        l.setText(label); l.setTextColor(TEXT); l.setTextSize(12); l.setTypeface(Typeface.DEFAULT_BOLD);
        l.setPadding(0, dp(6), 0, dp(2));
        parent.addView(l);
        EditText e = new EditText(this);
        e.setHint(hint); e.setText(value); e.setTextColor(TEXT); e.setHintTextColor(MUTED);
        e.setTextSize(14); e.setSingleLine(true);
        e.setBackground(box(FIELD, 8, BORDER));
        e.setPadding(dp(10), dp(8), dp(10), dp(8));
        if (inputType == InputType.TYPE_TEXT_VARIATION_PASSWORD) {
            e.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        } else {
            e.setInputType(InputType.TYPE_CLASS_TEXT | (inputType == InputType.TYPE_TEXT_VARIATION_URI ? InputType.TYPE_TEXT_VARIATION_URI : 0));
        }
        parent.addView(e);
        return e;
    }

    private Button makeButton(String text, int color, int textColor) {
        Button b = new Button(this);
        b.setText(text); b.setTextColor(textColor); b.setTextSize(13);
        b.setTypeface(Typeface.DEFAULT_BOLD);
        b.setAllCaps(false);
        b.setBackground(box(color, 8, 0));
        b.setPadding(dp(10), dp(9), dp(10), dp(9));
        return b;
    }

    private String normHost(String raw) {
        String h = raw == null ? "" : raw.trim();
        if (h.isEmpty()) return "";
        if (!h.startsWith("http://") && !h.startsWith("https://")) h = "https://" + h;
        while (h.endsWith("/")) h = h.substring(0, h.length() - 1);
        return h;
    }

    private void log(String line) {
        if (logView == null) return;
        logView.append("\n[" + new java.text.SimpleDateFormat("HH:mm:ss", java.util.Locale.CHINA).format(new java.util.Date()) + "] " + line);
    }

    private void saveConfig() {
        SharedPreferences.Editor ed = prefs.edit();
        if (nameField != null) ed.putString("name", nameField.getText().toString().trim());
        if (hostField != null) ed.putString("host", normHost(hostField.getText().toString()));
        if (keyField != null) ed.putString("clientKey", keyField.getText().toString().trim());
        ed.apply();
    }

    private void startProtection() {
        String name = nameField != null ? nameField.getText().toString().trim() : prefs.getString("name", "");
        String host = hostField != null ? normHost(hostField.getText().toString()) : prefs.getString("host", presetHost);
        String key = keyField != null ? keyField.getText().toString().trim() : prefs.getString("clientKey", presetKey);
        if (name.isEmpty()) { statusLabel.setText("请先填写玩家名（游戏 ID）"); log("玩家名必填"); return; }
        if (host == null || host.isEmpty()) { statusLabel.setText("请先填写服务器面板地址"); log("面板地址必填"); return; }
        if (key == null || key.isEmpty()) { statusLabel.setText("请先填写客户端密钥"); log("客户端密钥为空"); return; }
        if (hostField != null) hostField.setText(host);
        saveConfig();
        prefs.edit().putBoolean("enabled", true).apply();
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, REQ_NOTIFY);
        }
        Intent i = new Intent(this, GuardService.class);
        i.setAction(GuardService.ACTION_START);
        i.putExtra("name", name); i.putExtra("host", host); i.putExtra("clientKey", key);
        if (Build.VERSION.SDK_INT >= 26) startForegroundService(i); else startService(i);
        statusLabel.setText("保护中 · 正在连接服务器…"); statusLabel.setTextColor(AMBER);
        log("开始保护：玩家=" + name + " 面板=" + host);
        lastLoggedStatus = "";
        ui.postDelayed(this::maybePromptSetup, 400);
    }

    private void stopProtection() {
        prefs.edit().putBoolean("enabled", false).apply();
        Intent i = new Intent(this, GuardService.class);
        i.setAction(GuardService.ACTION_STOP);
        startService(i);
        statusLabel.setText("已停止保护 · 服务器将在数秒内要求下线；点击「开始保护」可重新开启");
        statusLabel.setTextColor(AMBER);
        log("已停止保护（已发送 offline）");
    }

    private void keepAliveSetup() {
        try {
            PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
            if (pm != null && !pm.isIgnoringBatteryOptimizations(getPackageName())) {
                startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getPackageName())));
                return;
            }
        } catch (Exception ignored) { }
        try {
            startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName())));
        } catch (Exception e) { log("打开系统设置失败"); }
    }

    private void maybePromptSetup() {
        if (!Settings.canDrawOverlays(this) && !prefs.getBoolean("askedOverlay", false)
                && (personal || prefs.getBoolean("enabled", false))) {
            prefs.edit().putBoolean("askedOverlay", true).apply();
            new AlertDialog.Builder(this)
                    .setTitle("开启悬浮窗状态")
                    .setMessage("在桌面/游戏上方显示一个小状态条（保护中 / 连接中 / 异常），可拖动、点按返回本应用。之后可在系统设置随时关闭。")
                    .setPositiveButton("去开启", (d, w) -> {
                        try { startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + getPackageName()))); }
                        catch (Exception ignored) { }
                    })
                    .setNegativeButton("稍后", null)
                    .show();
            return;
        }
        if (!personal) return;
        PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
        if (pm != null && !pm.isIgnoringBatteryOptimizations(getPackageName()) && !prefs.getBoolean("askedBattery", false)) {
            prefs.edit().putBoolean("askedBattery", true).apply();
            new AlertDialog.Builder(this)
                    .setTitle("防止后台被杀")
                    .setMessage("允许本应用忽略电池优化，让保护在后台更稳定地保持在线（不会明显增加耗电）。")
                    .setPositiveButton("去设置", (d, w) -> keepAliveSetup())
                    .setNegativeButton("稍后", null)
                    .show();
        }
    }

    private void scanNow() {
        scanLabel.setText("本机环境：扫描中…");
        Thread t = new Thread(() -> {
            try {
                BedrockAcClient.install(getApplicationContext());
                Report r = BedrockAcClient.scan();
                StringBuilder rules = new StringBuilder();
                for (Report.Evidence e : r.evidence()) {
                    if (rules.length() > 0) rules.append(',');
                    if (rules.length() < 200) rules.append(e.rule);
                }
                String label = "本机环境：score=" + r.score() + " · level=" + r.level() + " · 命中 " + r.evidence().size() + " 项";
                StringBuilder detail = new StringBuilder();
                for (Report.Evidence e : r.evidence()) {
                    detail.append("  ").append(e.rule).append(" (+").append(e.weight).append(") ")
                            .append(e.detail == null ? "" : e.detail).append('\n');
                }
                prefs.edit().putString("scanLabel", label).putInt("scanScore", r.score())
                        .putString("scanLevel", r.level()).putString("scanRules", rules.toString())
                        .putString("scanDetail", detail.toString().trim()).apply();
                runOnUiThread(() -> {
                    scanLabel.setText(label);
                    log("—— 本机检测报告 ——");
                    for (String line : r.summary().split("\\R")) log("  " + line);
                });
            } catch (Throwable ex) {
                runOnUiThread(() -> { scanLabel.setText("本机环境：扫描失败"); log("本机扫描失败：" + ex.getMessage()); });
            }
        }, "bedrockac-scan");
        t.setDaemon(true); t.start();
    }

    private void launchMinecraft() {
        String[] pkgs = {"com.mojang.minecraftpe", "com.netease.mc", "com.netease.x19"};
        for (String p : pkgs) {
            Intent i = getPackageManager().getLaunchIntentForPackage(p);
            if (i != null) {
                try { i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); startActivity(i); log("已启动 Minecraft：" + p); return; }
                catch (Exception e) { log("启动失败：" + p + " " + e.getMessage()); }
            }
        }
        log("未找到 Minecraft 基岩版应用（请先安装国际版/网易版基岩版）");
    }

    private void fetchAnnounce() {
        if (announceFetching || System.currentTimeMillis() - lastAnnounceFetch < 10000) return;
        announceFetching = true;
        lastAnnounceFetch = System.currentTimeMillis();
        final String host = normHost(prefs.getString("host", presetHost));
        if (host.isEmpty()) { announceFetching = false; return; }
        new Thread(() -> {
            HttpURLConnection c = null;
            try {
                c = (HttpURLConnection) new URL(host + "/api/public/announce").openConnection();
                c.setConnectTimeout(6000); c.setReadTimeout(8000);
                c.setRequestProperty("User-Agent", "BedrockAC-Client");
                if (c.getResponseCode() == 200) {
                    StringBuilder sb = new StringBuilder();
                    try (BufferedReader br = new BufferedReader(new InputStreamReader(c.getInputStream(), "UTF-8"))) {
                        String ln; while ((ln = br.readLine()) != null && sb.length() < 8000) sb.append(ln);
                    }
                    JSONObject an = new JSONObject(sb.toString()).optJSONObject("announce");
                    if (an != null && !an.optString("id", "").isEmpty()) {
                        prefs.edit().putString("announceId", an.optString("id", ""))
                                .putString("announceTitle", an.optString("title", ""))
                                .putString("announceContent", an.optString("content", ""))
                                .putString("announceLevel", an.optString("level", "info")).apply();
                        ui.post(this::checkAnnouncement);
                    }
                }
            } catch (Exception ignored) { } finally { if (c != null) c.disconnect(); announceFetching = false; }
        }, "bedrockac-announce").start();
    }

    private void checkAnnouncement() {
        String id = prefs.getString("announceId", "");
        if (id.isEmpty() || id.equals(prefs.getString("announceShown", ""))) return;
        prefs.edit().putString("announceShown", id).apply();
        String title = prefs.getString("announceTitle", "");
        String content = prefs.getString("announceContent", "");
        String level = prefs.getString("announceLevel", "info");
        String tag = "urgent".equals(level) ? "【紧急】" : ("important".equals(level) ? "【重要】" : "");
        try {
            new AlertDialog.Builder(this)
                    .setTitle(tag + "公告 · " + title)
                    .setMessage(content)
                    .setPositiveButton("知道了", null)
                    .show();
        } catch (Exception ignored) { }
    }

    private void updateStatus() {
        String st = prefs.getString("status", "");
        if (!st.isEmpty() && !st.equals(lastLoggedStatus)) {
            lastLoggedStatus = st;
            statusLabel.setText(st);
            boolean ok = st.contains("已确认");
            boolean bad = st.contains("401") || st.contains("403") || st.contains("未启用");
            statusLabel.setTextColor(ok ? GREEN : (bad ? RED : AMBER));
            log(st);
            if (personal && autoLaunch && ok && !autoLaunched) {
                autoLaunched = true;
                launchMinecraft();
            }
        }
    }

    @Override protected void onResume() {
        super.onResume();
        resumed = true;
        updateStatus();
        ui.post(statusTicker);
        if (personal && autoStart && !startedThisSession && nameField != null) {
            startedThisSession = true;
            ui.postDelayed(this::startProtection, 350);
            if (autoLaunch) {
                ui.postDelayed(() -> {
                    if (!autoLaunched) { autoLaunched = true; launchMinecraft(); }
                }, 4500);
            }
        }
        if (prefs.getBoolean("upd_pending", false) && Build.VERSION.SDK_INT >= 26 && getPackageManager().canRequestPackageInstalls()) {
            Updater.startDownload(this);
        }
        // 自动更新：所有版本（公开 / 服务器 / 个人）每次启动自动检查一次；发现新版直接下载并调起系统安装
        if (!updateCheckedThisSession) {
            updateCheckedThisSession = true;
            ui.postDelayed(() -> { if (!isFinishing()) Updater.checkAndPrompt(this, true); }, 1800);
        }
        if (prefs.getBoolean("enabled", false)) {
            Intent r = new Intent(this, GuardService.class);
            r.setAction(GuardService.ACTION_REFRESH);
            startService(r);
        }
        fetchAnnounce();
        checkAnnouncement();
        maybePromptSetup();
        refreshTechDetails();
    }
    @Override protected void onPause() {
        resumed = false;
        ui.removeCallbacks(statusTicker);
        if (personal && nameField != null) prefs.edit().putString("name", nameField.getText().toString().trim()).apply();
        super.onPause();
    }
    private final Runnable statusTicker = new Runnable() {
        @Override public void run() {
            if (!resumed) return;
            updateStatus();
            if (System.currentTimeMillis() - lastAnnounceFetch > 30000) fetchAnnounce();
            checkAnnouncement();
            refreshTechDetails();
            ui.postDelayed(this, 1000);
        }
    };
}
