package com.bedrock.ac.client;

import com.bedrock.ac.AcConfig;
import com.bedrock.ac.Report;
import com.bedrock.ac.SecretBox;
import com.bedrock.ac.SelfGuard;

import javax.swing.*;
import javax.swing.border.EmptyBorder;
import java.awt.*;
import java.awt.event.WindowAdapter;
import java.awt.event.WindowEvent;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Properties;
import java.util.Set;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

/**
 * BedrockAC 专用客户端（Windows / macOS / Linux 桌面图形界面，纯 JDK，无第三方依赖）。
 *
 * <p>作用：
 * <ol>
 *   <li>运行本机反作弊环境检测（复用 {@link DesktopClientPlugin#scan()} 的 21+ 条规则）；</li>
 *   <li>向面板 Worker 发送在线心跳（/api/client/heartbeat，5 分钟一次，TTL 8 分钟）；</li>
 *   <li>BDS 桥轮询 /api/clients 判断玩家是否运行专用客户端：未运行进服会提示「请运行反作弊客户端」，
 *       运行后自动写入握手标记 acHandshake 并启用平台门控；</li>
 *   <li>一键启动本机 Minecraft 基岩版（可选填游戏路径）。</li>
 * </ol>
 *
 * <p>用法：直接双击同目录「启动反作弊客户端.bat」，或 {@code java -jar BedrockAC-Client.jar}。
 * 配置保存在同目录 client.properties。自检：{@code java -jar BedrockAC-Client.jar --selftest}。
 */
public final class DedicatedClient extends JFrame {

    private static final String APP_NAME = "BedrockAC 专用客户端";
    private static final String VERSION = "1.0.10";

