using System.Diagnostics;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace BedrockAC.Client;

/// <summary>
/// BedrockAC 专用客户端（Windows / WebView2）。
/// 界面全部是 html/css/js（wwwroot/index.html，经虚拟主机 https://app.local 加载），
/// 宿主只负责：配置读写、在线心跳（/api/client/heartbeat）、本机环境扫描、启动 Minecraft、退出时下线。
/// 与 jar / Android 版共用同一套服务端协议（X-Client-Key + JSON）。
/// </summary>
internal sealed class MainForm : Form
{
    public const string AppName = "BedrockAC 专用客户端";
    public const string Version = "2.0.7";
    public const string ClientVersion = "dedicated/2.0.7-webview";
    private const string DeviceClassWin = "ANDROID";
    private const string ScanPolicyWin = "full";

    private static readonly Color BgColor = Color.FromArgb(11, 18, 32);
    private static readonly JsonSerializerOptions JsonOpts = new()
    {
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
    };

    private readonly AppConfig _config;
    private readonly bool _devTools;
    private readonly string _uiTestOut;
    private readonly bool _uiE2E;
    private readonly HttpClient _http = new() { Timeout = TimeSpan.FromSeconds(15) };

    private readonly WebView2 _web;
    private readonly object _sync = new();
    private readonly List<string> _backlog = new();
    private System.Windows.Forms.Timer _uiTimer;

    private DesktopScanner.ScanResult _scan;
    private volatile bool _protecting;
    private CancellationTokenSource _loopCts;
    private Task _loopTask;
    private bool _connectNotified;
    private DateTime? _lastHeartbeatAt;
    private DateTime? _nextHeartbeatAt;
    private DateTime? _connectedAt;
    private string _statusText = "未开始保护";
    private string _statusTone = "idle";
    private bool _webReady;
    private bool _closing;
    private string _navInfo = "";
    private readonly List<string> _diag = new();
    private readonly bool _autoUpdate;
    private bool _updating;

    public MainForm(AppConfig cfg, bool devTools, string uiTestOut, bool uiE2E = false, bool autoUpdate = true)
    {
        _config = cfg;
        _devTools = devTools;
        _uiTestOut = uiTestOut;
        _uiE2E = uiE2E;
        _autoUpdate = autoUpdate;

        Text = AppName + " v" + Version;
        BackColor = BgColor;
        ClientSize = new Size(1060, 800);
        MinimumSize = new Size(920, 700);
        StartPosition = FormStartPosition.CenterScreen;
        DoubleBuffered = true;

        _web = new WebView2 { Dock = DockStyle.Fill, DefaultBackgroundColor = BgColor };
        Controls.Add(_web);
    }

    protected override async void OnShown(EventArgs e)
    {
        base.OnShown(e);
        if (!string.IsNullOrEmpty(_uiTestOut)) StartUiTestWatchdog();
        await InitWebViewAsync();
        _ = Task.Run(async () => { try { await Task.Delay(4000); } catch { } if (!_closing) await CheckUpdateAsync(false); });
        _ = Task.Run(async () =>
        {
            try { await Task.Delay(1500); } catch { }
            while (!_closing)
            {
                try { await PollAnnounceAsync(); } catch { }
                try { await Task.Delay(60000); } catch { break; }
            }
        });
    }

    private string _lastAnnounceId = "";

    /// <summary>公告：直连 Worker /api/public/announce（不依赖游戏服务器）；新公告推给 WebView 顶部横幅。</summary>
    private async Task PollAnnounceAsync()
    {
        string host = AppConfig.NormalizeHost(_config.Host);
        if (string.IsNullOrWhiteSpace(host)) return;
        using var req = new HttpRequestMessage(HttpMethod.Get, host + "/api/public/announce");
        using var res = await _http.SendAsync(req);
        if ((int)res.StatusCode != 200) return;
        string body = await res.Content.ReadAsStringAsync();
        if (string.IsNullOrWhiteSpace(body)) return;
        try
        {
            using var jd = JsonDocument.Parse(body);
            if (!jd.RootElement.TryGetProperty("announce", out var a) || a.ValueKind != JsonValueKind.Object) return;
            string Str(string k) => a.TryGetProperty(k, out var v) && v.ValueKind == JsonValueKind.String ? (v.GetString() ?? "") : "";
            string id = Str("id");
            if (string.IsNullOrEmpty(id) || id == _lastAnnounceId) return;
            _lastAnnounceId = id;
            Log("收到新公告：" + Str("title"));
            Post(new { type = "announce", announce = new { id, title = Str("title"), content = Str("content"), level = Str("level") } });
        }
        catch { }
    }

    // ─────────────────────────────────────────────────────────── WebView2