    private static final Color BG = new Color(15, 23, 42);
    private static final Color CARD = new Color(22, 31, 49);
    private static final Color FIELD = new Color(15, 23, 42);
    private static final Color BORDER = new Color(57, 72, 99);
    private static final Color TEXT = new Color(226, 232, 240);
    private static final Color MUTED = new Color(148, 163, 184);
    private static final Color GREEN = new Color(34, 197, 94);
    private static final Color BLUE = new Color(59, 130, 246);
    private static final Color RED = new Color(248, 113, 113);
    private static final Color AMBER = new Color(251, 191, 36);

    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(8)).build();
    private final Path configPath = resolveConfigPath();

    private static Path resolveConfigPath() {
        try {
            String appPath = System.getProperty("jpackage.app-path");
            if (appPath != null && !appPath.isBlank()) {
                Path dir = Paths.get(appPath).toAbsolutePath().getParent();
                if (dir != null) {
                    Path direct = dir.resolve("client.properties");
                    if (Files.isRegularFile(direct)) return direct;
                    Path inApp = dir.resolve("app").resolve("client.properties");
                    if (Files.isRegularFile(inApp)) return inApp;
                    return direct;
                }
            }
        } catch (Throwable ignored) { }
        return Paths.get(System.getProperty("user.dir", ".")).resolve("client.properties");
    }

    private final JTextField nameField = new JTextField();
    private final JTextField hostField = new JTextField();
    private final JPasswordField keyField = new JPasswordField();
    private final JTextField gamePathField = new JTextField();
    private final JTextArea logArea = new JTextArea();
    private final JLabel statusLabel = new JLabel("未开始保护");
    private final JLabel subLabel = new JLabel("进入服务器前请先点击「开始保护」；未运行本客户端时服务器会提示「请运行反作弊客户端」。");
    private final JLabel scanLabel = new JLabel("本机环境：尚未扫描");

    private final JButton startBtn = new JButton("开始保护");
    private final JButton stopBtn = new JButton("停止保护");
    private final JButton scanBtn = new JButton("立即扫描本机");
    private final JButton launchBtn = new JButton("启动 Minecraft");
    private final JButton browseBtn = new JButton("选择游戏…");
    private final JButton saveBtn = new JButton("保存配置");
    private final JButton updateBtn = new JButton("检查更新");

    private ScheduledExecutorService executor;
    private volatile boolean protecting = false;
    private volatile boolean heartbeatBusy = false;
    private volatile boolean heartbeatLastOk = false;
    private volatile long lastHeartbeatOk = 0;
    private volatile Report lastReport;
    private volatile boolean closing = false;
    private volatile boolean connectSuccessNotified = false;
    private String deviceSecret = "";

    public DedicatedClient() {
        super(APP_NAME + " v" + VERSION);
        setDefaultCloseOperation(WindowConstants.DO_NOTHING_ON_CLOSE);
        setMinimumSize(new Dimension(780, 590));
        setPreferredSize(new Dimension(860, 640));
        buildUi();
        loadConfig();
        startAnnouncePoller();
        pack();
        setLocationRelativeTo(null);
        addWindowListener(new WindowAdapter() {
            @Override public void windowClosing(WindowEvent e) {
                closing = true;
                stopProtection(true);
                dispose();
                System.exit(0);
            }
        });
    }

    // ─────────────────────────────────────────────────────────── UI

    private static Font uiFont(int style, int size) {
        String[] prefer = {"PingFang SC", "Microsoft YaHei UI", "Microsoft YaHei", "Segoe UI", "Noto Sans CJK SC"};
        Set<String> avail = new HashSet<>(Arrays.asList(
                GraphicsEnvironment.getLocalGraphicsEnvironment().getAvailableFontFamilyNames()));
        String pick = Font.SANS_SERIF;
        for (String f : prefer) { if (avail.contains(f)) { pick = f; break; } }
        return new Font(pick, style, size);
    }

    private void buildUi() {
        JPanel root = new JPanel(new BorderLayout(0, 14));
        root.setBackground(BG);
        root.setBorder(new EmptyBorder(20, 22, 18, 22));
        setContentPane(root);

        // 顶部标题
        JPanel header = new JPanel(new BorderLayout(0, 4));
        header.setOpaque(false);
        JLabel title = new JLabel(APP_NAME);
        title.setForeground(TEXT);
        title.setFont(uiFont(Font.BOLD, 24));
        JLabel ver = new JLabel("v" + VERSION + " · 服务端反作弊握手 / 本机环境检测 / 一键启动基岩版");
        ver.setForeground(MUTED);
        ver.setFont(uiFont(Font.PLAIN, 12));
        header.add(title, BorderLayout.NORTH);
        header.add(ver, BorderLayout.SOUTH);
        root.add(header, BorderLayout.NORTH);

        // 中部表单 + 状态 + 日志
        JPanel center = new JPanel(new BorderLayout(0, 12));
        center.setOpaque(false);

        JPanel form = cardPanel(new GridBagLayout());
        GridBagConstraints gc = new GridBagConstraints();
        gc.insets = new Insets(5, 6, 5, 6);
        gc.anchor = GridBagConstraints.WEST;
        addRow(form, gc, 0, "玩家名（游戏 ID）", nameField, "与进入服务器使用的 Xbox 玩家名一致");
        addRow(form, gc, 1, "服务器面板地址", hostField, "如 bans.example.com（也可带 https://）");
        addRow(form, gc, 2, "客户端密钥", keyField, "由服主随客户端发放的 CLIENT_KEY（不是管理员密钥）");
        addRowWithBrowse(form, gc, 3, "Minecraft 路径", gamePathField, browseBtn, "留空时 Windows 自动尝试启动商店版 Minecraft");
        center.add(form, BorderLayout.NORTH);

        // 按钮栏
        JPanel actions = new JPanel(new FlowLayout(FlowLayout.LEFT, 8, 0));
        actions.setOpaque(false);
        styleButton(startBtn, GREEN, new Color(16, 78, 44));
        styleButton(stopBtn, new Color(71, 85, 105), new Color(51, 65, 85));
        styleButton(scanBtn, BLUE, new Color(30, 64, 175));
        styleButton(launchBtn, new Color(124, 58, 237), new Color(76, 29, 149));
        styleButton(browseBtn, new Color(71, 85, 105), new Color(51, 65, 85));
        styleButton(saveBtn, new Color(71, 85, 105), new Color(51, 65, 85));
        styleButton(updateBtn, new Color(14, 116, 144), new Color(8, 51, 68));
        startBtn.addActionListener(e -> startProtection());
        stopBtn.addActionListener(e -> stopProtection(true));
        scanBtn.addActionListener(e -> { scanNowAsync(true); });
        launchBtn.addActionListener(e -> launchMinecraft());
        browseBtn.addActionListener(e -> chooseGame());
        saveBtn.addActionListener(e -> { if (saveConfig()) log("配置已保存：" + configPath.toAbsolutePath()); });
        updateBtn.addActionListener(e -> checkUpdateAsync(true));
        actions.add(startBtn); actions.add(stopBtn); actions.add(scanBtn); actions.add(launchBtn); actions.add(browseBtn); actions.add(saveBtn); actions.add(updateBtn);

        JPanel statusCard = cardPanel(new BorderLayout(8, 4));
        statusCard.setBorder(new EmptyBorder(10, 14, 10, 14));
        statusLabel.setForeground(AMBER);
        statusLabel.setFont(uiFont(Font.BOLD, 15));
        scanLabel.setForeground(MUTED);
        scanLabel.setFont(uiFont(Font.PLAIN, 12));
        subLabel.setForeground(MUTED);
        subLabel.setFont(uiFont(Font.PLAIN, 12));
        JPanel statusTexts = new JPanel(new GridLayout(3, 1, 0, 2));
        statusTexts.setOpaque(false);
        statusTexts.add(statusLabel); statusTexts.add(scanLabel); statusTexts.add(subLabel);
        statusCard.add(statusTexts, BorderLayout.CENTER);

        JPanel mid = new JPanel(new BorderLayout(0, 10));
        mid.setOpaque(false);
        mid.add(actions, BorderLayout.NORTH);
        mid.add(statusCard, BorderLayout.SOUTH);
        center.add(mid, BorderLayout.CENTER);
        root.add(center, BorderLayout.CENTER);

        // 日志
        logArea.setEditable(false);
        logArea.setForeground(TEXT);
        logArea.setBackground(FIELD);
        logArea.setCaretColor(TEXT);
        logArea.setFont(new Font(Font.MONOSPACED, Font.PLAIN, 12));
        logArea.setLineWrap(true);
        logArea.setWrapStyleWord(true);
        logArea.setSelectionColor(new Color(51, 65, 85));
        logArea.setSelectedTextColor(TEXT);
        JScrollPane scroll = new JScrollPane(logArea);
        scroll.setBorder(BorderFactory.createLineBorder(BORDER));
        scroll.getViewport().setBackground(FIELD);
        scroll.setBackground(FIELD);
        scroll.setPreferredSize(new Dimension(760, 190));
        JPanel logWrap = new JPanel(new BorderLayout(0, 6));
        logWrap.setOpaque(false);
        JLabel logTitle = new JLabel("运行日志 / 本机检测报告");
        logTitle.setForeground(MUTED);
        logTitle.setFont(uiFont(Font.BOLD, 12));
        logWrap.add(logTitle, BorderLayout.NORTH);
        logWrap.add(scroll, BorderLayout.CENTER);
        root.add(logWrap, BorderLayout.SOUTH);

        applyFieldStyle(nameField); applyFieldStyle(hostField); applyFieldStyle(keyField); applyFieldStyle(gamePathField);
        nameField.setToolTipText("与进入 Minecraft 基岩版的玩家名完全一致（区分大小写不敏感）");
        hostField.setToolTipText("面板 Worker 域名，默认使用配置中的地址");
        keyField.setToolTipText("专用客户端密钥（CLIENT_KEY），不是面板 ADMIN_KEY");
    }

    private JPanel cardPanel(LayoutManager lm) {
        JPanel p = new JPanel(lm);
        p.setBackground(CARD);
        p.setBorder(BorderFactory.createCompoundBorder(
                BorderFactory.createLineBorder(BORDER, 1, true), new EmptyBorder(14, 14, 14, 14)));
        return p;
    }

    private void applyFieldStyle(JTextField f) {
        f.setBackground(FIELD);
        f.setForeground(TEXT);
        f.setCaretColor(TEXT);
        f.setSelectionColor(new Color(51, 65, 85));
        f.setSelectedTextColor(TEXT);
        f.setFont(uiFont(Font.PLAIN, 13));
        f.setBorder(BorderFactory.createCompoundBorder(
                BorderFactory.createLineBorder(BORDER), new EmptyBorder(5, 8, 5, 8)));
    }

    private void styleButton(JButton b, Color bg, Color pressed) {
        b.setUI(new javax.swing.plaf.basic.BasicButtonUI());
        b.setBackground(bg);
        b.setForeground(Color.WHITE);
        b.setFocusPainted(false);
        b.setBorder(new EmptyBorder(7, 13, 7, 13));
        b.setFont(uiFont(Font.BOLD, 13));
        b.setOpaque(true);
        b.setBorderPainted(false);
        b.getModel().addChangeListener(e -> {
            if (!b.isEnabled()) { b.setBackground(new Color(55, 65, 81)); return; }
            b.setBackground(b.getModel().isPressed() ? pressed : bg);
        });
    }

    private void addRow(JPanel form, GridBagConstraints gc, int row, String label, JTextField field, String hint) {
        gc.gridx = 0; gc.gridy = row; gc.weightx = 0; gc.fill = GridBagConstraints.NONE;
        JLabel l = new JLabel(label); l.setForeground(TEXT); l.setFont(uiFont(Font.BOLD, 13));
        l.setPreferredSize(new Dimension(142, 28));
        form.add(l, gc);
        gc.gridx = 1; gc.weightx = 1; gc.fill = GridBagConstraints.HORIZONTAL;
        form.add(field, gc);
        gc.gridx = 2; gc.weightx = 0; gc.fill = GridBagConstraints.NONE;
        JLabel h = new JLabel(hint); h.setForeground(MUTED); h.setFont(uiFont(Font.PLAIN, 11));
        h.setPreferredSize(new Dimension(260, 28));
        form.add(h, gc);
    }

    private void addRowWithBrowse(JPanel form, GridBagConstraints gc, int row, String label, JTextField field, JButton browse, String hint) {
        gc.gridx = 0; gc.gridy = row; gc.weightx = 0; gc.fill = GridBagConstraints.NONE;
        JLabel l = new JLabel(label); l.setForeground(TEXT); l.setFont(uiFont(Font.BOLD, 13));
        l.setPreferredSize(new Dimension(142, 28));
        form.add(l, gc);
        gc.gridx = 1; gc.weightx = 1; gc.fill = GridBagConstraints.HORIZONTAL;
        JPanel rowPanel = new JPanel(new BorderLayout(6, 0));
        rowPanel.setOpaque(false);
        rowPanel.add(field, BorderLayout.CENTER);
        styleButton(browse, new Color(71, 85, 105), new Color(51, 65, 85));
        browse.setFont(uiFont(Font.BOLD, 12));
        browse.setBorder(new EmptyBorder(5, 10, 5, 10));
        rowPanel.add(browse, BorderLayout.EAST);
        form.add(rowPanel, gc);
        gc.gridx = 2; gc.weightx = 0; gc.fill = GridBagConstraints.NONE;
        JLabel h = new JLabel(hint); h.setForeground(MUTED); h.setFont(uiFont(Font.PLAIN, 11));
        h.setPreferredSize(new Dimension(260, 28));
        form.add(h, gc);
    }

    // ─────────────────────────────────────────────────────────── 配置

    private static boolean autoUpdateAllowed = true; // 更新失败恢复旧版后用 --no-auto-update 打开，避免反复自动更新死循环
    private volatile String lastAnnounceId = "";
    private volatile String channel = "";

    /** 公告：直连 Worker /api/public/announce（不依赖游戏服务器），新公告弹窗提示。 */
    private void startAnnouncePoller() {
        Thread t = new Thread(() -> {
            try { Thread.sleep(1500); } catch (InterruptedException e) { return; }
            try { checkUpdateAsync(false); } catch (Throwable ignored) { }
            while (true) {
                try { pollAnnounce(); } catch (Throwable ignored) { }
                try { Thread.sleep(60000); } catch (InterruptedException e) { return; }
            }
        }, "bedrockac-announce");
        t.setDaemon(true);
        t.start();
    }

    private String effectiveChannel() {
        if ("personal".equals(channel) || "server".equals(channel) || "public".equals(channel)) return channel;
        String host = normalizeHost(hostField.getText().trim());
        String key = new String(keyField.getPassword()).trim();
        String nm = nameField.getText().trim();
        if (key.isEmpty() || key.startsWith("YOUR_") || host.contains("bans.example.com")) return "public";
        return nm.isEmpty() ? "server" : "personal";
    }

    /** 当前运行的 jar 文件路径（仅从 jar 运行时可用；开发目录运行时返回 null）。 */
    private static Path selfJarPath() {
        try {
            java.net.URI u = DedicatedClient.class.getProtectionDomain().getCodeSource().getLocation().toURI();
            Path p = Paths.get(u);
            if (Files.isRegularFile(p) && p.getFileName().toString().toLowerCase(Locale.ROOT).endsWith(".jar")) return p.toAbsolutePath();
        } catch (Exception ignored) { }
        return null;
    }

    /** 发现新版本：自动创建独立更新进程（ClientUpdater）下载并安装新版；旧客户端先下线并退出释放文件锁。 */
    private void beginSelfUpdate(String latest, boolean manual) {
        if (!manual && !autoUpdateAllowed) {
            log("发现新版本 " + latest + "（跳过自动更新，可手动点「检查更新」）");
            return;
        }
        Path jar = selfJarPath();
        if (jar == null) {
            if (manual) JOptionPane.showMessageDialog(this, "发现新版本 " + latest + "（当前 " + VERSION + "）\n请从服主处获取最新客户端。", "检查更新", JOptionPane.INFORMATION_MESSAGE);
            return;
        }
        String host = normalizeHost(hostField.getText().trim());
        if (host.isEmpty()) { log("更新失败：服务器面板地址为空"); return; }
        String channel = effectiveChannel();
        String key = new String(keyField.getPassword()).trim();
        log("启动独立更新进程：下载新版 v" + latest + " → 旧版改名备份 → 安装新版 → 删除旧版备份 → 自动重启");
        setStatus("正在通过更新进程更新到 v" + latest + "…", AMBER);
        try {
            saveConfig();
            stopProtection(true); // 先发下线并停止保护
            boolean win = System.getProperty("os.name", "").toLowerCase(Locale.ROOT).contains("win");
            Path exe = Paths.get(System.getProperty("java.home"), "bin", win ? "javaw.exe" : "java");
            if (!Files.isExecutable(exe)) exe = Paths.get(System.getProperty("java.home"), "bin", "java");
            List<String> cmd = new ArrayList<>();
            cmd.add(exe.toString());
            cmd.add("-cp"); cmd.add(jar.toString());
            cmd.add("com.bedrock.ac.client.ClientUpdater");
            cmd.add(String.valueOf(ProcessHandle.current().pid()));
            cmd.add(jar.toString());
            cmd.add(host);
            cmd.add(channel);
            cmd.add(key == null ? "" : key);
            cmd.add(latest);
            ProcessBuilder pb = new ProcessBuilder(cmd);
            if (jar.getParent() != null) pb.directory(jar.getParent().toFile());
            pb.redirectOutput(ProcessBuilder.Redirect.DISCARD);
            pb.redirectError(ProcessBuilder.Redirect.DISCARD);
            pb.start();
            // 给下线请求一点时间发出，然后关闭旧客户端让更新进程接手
            Thread t = new Thread(() -> {
                try { Thread.sleep(900); } catch (InterruptedException ignored) { }
                closing = true;
                SwingUtilities.invokeLater(() -> {
                    dispose();
                    System.exit(0);
                });
            }, "bedrockac-selfupdate-exit");
            t.setDaemon(true);
            t.start();
        } catch (Exception e) {
            String em = e.getMessage();
            if (em == null || em.trim().isEmpty()) em = e.getClass().getSimpleName();
            log("启动更新进程失败：" + em);
            if (manual) JOptionPane.showMessageDialog(this, "启动更新进程失败：" + em + "\n请从服主处获取最新客户端。", "检查更新", JOptionPane.WARNING_MESSAGE);
        }
    }

    /** 检查更新：询问 Worker 桌面端版本元数据（不依赖游戏服务器）。 */
    private void checkUpdateAsync(boolean manual) {
        Thread t = new Thread(() -> {
            try {
                String host = normalizeHost(hostField.getText().trim());
                if (host.isEmpty() || host.contains("bans.example.com")) {
                    if (manual) SwingUtilities.invokeLater(() -> {
                        log("检查更新：请先填写服务器面板地址（当前为示例地址 bans.example.com）");
                        try { JOptionPane.showMessageDialog(this, "请先填写服务器面板地址（当前为示例地址 bans.example.com）\n服务器版 / 个人版已预置地址，公开版需向服主获取地址与客户端密钥。", "检查更新", JOptionPane.INFORMATION_MESSAGE); } catch (Throwable ignored) { }
                    });
                    return;
                }
                HttpRequest req = HttpRequest.newBuilder(URI.create(host + "/api/public/client/version?platform=jar&channel=" + effectiveChannel()))
                        .timeout(Duration.ofSeconds(8)).GET().build();
                HttpResponse<String> res = http.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
                String body = res.body() == null ? "" : res.body();
                String latest = jsonStr(body, "version");
                String notes = jsonStr(body, "notes");
                boolean has = !latest.isEmpty() && latest.compareTo(VERSION) > 0;
                SwingUtilities.invokeLater(() -> {
                    try {
                        if (has) {
                            log("发现新版本 " + latest + "（当前 " + VERSION + "）：" + notes);
                            beginSelfUpdate(latest, manual);
                        } else if (manual) {
                            log("检查更新：当前已是最新版本 " + VERSION);
                            JOptionPane.showMessageDialog(this, "当前已是最新版本 v" + VERSION, "检查更新", JOptionPane.INFORMATION_MESSAGE);
                        }
                    } catch (Throwable ignored) { }
                });
            } catch (Exception e) {
                String em = e.getMessage();
                if (em == null || em.trim().isEmpty()) em = e.getClass().getSimpleName();
                final String ems = em;
                if (manual) SwingUtilities.invokeLater(() -> {
                    log("检查更新失败：" + ems);
                    try { JOptionPane.showMessageDialog(this, "检查更新失败：" + ems + "\n请检查服务器面板地址 / 网络连接", "检查更新", JOptionPane.WARNING_MESSAGE); } catch (Throwable ignored) { }
                });
            }
        }, "bedrockac-update");
        t.setDaemon(true);
        t.start();
    }

    private void pollAnnounce() throws Exception {
        String host = normalizeHost(hostField.getText().trim());
        if (host.isEmpty()) return;
        HttpRequest req = HttpRequest.newBuilder(URI.create(host + "/api/public/announce"))
                .timeout(Duration.ofSeconds(8)).GET().build();
        HttpResponse<String> res = http.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        if (res.statusCode() != 200 || res.body() == null) return;
        String body = res.body();
        if (!body.contains("\"announce\":{") && !body.contains("\"announce\": {")) return;
        String id = jsonStr(body, "id");
        if (id.isEmpty() || id.equals(lastAnnounceId)) return;
        lastAnnounceId = id;
        String title = jsonStr(body, "title").replace("\\n", "\n");
        String content = jsonStr(body, "content").replace("\\n", "\n");
        String level = jsonStr(body, "level");
        String tag = "urgent".equals(level) ? "【紧急】" : ("important".equals(level) ? "【重要】" : "");
        log("收到新公告：" + title);
        SwingUtilities.invokeLater(() -> {
            try {
                JOptionPane.showMessageDialog(this, content, tag + "公告 · " + title, JOptionPane.INFORMATION_MESSAGE);
            } catch (Throwable ignored) { }
        });
    }

    private void loadConfig() {
        Properties p = new Properties();
        if (Files.isRegularFile(configPath)) {
            try (InputStream in = Files.newInputStream(configPath)) { p.load(in); }
            catch (Exception e) { log("读取配置失败：" + e.getMessage()); }
        }
        nameField.setText(p.getProperty("name", "").trim());
        hostField.setText(p.getProperty("host", "bans.example.com").trim());
        keyField.setText(p.getProperty("clientKey", "").trim());
        gamePathField.setText(p.getProperty("minecraftPath", "").trim());
        // 设备凭据静态保护：加密存储（v1: AES-GCM，绑定本机机器码）；兼容旧版明文并自动迁移
        String sealed = p.getProperty("deviceSecretEnc", "").trim();
        String plain = p.getProperty("deviceSecret", "").trim();
        if (SecretBox.isSealed(sealed)) {
            String dec = SecretBox.decrypt(sealed, MachineCode.code());
            if (dec != null) {
                deviceSecret = dec;
            } else {
                deviceSecret = "";
                log("本地设备凭据校验失败（配置文件可能被复制到其他设备或被改动），将重新注册设备");
            }
        } else {
            deviceSecret = plain;
        }
        channel = p.getProperty("channel", "").trim().toLowerCase();
    }

    private boolean saveConfig() {
        try {
            Properties p = new Properties();
            p.setProperty("name", nameField.getText().trim());
            p.setProperty("host", normalizeHost(hostField.getText().trim()));
            p.setProperty("clientKey", new String(keyField.getPassword()).trim());
            p.setProperty("minecraftPath", gamePathField.getText().trim());
            if (!deviceSecret.isEmpty()) {
                String sealed = SecretBox.encrypt(deviceSecret, MachineCode.code());
                if (!sealed.isEmpty()) p.setProperty("deviceSecretEnc", sealed);
                else p.setProperty("deviceSecret", deviceSecret);
            }
            p.setProperty("heartbeatSeconds", "300");
            try (OutputStream out = Files.newOutputStream(configPath)) {
                p.store(out, "BedrockAC dedicated client config");
            }
            return true;
        } catch (Exception e) {
            log("保存配置失败：" + e.getMessage());
            return false;
        }
    }

    private static String normalizeHost(String raw) {
        String h = raw == null ? "" : raw.trim();
        if (h.isEmpty()) return "";
        if (!h.startsWith("http://") && !h.startsWith("https://")) h = "https://" + h;
        while (h.endsWith("/")) h = h.substring(0, h.length() - 1);
        // 中文等国际化域名（如 bans.李海晶.top）：HttpClient 的 URI 只接受 ASCII，先转 Punycode（IDN.toASCII）
        try {
            int schemeEnd = h.indexOf("://");
            if (schemeEnd > 0) {
                String scheme = h.substring(0, schemeEnd + 3);
                String rest = h.substring(schemeEnd + 3);
                int slash = rest.indexOf('/');
                String authority = slash >= 0 ? rest.substring(0, slash) : rest;
                String tail = slash >= 0 ? rest.substring(slash) : "";
                String hostPart = authority, portPart = "";
                int colon = authority.lastIndexOf(':');
                if (colon > 0 && authority.indexOf(']') < colon) {
                    hostPart = authority.substring(0, colon);
                    portPart = authority.substring(colon);
                }
                boolean nonAscii = false;
                for (int i = 0; i < hostPart.length(); i++) if (hostPart.charAt(i) > 127) { nonAscii = true; break; }
                if (nonAscii) hostPart = java.net.IDN.toASCII(hostPart);
                h = scheme + hostPart + portPart + tail;
            }
        } catch (Exception ignored) { }
        return h;
    }

    // ─────────────────────────────────────────────────────────── 保护 / 心跳

    private void startProtection() {
        String name = nameField.getText().trim();
        String host = normalizeHost(hostField.getText().trim());
        String key = new String(keyField.getPassword()).trim();
        if (name.isEmpty()) { setStatus("请先填写玩家名（游戏 ID）", RED); log("玩家名必填"); return; }
        if (host.isEmpty()) { setStatus("请先填写服务器面板地址", RED); log("面板地址必填"); return; }
        if (key.isEmpty()) { setStatus("请先填写客户端密钥（由服主发放）", RED); log("客户端密钥为空"); return; }
        hostField.setText(host);
        if (!saveConfig()) return;
        stopWorker();
        protecting = true;
        executor = Executors.newScheduledThreadPool(2, r -> {
            Thread t = new Thread(r, "bedrockac-client");
            t.setDaemon(true);
            return t;
        });
        connectSuccessNotified = false;
        setStatus("保护中 · 正在连接服务器…", AMBER);
        log("开始保护：玩家=" + name + " 面板=" + host);
        scanNowAsync(false);
        heartbeatBusy = false;
        heartbeatLastOk = false;
        // 心跳调度与另外两端统一：成功 5 分钟一次，失败 15 秒后重试；本地环境复扫 20 秒一次
        executor.schedule(this::heartbeatTick, 0, TimeUnit.SECONDS);
        executor.scheduleWithFixedDelay(this::refreshScanQuiet, 20, 20, TimeUnit.SECONDS);
    }

    private void stopProtection(boolean goOffline) {
        boolean was = protecting;
        protecting = false;
        stopWorker();
        if (was) {
            setStatus("已停止保护 · 请重新开始后再进入服务器", AMBER);
            log("已停止保护");
            if (goOffline) sendOfflineAsync();
        }
    }

    private void stopWorker() {
        ScheduledExecutorService ex = executor;
        executor = null;
        if (ex != null) { try { ex.shutdownNow(); } catch (Exception ignored) { } }
    }

    private void setStatus(String text, Color color) {
        SwingUtilities.invokeLater(() -> { statusLabel.setText(text); statusLabel.setForeground(color); });
    }

    private void log(String line) {
        SwingUtilities.invokeLater(() -> {
            String ts = java.time.LocalTime.now().withNano(0).toString();
            logArea.append("[" + ts + "] " + line + System.lineSeparator());
            logArea.setCaretPosition(logArea.getDocument().getLength());
        });
    }

    private void scanNowAsync(boolean verbose) {
        Thread t = new Thread(() -> {
            try {
                DesktopClientPlugin plugin = new DesktopClientPlugin(AcConfig.defaults(), null);
                Report r = SelfGuard.apply(plugin.scan(), AcConfig.defaults());
                lastReport = r;
                int n = r.evidence().size();
                SwingUtilities.invokeLater(() -> scanLabel.setText("本机环境：score=" + r.score() + " · level=" + r.level() + " · 命中 " + n + " 项"));
                if (verbose) {
                    log("—— 本机检测报告 ——");
                    for (String line : r.summary().split("\\R")) log("  " + line);
                } else {
                    log("本机扫描完成：score=" + r.score() + " level=" + r.level() + " 命中 " + n + " 项");
                }
            } catch (Throwable ex) {
                log("本机扫描失败：" + ex.getMessage());
            }
        }, "bedrockac-scan");
        t.setDaemon(true);
        t.start();
    }

    private static String jsonStr(String body, String key) {
        if (body == null) return "";
        java.util.regex.Matcher m = java.util.regex.Pattern
                .compile("\"" + java.util.regex.Pattern.quote(key) + "\"\\s*:\\s*\"([^\"]*)\"").matcher(body);
        return m.find() ? m.group(1) : "";
    }

    private static String hmacHex(String secret, String msg) {
        try {
            javax.crypto.Mac mac = javax.crypto.Mac.getInstance("HmacSHA256");
            mac.init(new javax.crypto.spec.SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            byte[] d = mac.doFinal(msg.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder(d.length * 2);
            for (byte b : d) sb.append(String.format("%02x", b));
            return sb.toString();
        } catch (Exception e) { return ""; }
    }

    /** 首次运行：用 X-Client-Key + 玩家名 + 机器码注册设备，换 deviceSecret；失败返回 false。 */
    private boolean ensureEnrolled(String name, String host, String key) {
        try {
            String mc = MachineCode.code();
            String body = "{\"name\":\"" + esc(name) + "\",\"machineCode\":\"" + esc(mc)
                    + "\",\"platform\":\"" + esc(platformName()) + "\",\"version\":\"" + esc("dedicated/" + VERSION) + "\"}";
            HttpRequest req = HttpRequest.newBuilder(URI.create(host + "/api/client/enroll"))
                    .timeout(Duration.ofSeconds(12))
                    .header("Content-Type", "application/json; charset=utf-8")
                    .header("X-Client-Key", key)
                    .POST(HttpRequest.BodyPublishers.ofString(body, StandardCharsets.UTF_8)).build();
            HttpResponse<String> res = http.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            int code = res.statusCode();
            if (code == 200) {
                String sec = jsonStr(res.body(), "deviceSecret");
                if (sec.length() >= 32) {
                    deviceSecret = sec;
                    saveConfig();
                    log("设备注册成功：已绑定机器码 " + mc.substring(0, 4) + "…" + mc.substring(mc.length() - 4));
                    return true;
                }
            }
            if (code == 409) {
                setStatus("设备未注册或已绑定其他设备：请联系服主重置设备密钥", RED);
                log("设备注册失败 409：" + abbreviate(jsonStr(res.body(), "error"), 120));
                return false;
            }
            setStatus("设备注册失败 HTTP " + code, AMBER);
            log("设备注册失败 HTTP " + code + "：" + abbreviate(res.body(), 140));
        } catch (Exception e) {
            setStatus("设备注册异常：" + e.getMessage(), RED);
            log("设备注册异常：" + e.getMessage());
        }
        return false;
    }

    private String fetchChallenge(String name, String host, String key) {
        try {
            String url = host + "/api/client/challenge?name=" + java.net.URLEncoder.encode(name, StandardCharsets.UTF_8)
                    + "&machineCode=" + java.net.URLEncoder.encode(MachineCode.code(), StandardCharsets.UTF_8);
            HttpRequest req = HttpRequest.newBuilder(URI.create(url))
                    .timeout(Duration.ofSeconds(10))
                    .header("X-Client-Key", key)
                    .GET().build();
            HttpResponse<String> res = http.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (res.statusCode() == 200) {
                String ch = jsonStr(res.body(), "challenge");
                if (!ch.isEmpty()) return ch;
            }
            if (res.statusCode() == 403 || res.statusCode() == 404) {
                // 服务端对未注册统一 403 forbidden（防枚举）：清本地密钥后自动重新注册
                deviceSecret = "";
                saveConfig();
                log("获取挑战 " + res.statusCode() + "（设备未注册/无权限）：清除本地密钥后重试");
            } else if (res.statusCode() == 503) {
                log("服务端未配置 challenge 密钥（503）：请联系服主");
            } else {
                log("获取挑战失败 HTTP " + res.statusCode() + "：" + abbreviate(res.body(), 120));
            }
        } catch (Exception e) { log("获取挑战异常：" + e.getMessage()); }
        return "";
    }

    /** 保护期间每 20 秒复扫一次本机环境与内存（含自保护），捕获扫描之后才出现的注入/修改。 */
    private void refreshScanQuiet() {
        if (!protecting) return;
        try {
            Report fresh = SelfGuard.apply(new DesktopClientPlugin(AcConfig.defaults(), null).scan(), AcConfig.defaults());
            if (fresh == null) return;
            Report prev = lastReport;
            lastReport = fresh;
            int n = fresh.evidence().size();
            boolean changed = prev == null || prev.score() != fresh.score() || prev.evidence().size() != fresh.evidence().size();
            SwingUtilities.invokeLater(() -> scanLabel.setText("本机环境：score=" + fresh.score() + " · level=" + fresh.level() + " · 命中 " + n + " 项"));
            if (changed && n > 0) log("内存/环境复扫：score=" + fresh.score() + " level=" + fresh.level() + " 命中 " + n + " 项");
        } catch (Throwable ignored) { }
    }

    /** 心跳循环：成功 300 秒后再发；失败 15 秒后快速重试（与 Windows / Android 客户端一致）。 */
    private void heartbeatTick() {
        if (!protecting) return;
        try { sendHeartbeat(); } catch (Throwable ignored) { }
        ScheduledExecutorService ex = executor;
        if (ex != null && !ex.isShutdown()) {
            try { ex.schedule(this::heartbeatTick, heartbeatLastOk ? 300 : 15, TimeUnit.SECONDS); } catch (Exception ignored) { }
        }
    }

    private void sendHeartbeat() {
        if (!protecting || heartbeatBusy) return;
        heartbeatBusy = true;
        heartbeatLastOk = false;
        try {
            String name = nameField.getText().trim();
            String host = normalizeHost(hostField.getText().trim());
            String key = new String(keyField.getPassword()).trim();
            String mc = MachineCode.code();
            if (deviceSecret.isEmpty() && !ensureEnrolled(name, host, key)) return;
            String challenge = fetchChallenge(name, host, key);
            if (challenge.isEmpty() && deviceSecret.isEmpty() && ensureEnrolled(name, host, key)) {
                challenge = fetchChallenge(name, host, key);
            }
            if (challenge.isEmpty()) {
                setStatus("保护中 · 获取挑战失败（将自动重试）", AMBER);
                return;
            }
            String[] parts = challenge.split("\\.");
            String nonce = parts.length >= 2 ? parts[1] : "";
            Report r = lastReport;
            int score = r == null ? 0 : r.score();
            String level = r == null ? "clean" : r.level();
            List<String> ruleNames = new ArrayList<>();
            if (r != null) {
                for (Report.Evidence e : r.evidence()) if (e != null && e.rule != null && !ruleNames.contains(e.rule) && ruleNames.size() < 12) ruleNames.add(e.rule);
            }
            long ts = System.currentTimeMillis() / 1000L;
            String sigMsg = nonce + "|" + name + "|" + mc + "|" + score + "|" + level + "|" + String.join(",", ruleNames) + "|" + platformName() + "|ANDROID|full|" + ts;
            String sig = hmacHex(deviceSecret, sigMsg);
            String payload = buildHeartbeatJson(name, mc, score, level, ruleNames, challenge, ts, sig);
            HttpRequest req = HttpRequest.newBuilder(URI.create(host + "/api/client/heartbeat"))
                    .timeout(Duration.ofSeconds(12))
                    .header("Content-Type", "application/json; charset=utf-8")
                    .header("X-Client-Key", key)
                    .POST(HttpRequest.BodyPublishers.ofString(payload, StandardCharsets.UTF_8))
                    .build();
            HttpResponse<String> res = http.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            int code = res.statusCode();
            if (code == 200 && res.body() != null && res.body().contains("\"ok\":true")) {
                lastHeartbeatOk = System.currentTimeMillis();
                heartbeatLastOk = true;
                String tm = java.time.LocalTime.now().withNano(0).toString();
                setStatus("连接成功 · 保护中（服务器已确认 " + tm + "）", GREEN);
                log("连接成功：服务器已确认玩家 " + name + " 的专用客户端在线");
                if (!connectSuccessNotified) {
                    connectSuccessNotified = true;
                    final String n = name;
                    SwingUtilities.invokeLater(() -> {
                        try {
                            JOptionPane.showMessageDialog(this,
                                    "连接成功！\n玩家 " + n + " 已登记专用客户端在线，现在可以进入服务器。\n请保持本窗口（或最小化）运行，不要点停止保护。",
                                    "BedrockAC 连接成功", JOptionPane.INFORMATION_MESSAGE);
                        } catch (Throwable ignored) { }
                    });
                }
            } else if (code == 401) {
                String err = jsonStr(res.body(), "error");
                if (err.contains("签名") || err.contains("challenge") || err.contains("ts")) {
                    // 设备密钥失效（换机/被重置/本地凭据损坏）：清除本地密钥，下一轮自动重新注册设备
                    deviceSecret = "";
                    saveConfig();
                    setStatus("心跳校验失败（401）：" + abbreviate(err, 36) + " · 将自动重新注册设备", RED);
                    log("心跳失败 401（设备密钥/签名不符）：已清除本地设备密钥，下一轮自动重新注册：" + abbreviate(err, 160));
                } else {
                    setStatus("连接被拒：客户端密钥无效（401）", RED);
                    log("心跳失败 401：客户端密钥与服务器 CLIENT_KEY 不一致，请联系服主");
                }
            } else if (code == 403 && res.body() != null && (res.body().contains("CLOUD_BANNED") || res.body().contains("云端拉黑"))) {
                setStatus("此设备已被云端拉黑（检测到外挂环境）", RED);
                log("心跳被拒 403：客户端扫描检出外挂/注入环境，已云端拉黑");
            } else if (code == 403 && res.body() != null && (res.body().contains("HWID_BANNED") || res.body().contains("此设备已被封禁"))) {
                setStatus("此设备已被封禁（机器码封禁）", RED);
                log("心跳被拒 403：此设备已被封禁（机器码封禁）");
            } else if (code == 403) {
                setStatus("服务端未启用专用客户端门控（403）", RED);
                log("心跳失败 403：服务端未配置 CLIENT_KEY，请联系服主");
            } else if (code == 409) {
                setStatus("设备校验未通过（409）：" + abbreviate(res.body(), 60), RED);
                log("心跳被拒 409：" + abbreviate(res.body(), 160));
            } else if (code == 400) {
                setStatus("客户端上报被服务端拒绝（400）", RED);
                log("心跳失败 400（服务端校验上报数据）：" + abbreviate(res.body(), 160));
            } else {
                setStatus("保护中 · 心跳异常 HTTP " + code, AMBER);
                log("心跳失败 HTTP " + code + "：" + abbreviate(res.body(), 140));
            }
        } catch (Exception e) {
            setStatus("保护中 · 暂时连不上服务器（将自动重试）", AMBER);
            log("心跳异常：" + e.getMessage());
        } finally {
            heartbeatBusy = false;
        }
    }

    private void sendOfflineAsync() {
        try {
            String name = nameField.getText().trim();
            String host = normalizeHost(hostField.getText().trim());
            String key = new String(keyField.getPassword()).trim();
            if (name.isEmpty() || host.isEmpty() || key.isEmpty()) return;
            String body = "{\"name\":\"" + esc(name) + "\"}";
            HttpRequest req = HttpRequest.newBuilder(URI.create(host + "/api/client/offline"))
                    .timeout(Duration.ofSeconds(6))
                    .header("Content-Type", "application/json; charset=utf-8")
                    .header("X-Client-Key", key)
                    .POST(HttpRequest.BodyPublishers.ofString(body, StandardCharsets.UTF_8)).build();
            http.sendAsync(req, HttpResponse.BodyHandlers.discarding());
        } catch (Exception ignored) { }
    }

    private String buildHeartbeatJson(String name, String mc, int score, String level, List<String> ruleNames,
                                      String challenge, long ts, String sig) {
        StringBuilder rules = new StringBuilder();
        for (int i = 0; i < ruleNames.size() && i < 12; i++) {
            if (i > 0) rules.append(',');
            rules.append('"').append(esc(ruleNames.get(i))).append('"');
        }
        return "{" +
                "\"name\":\"" + esc(name) + "\"," +
                "\"platform\":\"" + esc(platformName()) + "\"," +
                "\"version\":\"" + esc("dedicated/" + VERSION) + "\"," +
                "\"machineCode\":\"" + esc(mc) + "\"," +
                "\"score\":" + score + "," +
                "\"level\":\"" + esc(level) + "\"," +
                "\"rules\":[" + rules + "]," +
                "\"deviceClass\":\"ANDROID\",\"scanPolicy\":\"full\"," +
                "\"challenge\":\"" + esc(challenge) + "\"," +
                "\"ts\":" + ts + "," +
                "\"sig\":\"" + esc(sig) + "\"" +
                "}";
    }

    private static String platformName() {
        String os = System.getProperty("os.name", "").toLowerCase(Locale.ROOT);
        if (os.contains("win")) return "Windows";
        if (os.contains("mac") || os.contains("darwin")) return "macOS";
        if (os.contains("linux")) return "Linux";
        return "Unknown";
    }

    private static String esc(String s) {
        if (s == null) return "";
        StringBuilder b = new StringBuilder(s.length() + 8);
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case '"' -> b.append("\\\"");
                case '\\' -> b.append("\\\\");
                case '\n' -> b.append("\\n");
                case '\r' -> b.append("\\r");
                case '\t' -> b.append("\\t");
                default -> { if (c >= 32) b.append(c); }
            }
        }
        return b.toString();
    }

    private static String abbreviate(String s, int max) {
        if (s == null) return "";
        String t = s.replace('\n', ' ').trim();
        return t.length() <= max ? t : t.substring(0, max) + "…";
    }

    // ─────────────────────────────────────────────────────────── 启动游戏

    private void chooseGame() {
        JFileChooser fc = new JFileChooser();
        fc.setDialogTitle("选择 Minecraft 基岩版可执行文件（Windows: Minecraft.Windows.exe）");
        if (fc.showOpenDialog(this) == JFileChooser.APPROVE_OPTION) {
            gamePathField.setText(fc.getSelectedFile().getAbsolutePath());
            saveConfig();
            log("已选择游戏路径：" + fc.getSelectedFile().getAbsolutePath());
        }
    }

    private void launchMinecraft() {
        String path = gamePathField.getText().trim();
        try {
            if (!path.isEmpty() && Files.isRegularFile(Paths.get(path))) {
                ProcessBuilder pb = new ProcessBuilder(path);
                Path parent = Paths.get(path).toAbsolutePath().getParent();
                if (parent != null) pb.directory(parent.toFile());
                pb.start();
                log("已启动 Minecraft：" + path);
                return;
            }
            String os = System.getProperty("os.name", "").toLowerCase(Locale.ROOT);
            if (os.contains("win")) {
                new ProcessBuilder("explorer.exe", "shell:AppsFolder\\Microsoft.MinecraftUWP_8wekyb3d8bbwe!App").start();
                log("已尝试启动商店版 Minecraft 基岩版（若未打开请在上方选择 Minecraft.Windows.exe）");
            } else {
                log("未配置 Minecraft 路径，请点击「选择游戏…」指定可执行文件");
            }
        } catch (Exception e) {
            log("启动 Minecraft 失败：" + e.getMessage());
        }
    }

    // ─────────────────────────────────────────────────────────── 暗色主题

    /** 与 Windows / Android 客户端一致的深色主题：Metal LAF + 自定义深色调色板，统一按钮、滚动条、弹窗、文件选择器 */
    private static class DarkMetalTheme extends javax.swing.plaf.metal.DefaultMetalTheme {
        private static javax.swing.plaf.ColorUIResource c(int r, int g, int b) { return new javax.swing.plaf.ColorUIResource(r, g, b); }
        @Override public String getName() { return "BedrockAC Dark"; }
        @Override public javax.swing.plaf.ColorUIResource getPrimary1() { return c(30, 41, 59); }
        @Override public javax.swing.plaf.ColorUIResource getPrimary2() { return c(51, 65, 85); }
        @Override public javax.swing.plaf.ColorUIResource getPrimary3() { return c(71, 85, 105); }
        @Override public javax.swing.plaf.ColorUIResource getSecondary1() { return c(15, 23, 42); }
        @Override public javax.swing.plaf.ColorUIResource getSecondary2() { return c(22, 31, 49); }
        @Override public javax.swing.plaf.ColorUIResource getSecondary3() { return c(17, 24, 39); }
        @Override public javax.swing.plaf.ColorUIResource getBlack() { return c(226, 232, 240); }
        @Override public javax.swing.plaf.ColorUIResource getWhite() { return c(15, 23, 42); }
    }

    public static void installDarkTheme() {
        try {
            javax.swing.plaf.metal.MetalLookAndFeel.setCurrentTheme(new DarkMetalTheme());
            UIManager.setLookAndFeel(new javax.swing.plaf.metal.MetalLookAndFeel());
        } catch (Exception e) {
            try { UIManager.setLookAndFeel(UIManager.getCrossPlatformLookAndFeelClassName()); } catch (Exception ignored) { }
        }
        javax.swing.plaf.ColorUIResource bg = new javax.swing.plaf.ColorUIResource(15, 23, 42);
        javax.swing.plaf.ColorUIResource card = new javax.swing.plaf.ColorUIResource(22, 31, 49);
        javax.swing.plaf.ColorUIResource field = new javax.swing.plaf.ColorUIResource(15, 23, 42);
        javax.swing.plaf.ColorUIResource ring = new javax.swing.plaf.ColorUIResource(51, 65, 85);
        javax.swing.plaf.ColorUIResource text = new javax.swing.plaf.ColorUIResource(226, 232, 240);
        UIManager.put("Panel.background", bg);
        UIManager.put("control", bg);
        UIManager.put("info", card);
        UIManager.put("Label.foreground", text);
        UIManager.put("OptionPane.background", card);
        UIManager.put("OptionPane.messageForeground", text);
        UIManager.put("Button.background", ring);
        UIManager.put("Button.foreground", new javax.swing.plaf.ColorUIResource(241, 245, 249));
        UIManager.put("Button.select", new javax.swing.plaf.ColorUIResource(30, 41, 59));
        UIManager.put("TextField.background", field);
        UIManager.put("TextField.foreground", text);
        UIManager.put("TextField.caretForeground", text);
        UIManager.put("TextField.selectionBackground", new javax.swing.plaf.ColorUIResource(30, 64, 175));
        UIManager.put("TextField.selectionForeground", new javax.swing.plaf.ColorUIResource(241, 245, 249));
        UIManager.put("TextArea.background", field);
        UIManager.put("TextArea.foreground", text);
        UIManager.put("TextArea.caretForeground", text);
        UIManager.put("TextArea.selectionBackground", new javax.swing.plaf.ColorUIResource(30, 64, 175));
        UIManager.put("PasswordField.background", field);
        UIManager.put("PasswordField.foreground", text);
        UIManager.put("PasswordField.caretForeground", text);
        UIManager.put("ScrollPane.background", bg);
        UIManager.put("Viewport.background", bg);
        UIManager.put("ScrollBar.background", card);
        UIManager.put("ScrollBar.track", bg);
        UIManager.put("ScrollBar.thumb", ring);
        UIManager.put("ScrollBar.thumbDarkShadow", bg);
        UIManager.put("ScrollBar.thumbHighlight", new javax.swing.plaf.ColorUIResource(71, 85, 105));
        UIManager.put("ScrollBar.thumbShadow", ring);
        UIManager.put("ToolTip.background", card);
        UIManager.put("ToolTip.foreground", text);
        UIManager.put("ToolTip.border", javax.swing.BorderFactory.createLineBorder(ring));
        UIManager.put("Menu.background", card);
        UIManager.put("Menu.foreground", text);
        UIManager.put("MenuItem.background", card);
        UIManager.put("MenuItem.foreground", text);
        UIManager.put("MenuItem.selectionBackground", ring);
        UIManager.put("MenuItem.selectionForeground", text);
        UIManager.put("PopupMenu.background", card);
        UIManager.put("List.background", field);
        UIManager.put("List.foreground", text);
        UIManager.put("List.selectionBackground", ring);
        UIManager.put("Table.background", field);
        UIManager.put("Table.foreground", text);
        UIManager.put("FileChooser.background", bg);
        UIManager.put("FileChooser.foreground", text);
        UIManager.put("FileChooser.listViewBackground", field);
    }

    // ─────────────────────────────────────────────────────────── 入口

    public static void main(String[] args) throws Exception {
        if (args != null && args.length > 0 && "--selftest".equals(args[0])) {
            DesktopClientPlugin plugin = new DesktopClientPlugin(AcConfig.defaults(), null);
            Report r = SelfGuard.apply(plugin.scan(), AcConfig.defaults());
            System.out.println("platform=" + platformName());
            System.out.println(r.toJson());
            return;
        }
        if (args != null) for (String x : args) if ("--no-auto-update".equals(x)) autoUpdateAllowed = false;
        installDarkTheme();
        SwingUtilities.invokeLater(() -> new DedicatedClient().setVisible(true));
    }
}