    private async Task InitWebViewAsync()
    {
        Trace("init start base=" + AppContext.BaseDirectory);
        try
        {
            string runtimeVer;
            try { runtimeVer = CoreWebView2Environment.GetAvailableBrowserVersionString(); }
            catch (Exception)
            {
                MessageBox.Show(
                    "未检测到 Microsoft Edge WebView2 运行时。\n请安装 WebView2 Evergreen Runtime 后重新打开本客户端。",
                    AppName, MessageBoxButtons.OK, MessageBoxIcon.Error);
                Close();
                return;
            }
            Trace("runtime=" + runtimeVer);

            string wwwroot = Path.Combine(AppContext.BaseDirectory, "wwwroot");
            string indexHtml = Path.Combine(wwwroot, "index.html");
            if (!File.Exists(indexHtml))
            {
                MessageBox.Show("客户端界面资源缺失：wwwroot\\index.html", AppName, MessageBoxButtons.OK, MessageBoxIcon.Error);
                Close();
                return;
            }
            Trace("wwwroot ok=" + wwwroot);

            string udf = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "BedrockAC-Client", "WebView2");
            Directory.CreateDirectory(udf);
            string extraArgs = Environment.GetEnvironmentVariable("BEDROCKAC_WEBVIEW_ARGS") ?? "";
            var env = await CoreWebView2Environment.CreateAsync(null, udf, new CoreWebView2EnvironmentOptions("--disable-features=msWebOOUI,msPdfOOUI " + extraArgs));
            Trace("env created");
            await _web.EnsureCoreWebView2Async(env);
            Trace("core ready");

            var core = _web.CoreWebView2;
            core.Settings.AreDevToolsEnabled = _devTools;
            core.Settings.AreDefaultContextMenusEnabled = _devTools;
            core.Settings.AreBrowserAcceleratorKeysEnabled = _devTools;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.IsZoomControlEnabled = false;
            core.Settings.IsPinchZoomEnabled = false;
            core.Settings.IsSwipeNavigationEnabled = false;
            core.PermissionRequested += (_, args) => args.State = CoreWebView2PermissionState.Deny;
            core.NewWindowRequested += (_, args) => args.Handled = true;
            core.WebMessageReceived += OnWebMessage;
            core.NavigationCompleted += (_, args) =>
            {
                _navInfo = "nav success=" + args.IsSuccess + " status=" + args.WebErrorStatus + " url=" + _web.Source;
                if (!args.IsSuccess) Diag("NavigationCompleted: " + _navInfo);
            };
            core.ProcessFailed += (_, args) => Diag("ProcessFailed: " + args.ProcessFailedKind);
            try
            {
                await core.AddScriptToExecuteOnDocumentCreatedAsync(
                    "window.addEventListener('error',function(e){try{window.chrome.webview.postMessage(JSON.stringify({cmd:'jserror',msg:(e.message||'')+' @'+(e.filename||'')+':'+(e.lineno||0)}));}catch(_){}});");
            }
            catch { }

            core.SetVirtualHostNameToFolderMapping("app.local", wwwroot, CoreWebView2HostResourceAccessKind.DenyCors);
            Trace("navigating");
            core.Navigate("https://app.local/index.html");
        }
        catch (Exception ex)
        {
            Trace("EX init " + ex);
            MessageBox.Show("初始化 WebView2 失败：" + ex.Message, AppName, MessageBoxButtons.OK, MessageBoxIcon.Error);
            Close();
        }
    }

    /// <summary>检查更新：询问 Worker 桌面端版本元数据（不依赖游戏服务器），有新版本则提示从服主处获取最新包。</summary>
    private async Task CheckUpdateAsync(bool manual)
    {
        try
        {
            string host = AppConfig.NormalizeHost(_config.Host);
            if (string.IsNullOrWhiteSpace(host)) return;
            string ch = _config.EffectiveChannel();
            using var req = new HttpRequestMessage(HttpMethod.Get, host + "/api/public/client/version?platform=windows&channel=" + ch);
            using var res = await _http.SendAsync(req);
            string body = await res.Content.ReadAsStringAsync();
            string latest = "", notes = "";
            try
            {
                using var jd = JsonDocument.Parse(body);
                if (jd.RootElement.TryGetProperty("version", out var vp) && vp.ValueKind == JsonValueKind.String) latest = vp.GetString() ?? "";
                if (jd.RootElement.TryGetProperty("notes", out var np) && np.ValueKind == JsonValueKind.String) notes = np.GetString() ?? "";
            }
            catch { }
            bool has = VersionNewer(latest, Version);
            Post(new { type = "updateResult", ok = true, manual, current = Version, latest, notes, hasUpdate = has });
            if (has)
            {
                Log("发现新版本 " + latest + "（当前 " + Version + "）：" + notes);
                if (_autoUpdate || manual) _ = BeginSelfUpdateAsync(latest, notes, manual);
                else Log("已用 --no-auto-update 启动：跳过自动更新，可手动点「检查更新」");
            }
            else if (manual) Log("检查更新：当前已是最新版本 " + Version);
        }
        catch (Exception ex)
        {
            if (manual) Post(new { type = "updateResult", ok = false, manual, current = Version, latest = "", notes = "", hasUpdate = false, error = ex.Message });
        }
    }

    /// <summary>版本比较：latest 是否比 current 新（逐段数字比较，2.0.10 &gt; 2.0.9）。</summary>
    private static bool VersionNewer(string latest, string current)
    {
        if (string.IsNullOrWhiteSpace(latest)) return false;
        string[] a = latest.Trim().Split('.');
        string[] b = (current ?? "").Trim().Split('.');
        int n = Math.Max(a.Length, b.Length);
        for (int i = 0; i < n; i++)
        {
            int x = i < a.Length && int.TryParse(a[i], out int xv) ? xv : 0;
            int y = i < b.Length && int.TryParse(b[i], out int yv) ? yv : 0;
            if (x != y) return x > y;
        }
        return false;
    }

    /// <summary>
    /// 自动更新（与 jar 版 ClientUpdater / Android Updater 对齐）：
    /// 下载最新 Windows 便携版 zip（/dl/&lt;channel&gt;/windows-portable）→ 复制自身为临时更新进程（--apply-update）→ 退出旧进程；
    /// 更新进程负责：旧版改名备份 → 解压安装新版（保留 client.properties）→ 成功后删除旧版 → 重启；失败自动回滚。
    /// </summary>
    private async Task BeginSelfUpdateAsync(string latest, string notes, bool manual)
    {
        if (_updating) return;
        _updating = true;
        string zipPath = Path.Combine(Path.GetTempPath(), "BedrockAC-update-" + latest + ".zip");
        try
        {
            string host = AppConfig.NormalizeHost(_config.Host);
            if (string.IsNullOrWhiteSpace(host)) throw new Exception("面板地址为空");
            string dlCh = _config.EffectiveChannel() == "server" ? "server" : "public";
            string url = host + "/dl/" + dlCh + "/windows-portable?v=" + Uri.EscapeDataString(latest);
            SetStatus("发现新版本 " + latest + " · 正在自动下载更新包…", "busy");
            Log("自动更新：开始下载更新包 v" + latest + " ← " + url);
            try { if (File.Exists(zipPath)) File.Delete(zipPath); } catch { }
            using (var resp = await _http.GetAsync(url, HttpCompletionOption.ResponseHeadersRead))
            {
                if (!resp.IsSuccessStatusCode) throw new Exception("下载失败 HTTP " + (int)resp.StatusCode);
                long total = resp.Content.Headers.ContentLength ?? 0;
                using var fs = File.Create(zipPath);
                using var hs = await resp.Content.ReadAsStreamAsync();
                byte[] buff = new byte[81920];
                long got = 0; int lastPct = -1;
                while (true)
                {
                    int n = await hs.ReadAsync(buff, 0, buff.Length);
                    if (n <= 0) break;
                    fs.Write(buff, 0, n); got += n;
                    if (got > 300L * 1024 * 1024) throw new Exception("更新包过大");
                    if (total > 0)
                    {
                        int pct = (int)(got * 100 / total);
                        if (pct >= lastPct + 20) { lastPct = pct; Log("更新包下载 " + pct + "%（" + (got / 1048576) + "/" + (total / 1048576) + " MB）"); }
                    }
                }
            }
            var fi = new FileInfo(zipPath);
            if (fi.Length < 1024 * 1024) throw new Exception("更新包大小异常（" + fi.Length + " 字节）");
            byte[] head = new byte[2];
            using (var fh = File.OpenRead(zipPath)) { fh.Read(head, 0, 2); }
            if (head[0] != 0x50 || head[1] != 0x4B) throw new Exception("更新包不是有效 zip");
            string targetDir = AppContext.BaseDirectory.TrimEnd(Path.DirectorySeparatorChar);
            string selfExe = Environment.ProcessPath ?? Path.Combine(targetDir, "BedrockAC-Client.exe");
            string updExe = Path.Combine(Path.GetTempPath(), "BedrockAC-Client-updater-" + Environment.ProcessId + ".exe");
            File.Copy(selfExe, updExe, true);
            bool wasProt = _protecting;
            if (wasProt) { try { StopProtection(true); } catch { } try { SendOfflineWait(1200); } catch { } }
            Log("自动更新：下载完成（" + (fi.Length / 1048576) + " MB）→ 启动独立更新进程：旧版改名备份 → 解压新版 → 删除旧版 → 自动重启");
            Post(new { type = "updateProgress", text = "正在安装更新 v" + latest + "…" });
            var psi = new ProcessStartInfo(updExe, "--apply-update \"" + zipPath + "\" " + "\"" + targetDir + "\" " + Environment.ProcessId) { UseShellExecute = false };
            Process.Start(psi);
            _closing = true;
            var loop = _loopCts; try { loop?.Cancel(); } catch { }
            _ = Task.Run(async () => { try { await Task.Delay(900); } catch { } Environment.Exit(0); });
        }
        catch (Exception ex)
        {
            _updating = false;
            string em = string.IsNullOrWhiteSpace(ex.Message) ? ex.GetType().Name : ex.Message;
            SetStatus("自动更新失败：" + em + "（可稍后手动检查更新重试）", "warn");
            Log("自动更新失败：" + em);
        }
    }

    private void OnWebMessage(object sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        if (_closing) return;
        string raw;
        try { raw = e.TryGetWebMessageAsString(); }
        catch { return; }
        if (string.IsNullOrWhiteSpace(raw)) return;

        string cmd = "";
        JsonElement root = default;
        try
        {
            using var doc = JsonDocument.Parse(raw);
            root = doc.RootElement.Clone();
            if (root.TryGetProperty("cmd", out var c)) cmd = c.GetString() ?? "";
        }
        catch { return; }

        switch (cmd)
        {
            case "ready":
                Trace("ready received");
                _webReady = true;
                SendConfig();
                SendState();
                SendScan();
                foreach (string line in _backlog.TakeLast(200)) PostRaw(LogPayload(line));
                if (!string.IsNullOrEmpty(_uiTestOut))
                {
                    if (_uiE2E) _ = RunE2EAsync();
                    else UiTestFinish(true, null);
                }
                break;
            case "checkUpdate":
                _ = CheckUpdateAsync(true);
                break;
            case "save":
                ApplyFrom(root);
                if (_config.Save())
                {
                    Log("配置已保存：" + _config.FilePath);
                    Toast("配置已保存");
                }
                else
                {
                    SetStatus("保存配置失败：目录不可写", "error");
                    Log("保存配置失败：" + _config.FilePath);
                }
                SendConfig();
                break;
            case "start":
                ApplyFrom(root);
                StartProtection();
                break;
            case "stop":
                StopProtection(true);
                break;
            case "scan":
                _ = ScanNowAsync(true);
                break;
            case "browse":
                BrowseGame();
                break;
            case "launch":
                ApplyFrom(root);
                LaunchMinecraft();
                break;
            case "openConfigDir":
                OpenConfigDir();
                break;
            case "jserror":
                if (root.TryGetProperty("msg", out var jm)) Diag("JS: " + (jm.GetString() ?? ""));
                break;
        }
    }

    private void Diag(string text)
    {
        lock (_diag)
        {
            _diag.Add(text);
            if (_diag.Count > 40) _diag.RemoveRange(0, _diag.Count - 40);
        }
        Trace("DIAG " + text);
    }

    private void Trace(string text)
    {
        if (string.IsNullOrEmpty(_uiTestOut)) return;
        try { File.AppendAllText(_uiTestOut + ".trace.txt", DateTime.Now.ToString("HH:mm:ss.fff") + " " + text + "\n", new UTF8Encoding(false)); }
        catch { }
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        bool wasProtecting = _protecting;
        _closing = true;
        var loop = _loopCts;
        _protecting = false;
        try { loop?.Cancel(); } catch { }
        try { if (wasProtecting || _lastHeartbeatAt.HasValue) SendOfflineWait(1200); } catch { }
        base.OnFormClosing(e);
    }

    // ─────────────────────────────────────────────────────────── 与页面通信

    private void Post(object payload) => PostRaw(payload);

    /// <summary>CoreWebView2 只能在 UI 线程调用：心跳线程里来的消息必须先 marshal 回 UI 线程，否则会被静默丢掉。</summary>
    private void PostRaw(object payload)
    {
        if (IsDisposed) return;
        if (InvokeRequired)
        {
            try { BeginInvoke(() => PostRaw(payload)); } catch { }
            return;
        }
        if (!_webReady) return;
        try
        {
            if (_web.IsDisposed || _web.CoreWebView2 == null) return;
            _web.CoreWebView2.PostWebMessageAsJson(JsonSerializer.Serialize(payload, JsonOpts));
        }
        catch (Exception ex) { Diag("PostRaw failed: " + ex.Message); }
    }

    private void SendConfig()
    {
        Post(new
        {
            type = "config",
            configPath = _config.FilePath,
            version = Version,
            machineCode = MachineId.Code(),
            config = new
            {
                name = _config.Name,
                host = _config.Host,
                clientKey = _config.ClientKey,
                minecraftPath = _config.MinecraftPath,
            },
        });
    }

    private void SendState()
    {
        Post(new
        {
            type = "state",
            protecting = _protecting,
            status = new { text = _statusText, tone = _statusTone },
            lastHeartbeatAt = Ms(_lastHeartbeatAt),
            nextHeartbeatAt = Ms(_nextHeartbeatAt),
            connectedAt = Ms(_connectedAt),
        });
    }

    private void SendScan()
    {
        var s = _scan;
        Post(new
        {
            type = "scan",
            scan = s == null ? null : new
            {
                done = true,
                score = s.Score,
                level = s.Level,
                at = Ms(s.At),
                summary = s.SummaryText,
                items = s.Items.Select(h => new { rule = h.Rule, weight = h.Weight, detail = h.Detail }).ToArray(),
            },
        });
    }

    private void Log(string line)
    {
        string ts = DateTime.Now.ToString("HH:mm:ss");
        lock (_sync)
        {
            _backlog.Add(line);
            if (_backlog.Count > 500) _backlog.RemoveRange(0, _backlog.Count - 500);
        }
        if (IsDisposed) return;
        if (InvokeRequired) { try { BeginInvoke(() => Log(line)); } catch { } return; }
        PostRaw(LogPayload(line, ts));
    }

    private static object LogPayload(string line, string ts = null) => new
    {
        type = "log",
        ts = ts ?? DateTime.Now.ToString("HH:mm:ss"),
        line,
    };

    private void Toast(string text) => Post(new { type = "toast", text });

    private void SetStatus(string text, string tone)
    {
        _statusText = text;
        _statusTone = tone;
        if (IsDisposed) return;
        if (InvokeRequired) { try { BeginInvoke(() => SendState()); } catch { } return; }
        SendState();
    }

    private static long? Ms(DateTime? t) => t.HasValue ? new DateTimeOffset(t.Value).ToUnixTimeMilliseconds() : null;

    private void ApplyFrom(JsonElement root)
    {
        if (root.TryGetProperty("name", out var n) && n.ValueKind == JsonValueKind.String) _config.Name = (n.GetString() ?? "").Trim();
        if (root.TryGetProperty("host", out var h) && h.ValueKind == JsonValueKind.String) _config.Host = AppConfig.NormalizeHost(h.GetString());
        if (root.TryGetProperty("clientKey", out var k) && k.ValueKind == JsonValueKind.String) _config.ClientKey = (k.GetString() ?? "").Trim();
        if (root.TryGetProperty("minecraftPath", out var m) && m.ValueKind == JsonValueKind.String) _config.MinecraftPath = (m.GetString() ?? "").Trim();
    }

    // ─────────────────────────────────────────────────────────── 保护 / 心跳

    private void StartProtection()
    {
        if (string.IsNullOrWhiteSpace(_config.Name)) { SetStatus("请先填写玩家名（游戏 ID）", "error"); Log("玩家名必填"); return; }
        if (string.IsNullOrWhiteSpace(_config.Host)) { SetStatus("请先填写服务器面板地址", "error"); Log("面板地址必填"); return; }
        if (string.IsNullOrWhiteSpace(_config.ClientKey)) { SetStatus("请先填写客户端密钥（由服主发放）", "error"); Log("客户端密钥为空"); return; }
        _config.Host = AppConfig.NormalizeHost(_config.Host);
        if (!_config.Save())
        {
            SetStatus("保存配置失败：目录不可写", "error");
            Log("保存配置失败：" + _config.FilePath);
            return;
        }
        SendConfig();

        StopWorker();
        _protecting = true;
        _connectNotified = false;
        _lastHeartbeatAt = null;
        _nextHeartbeatAt = null;
        _connectedAt = null;
        SetStatus("保护中 · 正在连接服务器…", "busy");
        Log("开始保护：玩家=" + _config.Name + " 面板=" + _config.Host);
        _ = ScanNowAsync(false);

        var cts = new CancellationTokenSource();
        _loopCts = cts;
        _loopTask = Task.Run(() => HeartbeatLoopAsync(cts.Token));
        _ = Task.Run(() => MemoryRescanLoopAsync(cts.Token));
    }

    private void StopProtection(bool goOffline)
    {
        bool was = _protecting;
        _protecting = false;
        StopWorker();
        _nextHeartbeatAt = null;
        if (was)
        {
            SetStatus("已停止保护 · 请重新开始后再进入服务器", "idle");
            Log("已停止保护");
            if (goOffline) _ = SendOfflineAsync();
        }
        SendState();
    }

    private void StopWorker()
    {
        var cts = _loopCts;
        _loopCts = null;
        try { cts?.Cancel(); } catch { }
    }

    /// <summary>保护期间每 20 秒全量复扫一次本机环境（含内存扫描与自保护），与 jar / Android 客户端统一；有新命中/变化才重新上报。</summary>
    private async Task MemoryRescanLoopAsync(CancellationToken ct)
    {
        while (!ct.IsCancellationRequested && _protecting)
        {
            try { await Task.Delay(TimeSpan.FromSeconds(20), ct); }
            catch (OperationCanceledException) { break; }
            if (ct.IsCancellationRequested || !_protecting) break;
            try
            {
                string gamePath = _config.MinecraftPath;
                var fresh = await Task.Run(() => DesktopScanner.Scan(gamePath));
                try { SelfGuard.Apply(fresh); } catch { }
                var prev = _scan;
                string pk = ScanKey(prev), fk = ScanKey(fresh);
                _scan = fresh;
                if (!string.Equals(pk, fk, StringComparison.Ordinal))
                {
                    Log("环境复扫发现变化：score=" + fresh.Score + " level=" + fresh.Level + " 命中 " + fresh.Items.Count + " 项");
                    SendScan();
                    SendState();
                }
            }
            catch { }
        }
    }

    private static string ScanKey(DesktopScanner.ScanResult r)
    {
        if (r == null) return "";
        var sb = new System.Text.StringBuilder();
        sb.Append(r.Score).Append('|').Append(r.Level);
        foreach (var it in r.Items) sb.Append('|').Append(it.Rule).Append('=').Append(it.Weight).Append(':').Append(it.Detail);
        return sb.ToString();
    }

    private async Task HeartbeatLoopAsync(CancellationToken ct)
    {
        while (!ct.IsCancellationRequested && _protecting)
        {
            bool ok = await SendHeartbeatAsync();
            if (ct.IsCancellationRequested || !_protecting) break;
            int waitSec = ok ? Math.Max(30, _config.HeartbeatSeconds) : 15;
            _nextHeartbeatAt = DateTime.Now.AddSeconds(waitSec);
            SendState();
            try { await Task.Delay(TimeSpan.FromSeconds(waitSec), ct); }
            catch (OperationCanceledException) { break; }
        }
    }

    private string[] ScanRulesOf(DesktopScanner.ScanResult r)
    {
        return r == null
            ? Array.Empty<string>()
            : r.Items.Select(i => i.Rule).Where(x => !string.IsNullOrEmpty(x)).Distinct().Take(12).ToArray();
    }

    private string BuildHeartbeatJson(string name, string machineCode, int score, string level, string[] rules,
        string challenge, long ts, string sig)
    {
        var cheatProcs = MemoryScan.CheatProcsSnapshot().Select(p => new { name = p.Name, sha256 = p.Sha256 }).ToArray();
        return JsonSerializer.Serialize(new
        {
            name,
            platform = "Windows",
            version = ClientVersion,
            machineCode,
            score,
            level,
            rules,
            cheatProcesses = cheatProcs,
            deviceClass = DeviceClassWin,
            scanPolicy = ScanPolicyWin,
            challenge,
            ts,
            sig,
        }, JsonOpts);
    }

    private static string HmacSha256Hex(string secret, string message)
    {
        using var h = new HMACSHA256(Encoding.UTF8.GetBytes(secret));
        byte[] d = h.ComputeHash(Encoding.UTF8.GetBytes(message));
        var sb = new StringBuilder(d.Length * 2);
        foreach (byte b in d) sb.Append(b.ToString("x2"));
        return sb.ToString();
    }

    private static string JsonStr(string body, string key)
    {
        try
        {
            using var doc = JsonDocument.Parse(body ?? "");
            if (doc.RootElement.TryGetProperty(key, out var v) && v.ValueKind == JsonValueKind.String)
                return v.GetString() ?? "";
        }
        catch { }
        return "";
    }

    /// <summary>首次运行：用 X-Client-Key + 玩家名 + 机器码注册设备，换回 deviceSecret（之后心跳用它做 HMAC 挑战-应答）。</summary>
    private async Task<bool> EnsureEnrolledAsync(string name, string host, string key)
    {
        string mc = MachineId.Code();
        try
        {
            using var req = new HttpRequestMessage(HttpMethod.Post, host + "/api/client/enroll");
            req.Headers.TryAddWithoutValidation("X-Client-Key", key);
            string body = JsonSerializer.Serialize(new { name, machineCode = mc, platform = "Windows", version = ClientVersion }, JsonOpts);
            req.Content = new StringContent(body, Encoding.UTF8, "application/json");
            using var res = await _http.SendAsync(req);
            string rb = await res.Content.ReadAsStringAsync();
            int code = (int)res.StatusCode;
            if (code == 200)
            {
                string sec = JsonStr(rb, "deviceSecret");
                if (sec.Length >= 32)
                {
                    _config.DeviceSecret = sec;
                    _config.Save();
                    Log("设备注册成功：设备已绑定机器码 " + mc[..4] + "…" + mc[^4..]);
                    return true;
                }
            }
            if (code == 409)
            {
                SetStatus("设备未注册或已绑定其他设备：请联系服主重置设备密钥", "error");
                Log("设备注册失败 409：" + Abbreviate(JsonStr(rb, "error"), 120));
                return false;
            }
            SetStatus("设备注册失败 HTTP " + code, "error");
            Log("设备注册失败 HTTP " + code + "：" + Abbreviate(rb, 140));
            return false;
        }
        catch (Exception ex)
        {
            SetStatus("设备注册异常：" + ex.Message, "error");
            Log("设备注册异常：" + ex.Message);
            return false;
        }
    }

    private async Task<string> GetChallengeAsync(string name, string host, string key)
    {
        string mc = MachineId.Code();
        try
        {
            string url = host + "/api/client/challenge?name=" + Uri.EscapeDataString(name) + "&machineCode=" + Uri.EscapeDataString(mc);
            using var req = new HttpRequestMessage(HttpMethod.Get, url);
            req.Headers.TryAddWithoutValidation("X-Client-Key", key);
            using var res = await _http.SendAsync(req);
            string rb = await res.Content.ReadAsStringAsync();
            if ((int)res.StatusCode == 200)
            {
                string ch = JsonStr(rb, "challenge");
                if (!string.IsNullOrEmpty(ch)) return ch;
            }
            if ((int)res.StatusCode == 403 || (int)res.StatusCode == 404)
            {
                // 服务端对未注册统一 403 forbidden（防枚举）：清本地密钥后自动重新注册
                _config.DeviceSecret = "";
                _config.Save();
                SetStatus("设备未注册：自动重新注册中…", "warn");
                Log("挑战获取 " + (int)res.StatusCode + "（设备未注册/无权限）：清除本地密钥后重试");
            }
            else if ((int)res.StatusCode == 503)
            {
                Log("服务端未配置 challenge 密钥（503）：请联系服主");
            }
            else
            {
                Log("获取挑战失败 HTTP " + (int)res.StatusCode + "：" + Abbreviate(rb, 120));
            }
            return "";
        }
        catch (Exception ex)
        {
            Log("获取挑战异常：" + ex.Message);
            return "";
        }
    }

    private async Task<bool> SendHeartbeatAsync()
    {
        string name, host, key;
        lock (_sync) { name = _config.Name; host = AppConfig.NormalizeHost(_config.Host); key = _config.ClientKey; }
        try
        {
            var snap = _config.Clone();
            string mc = MachineId.Code();
            if (string.IsNullOrWhiteSpace(_config.DeviceSecret))
            {
                if (!await EnsureEnrolledAsync(name, host, key)) return false;
            }
            string challenge = await GetChallengeAsync(name, host, key);
            if (string.IsNullOrEmpty(challenge))
            {
                if (string.IsNullOrWhiteSpace(_config.DeviceSecret))
                {
                    if (!await EnsureEnrolledAsync(name, host, key)) return false;
                    challenge = await GetChallengeAsync(name, host, key);
                }
                if (string.IsNullOrEmpty(challenge))
                {
                    SetStatus("保护中 · 获取挑战失败（将自动重试）", "warn");
                    return false;
                }
            }
            var r = _scan;
            int score = r?.Score ?? 0;
            string level = r?.Level ?? "clean";
            string[] rules = ScanRulesOf(r);
            string[] parts = challenge.Split('.');
            string nonce = parts.Length >= 2 ? parts[1] : "";
            long ts = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
            string sigMsg = nonce + "|" + name + "|" + mc + "|" + score + "|" + level + "|" + string.Join(",", rules) + "|Windows|" + DeviceClassWin + "|" + ScanPolicyWin + "|" + ts;
            string sig = HmacSha256Hex(_config.DeviceSecret, sigMsg);
            string payload = BuildHeartbeatJson(name, mc, score, level, rules, challenge, ts, sig);
            using var req = new HttpRequestMessage(HttpMethod.Post, host + "/api/client/heartbeat");
            req.Headers.TryAddWithoutValidation("X-Client-Key", key);
            req.Content = new StringContent(payload, Encoding.UTF8, "application/json");
            using var res = await _http.SendAsync(req);
            int code = (int)res.StatusCode;
            string body = await res.Content.ReadAsStringAsync();
            bool okBody = false;
            try
            {
                using var jd = JsonDocument.Parse(body ?? "");
                okBody = jd.RootElement.ValueKind == JsonValueKind.Object
                    && jd.RootElement.TryGetProperty("ok", out var okp) && okp.ValueKind == JsonValueKind.True;
            }
            catch { }
            if (code == 200 && okBody)
            {
                var now = DateTime.Now;
                _lastHeartbeatAt = now;
                _connectedAt ??= now;
                string tm = now.ToString("HH:mm:ss");
                SetStatus("连接成功 · 保护中（服务器已确认 " + tm + "）", "ok");
                Log("连接成功：服务器已确认玩家 " + snap.Name + " 的专用客户端在线");
                if (!_connectNotified)
                {
                    _connectNotified = true;
                    Post(new { type = "connected", name = snap.Name });
                }
                return true;
            }
            if (code == 401)
            {
                string err = JsonStr(body, "error");
                if (err.Contains("签名") || err.Contains("challenge") || err.Contains("ts"))
                {
                    // 设备密钥失效（换机/被重置/本地凭据损坏）：清除本地密钥，下一轮自动重新注册设备（与 jar / Android 统一）
                    lock (_sync) { _config.DeviceSecret = ""; _config.Save(); }
                    SetStatus("心跳校验失败（401）：" + Abbreviate(err, 36) + " · 将自动重新注册设备", "error");
                    Log("心跳失败 401（设备密钥/签名不符）：已清除本地设备密钥，下一轮自动重新注册：" + Abbreviate(err, 160));
                }
                else
                {
                    SetStatus("连接被拒：客户端密钥无效（401）", "error");
                    Log("心跳失败 401：客户端密钥与服务器 CLIENT_KEY 不一致，请联系服主");
                }
            }
            else if (code == 403 && !string.IsNullOrEmpty(body) && (body.Contains("CLOUD_BANNED") || body.Contains("云端拉黑")))
            {
                SetStatus("此设备已被云端拉黑（检测到外挂环境）", "error");
                Log("心跳被拒 403：客户端扫描检出外挂/注入环境，已云端拉黑：" + Abbreviate(body, 160));
            }
            else if (code == 403 && !string.IsNullOrEmpty(body) && (body.Contains("HWID_BANNED") || body.Contains("此设备已被封禁")))
            {
                SetStatus("此设备已被封禁（机器码封禁）", "error");
                Log("心跳被拒 403：此设备已被封禁：" + Abbreviate(body, 160));
            }
            else if (code == 403)
            {
                SetStatus("服务端未启用专用客户端门控（403）", "error");
                Log("心跳失败 403：服务端未配置 CLIENT_KEY，请联系服主");
            }
            else if (code == 409)
            {
                SetStatus("设备校验未通过（409）：" + Abbreviate(body, 60), "error");
                Log("心跳被拒 409：" + Abbreviate(body, 160));
            }
            else if (code == 400 && !string.IsNullOrEmpty(body) && (body.Contains("machineCode") || body.Contains("score") || body.Contains("规则") || body.Contains("校验")))
            {
                SetStatus("客户端上报被服务端拒绝（400）", "error");
                Log("心跳失败 400（服务端校验上报数据）：" + Abbreviate(body, 160));
            }
            else
            {
                SetStatus("保护中 · 心跳异常 HTTP " + code, "warn");
                Log("心跳失败 HTTP " + code + "：" + Abbreviate(body, 140));
            }
            return false;
        }
        catch (Exception ex)
        {
            SetStatus("保护中 · 暂时连不上服务器（将自动重试）", "warn");
            Log("心跳异常：" + ex.Message);
            return false;
        }
    }

    private async Task SendOfflineAsync()
    {
        try
        {
            string name = _config.Name, host = AppConfig.NormalizeHost(_config.Host), key = _config.ClientKey;
            if (string.IsNullOrWhiteSpace(name) || string.IsNullOrWhiteSpace(host) || string.IsNullOrWhiteSpace(key)) return;
            using var req = new HttpRequestMessage(HttpMethod.Post, host + "/api/client/offline");
            req.Headers.TryAddWithoutValidation("X-Client-Key", key);
            req.Content = new StringContent(JsonSerializer.Serialize(new { name }, JsonOpts), Encoding.UTF8, "application/json");
            using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(6));
            using var res = await _http.SendAsync(req, cts.Token);
        }
        catch { }
    }

    private void SendOfflineWait(int timeoutMs)
    {
        try
        {
            string name = _config.Name, host = AppConfig.NormalizeHost(_config.Host), key = _config.ClientKey;
            if (string.IsNullOrWhiteSpace(name) || string.IsNullOrWhiteSpace(host) || string.IsNullOrWhiteSpace(key)) return;
            using var req = new HttpRequestMessage(HttpMethod.Post, host + "/api/client/offline");
            req.Headers.TryAddWithoutValidation("X-Client-Key", key);
            req.Content = new StringContent(JsonSerializer.Serialize(new { name }, JsonOpts), Encoding.UTF8, "application/json");
            using var cts = new CancellationTokenSource(timeoutMs);
            _http.Send(req, cts.Token);
        }
        catch { }
    }

    // ─────────────────────────────────────────────────────────── 本机扫描

    private async Task ScanNowAsync(bool verbose)
    {
        try
        {
            string gamePath = _config.MinecraftPath;
            var result = await Task.Run(() => DesktopScanner.Scan(gamePath));
            try { SelfGuard.Apply(result); } catch { }
            _scan = result;
            int n = result.Items.Count;
            Log("本机扫描完成：score=" + result.Score + " level=" + result.Level + " 命中 " + n + " 项");
            if (verbose)
            {
                Log("—— 本机检测报告 ——");
                foreach (string line in result.SummaryText.Split('\n'))
                    Log("  " + line.TrimEnd('\r'));
            }
            SendScan();
        }
        catch (Exception ex)
        {
            Log("本机扫描失败：" + ex.Message);
        }
    }

    // ─────────────────────────────────────────────────────────── 启动游戏 / 配置目录

    private void BrowseGame()
    {
        using var dlg = new OpenFileDialog
        {
            Title = "选择 Minecraft 基岩版可执行文件（Windows: Minecraft.Windows.exe）",
            Filter = "Minecraft 可执行文件 (*.exe)|*.exe|所有文件 (*.*)|*.*",
            CheckFileExists = true,
        };
        try
        {
            if (!string.IsNullOrWhiteSpace(_config.MinecraftPath) && File.Exists(_config.MinecraftPath))
                dlg.InitialDirectory = Path.GetDirectoryName(_config.MinecraftPath);
        }
        catch { }
        if (dlg.ShowDialog(this) != DialogResult.OK) return;
        _config.MinecraftPath = dlg.FileName;
        _config.Save();
        Log("已选择游戏路径：" + dlg.FileName);
        SendConfig();
    }

    private void LaunchMinecraft()
    {
        try
        {
            string path = _config.MinecraftPath;
            if (!string.IsNullOrWhiteSpace(path) && File.Exists(path))
            {
                Process.Start(new ProcessStartInfo(path)
                {
                    WorkingDirectory = Path.GetDirectoryName(Path.GetFullPath(path)) ?? "",
                    UseShellExecute = true,
                });
                Log("已启动 Minecraft：" + path);
                return;
            }
            Process.Start(new ProcessStartInfo("explorer.exe", @"shell:AppsFolder\Microsoft.MinecraftUWP_8wekyb3d8bbwe!App")
            {
                UseShellExecute = true,
            });
            Log("已尝试启动商店版 Minecraft 基岩版（若未打开请点「浏览…」选择 Minecraft.Windows.exe）");
        }
        catch (Exception ex)
        {
            Log("启动 Minecraft 失败：" + ex.Message);
        }
    }

    private void OpenConfigDir()
    {
        try
        {
            if (File.Exists(_config.FilePath))
                Process.Start(new ProcessStartInfo("explorer.exe", "/select,\"" + _config.FilePath + "\"") { UseShellExecute = true });
            else
                Process.Start(new ProcessStartInfo("explorer.exe", AppContext.BaseDirectory) { UseShellExecute = true });
        }
        catch { }
    }

    // ─────────────────────────────────────────────────────────── 自检

    private void UiTestFinish(bool ok, string error)
    {
        try
        {
            var payload = new
            {
                ok,
                bridge = ok,
                webview2 = CoreWebView2Environment.GetAvailableBrowserVersionString(),
                version = Version,
                error = error ?? "",
                configPath = _config.FilePath,
                nav = _navInfo,
                diag = _diag.ToArray(),
            };
            File.WriteAllText(_uiTestOut, JsonSerializer.Serialize(payload, JsonOpts), new UTF8Encoding(false));
        }
        catch { }
        BeginInvoke(() => { _closing = true; Close(); });
    }

    private async Task DumpPageStateAsync()
    {
        try
        {
            if (_web.CoreWebView2 == null) { Diag("page=no core"); return; }
            string r = await _web.CoreWebView2.ExecuteScriptAsync("(document.title||'')+' | '+(location.href||'')+' | '+(document.body?document.body.innerText.slice(0,120):'nobody')");
            Diag("page=" + r);
        }
        catch (Exception ex) { Diag("dump failed: " + ex.Message); }
    }

    /// <summary>端到端自检：页面里填表 → 点「开始保护」→ 等真实心跳返回 → 看「连接成功」弹窗 → 停止保护。</summary>
    private async Task RunE2EAsync()
    {
        var res = new Dictionary<string, object> { ["ok"] = false };
        try
        {
            await Task.Delay(500);
            string hostLit = JsonSerializer.Serialize(_config.Host);
            await _web.CoreWebView2.ExecuteScriptAsync(
                "(function(){document.getElementById('inName').value='TestPlayer';document.getElementById('inHost').value=" + hostLit +
                ";document.getElementById('inKey').value='test-key';document.getElementById('btnStart').click();return 1;})()");
            bool modalShown = false;
            string status = "";
            for (int i = 0; i < 40; i++)
            {
                await Task.Delay(250);
                string raw = await _web.CoreWebView2.ExecuteScriptAsync(
                    "JSON.stringify({s:document.getElementById('statusText').textContent,m:document.getElementById('modal').classList.contains('show'),n:document.getElementById('modalName').textContent,logs:document.querySelectorAll('#paneLog span').length,sub:document.getElementById('statusSub').textContent})");
                string json = JsonSerializer.Deserialize<string>(raw);
                using var d = JsonDocument.Parse(json);
                status = d.RootElement.GetProperty("s").GetString();
                modalShown = d.RootElement.GetProperty("m").GetBoolean();
                if (modalShown)
                {
                    res["modalName"] = d.RootElement.GetProperty("n").GetString();
                    res["logLines"] = d.RootElement.GetProperty("logs").GetInt32();
                    res["statusSub"] = d.RootElement.GetProperty("sub").GetString();
                    break;
                }
            }
            res["modalShown"] = modalShown;
            res["statusConnected"] = status;
            await _web.CoreWebView2.ExecuteScriptAsync("document.getElementById('modalOk').click();document.getElementById('btnStop').click();");
            await Task.Delay(400);
            res["modalHiddenAfterStop"] = !JsonSerializer.Deserialize<bool>(await _web.CoreWebView2.ExecuteScriptAsync("document.getElementById('modal').classList.contains('show')"));
            res["statusAfterStop"] = JsonSerializer.Deserialize<string>(await _web.CoreWebView2.ExecuteScriptAsync("document.getElementById('statusText').textContent"));
            res["scanScore"] = JsonSerializer.Deserialize<string>(await _web.CoreWebView2.ExecuteScriptAsync("document.getElementById('scanScore').textContent"));
            res["ok"] = modalShown;
        }
        catch (Exception ex)
        {
            res["error"] = ex.Message;
        }
        try
        {
            File.WriteAllText(_uiTestOut, JsonSerializer.Serialize(res, JsonOpts), new UTF8Encoding(false));
        }
        catch { }
        BeginInvoke(() => { _closing = true; Close(); });
    }

    private void StartUiTestWatchdog()
    {
        _uiTimer = new System.Windows.Forms.Timer { Interval = 20000 };
        _uiTimer.Tick += async (_, _) =>
        {
            _uiTimer.Stop();
            if (_webReady) return;
            await DumpPageStateAsync();
            UiTestFinish(false, "页面 20 秒内未通过 bridge 发来 ready（WebView2 未加载成功）");
        };
        _uiTimer.Start();
    }

    private static string Abbreviate(string s, int max)
    {
        if (s == null) return "";
        string t = s.Replace('\n', ' ').Trim();
        return t.Length <= max ? t : t[..max] + "…";
    }
}
