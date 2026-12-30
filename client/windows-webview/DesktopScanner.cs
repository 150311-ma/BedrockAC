using System.Diagnostics;

namespace BedrockAC.Client;

/// <summary>
/// 本机环境检测（C# 原生版，规则/权重与 Java 核心 DesktopChecks 保持一致）：
///   desk.preload(45)   注入型环境变量 LD_PRELOAD / DYLD_INSERT_LIBRARIES / WINEDLLOVERRIDES / -javaagent
///   desk.tool(40)      本机在跑内存修改/调试/注入工具（Cheat Engine、x64dbg、IDA、Frida…）
///   desk.proxy_dll(40) 程序/游戏目录放了代理 DLL（dinput8.dll、version.dll、winmm.dll…）
///   desk.emulator(20)  桌面在跑 Android 模拟器/投屏（MuMu、Nox、BlueStacks、LDPlayer…）
/// 只读检查，不碰游戏进程内存。
/// </summary>
internal static class DesktopScanner
{
    public sealed record Hit(string Rule, int Weight, string Detail);

    public sealed class ScanResult
    {
        public int Score;
        public string Level = "clean";
        public List<Hit> Items = new();
        public DateTime At = DateTime.Now;
        public string SummaryText = "";
    }

    public static readonly string[] ProxyDlls =
    {
        "dinput8.dll", "version.dll", "winmm.dll", "dxgi.dll", "dsound.dll", "d3d9.dll",
        "d3d11.dll", "d3d12.dll", "opengl32.dll", "xinput1_3.dll", "xinput1_4.dll",
        "xinput9_1_0.dll", "d3dcompiler_47.dll", "ucrtbase.dll", "vcruntime140.dll",
        "msvcp140.dll", "dbghelp.dll", "winsta.dll", "nvngx.dll", "secur32.dll",
    };

    public static readonly string[] ToolTokens =
    {
        "cheatengine", "cheat engine", "x64dbg", "x32dbg", "ollydbg", "ida64", "idaq64",
        "idaq.exe", "idaw.exe", "ida.exe", "frida", "systeminformer", "processhacker",
        "procexp64", "procexp.exe", "artmoney", "scylla", "x64netdumper", "megadumper",
        "lunarhack", "horion", "ambrosial", "packetlogger", "wireshark", "httpdebugger",
    };

    public static readonly string[] EmulatorTokens =
    {
        "mumuplayer", "mumunemu", "mumu", "nox.exe", "noxplayer", "bluestacks", "hd-player",
        "ldplayer", "dnplayer", "memu", "microvirt", "genymotion", "playcover", "nox_main",
    };

    private static readonly Dictionary<string, int> Weights = new()
    {
        ["desk.preload"] = 45,
        ["desk.tool"] = 40,
        ["desk.proxy_dll"] = 40,
        ["desk.emulator"] = 20,
        ["mem.elf"] = 60,
        ["mem.hook"] = 55,
        ["mem.hidden"] = 45,
        ["mem.exec"] = 50,
    };

    /// <summary>纯函数：喂进环境变量、进程名、目录文件名，返回命中规则（与 Java DesktopChecks.evaluate 同口径）。</summary>
    public static List<Hit> Evaluate(IDictionary<string, string> env, IEnumerable<string> processNames, IEnumerable<string> filesInDirs)
    {
        var hits = new List<Hit>();
        var up = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        if (env != null)
            foreach (var kv in env) up[kv.Key ?? ""] = kv.Value ?? "";

        // 1) 注入型环境变量
        var preload = new List<string>();
        void AddIf(string key, bool cond)
        {
            if (cond && up.TryGetValue(key, out string v) && !string.IsNullOrWhiteSpace(v))
                preload.Add(key + "=" + Crop(v));
        }
        AddIf("LD_PRELOAD", up.ContainsKey("LD_PRELOAD"));
        AddIf("DYLD_INSERT_LIBRARIES", up.ContainsKey("DYLD_INSERT_LIBRARIES"));
        if (up.TryGetValue("WINEDLLOVERRIDES", out string wine) && !string.IsNullOrWhiteSpace(wine)
            && !string.Equals(wine.Trim(), "d3d11=n;d3d10=n;dxgi=n;d3d9=n", StringComparison.OrdinalIgnoreCase))
            preload.Add("WINEDLLOVERRIDES=" + Crop(wine));
        foreach (string key in new[] { "JAVA_TOOL_OPTIONS", "_JAVA_OPTIONS" })
        {
            if (up.TryGetValue(key, out string v) && v != null)
            {
                string low = v.ToLowerInvariant();
                if (low.Contains("-javaagent") || low.Contains("-agentpath") || low.Contains("-agentlib"))
                    preload.Add(key + "=" + Crop(v));
            }
        }
        if (preload.Count > 0)
            hits.Add(new Hit("desk.preload", Weights["desk.preload"], "注入型环境变量: " + string.Join("; ", preload)));

        // 2) 调试/修改/注入工具 + 模拟器进程
        var tools = new List<string>();
        var emus = new List<string>();
        foreach (string raw in processNames ?? Array.Empty<string>())
        {
            if (string.IsNullOrWhiteSpace(raw)) continue;
            string low = BaseName(raw).ToLowerInvariant();
            if (low == "javaw.exe" || low == "java" || low == "java.exe") continue;
            if (tools.Count < 4 && ToolTokens.Any(t => low.Contains(t))) { if (!tools.Contains(low)) tools.Add(low); }
            if (emus.Count < 4 && EmulatorTokens.Any(t => low.Contains(t))) { if (!emus.Contains(low)) emus.Add(low); }
        }
        if (tools.Count > 0)
            hits.Add(new Hit("desk.tool", Weights["desk.tool"], "运行中的调试/修改/注入工具: " + string.Join(", ", tools)));
        if (emus.Count > 0)
            hits.Add(new Hit("desk.emulator", Weights["desk.emulator"], "桌面运行中的模拟器: " + string.Join(", ", emus)));

        // 3) 程序/游戏目录里的代理 DLL
        var proxies = new List<string>();
        foreach (string raw in filesInDirs ?? Array.Empty<string>())
        {
            if (raw == null) continue;
            string low = BaseName(raw).ToLowerInvariant();
            if (ProxyDlls.Contains(low) && !proxies.Contains(low)) proxies.Add(low);
        }
        if (proxies.Count > 0)
            hits.Add(new Hit("desk.proxy_dll", Weights["desk.proxy_dll"], "程序/游戏目录存在代理 DLL: " + string.Join(", ", proxies)));

        return hits;
    }

    public static ScanResult Scan(string minecraftPath)
    {
        var env = new Dictionary<string, string>();
        foreach (System.Collections.DictionaryEntry kv in Environment.GetEnvironmentVariables())
            env[Convert.ToString(kv.Key)] = Convert.ToString(kv.Value);

        var procs = new List<string>();
        foreach (var p in Process.GetProcesses())
        {
            try
            {
                string n = p.ProcessName;
                if (!string.IsNullOrWhiteSpace(n)) procs.Add(n + ".exe");
            }
            catch { }
            finally { try { p.Dispose(); } catch { } }
        }

        var files = new List<string>();
        var dirs = new List<string> { AppContext.BaseDirectory };
        try
        {
            if (!string.IsNullOrWhiteSpace(minecraftPath))
            {
                string gp = Path.GetFullPath(minecraftPath);
                string dir = Directory.Exists(gp) ? gp : Path.GetDirectoryName(gp);
                if (!string.IsNullOrEmpty(dir) && Directory.Exists(dir)) dirs.Add(dir);
            }
        }
        catch { }
        foreach (string d in dirs.Distinct(StringComparer.OrdinalIgnoreCase))
        {
            try { foreach (string f in Directory.EnumerateFileSystemEntries(d)) files.Add(Path.GetFileName(f)); }
            catch { }
        }

        var items = Evaluate(env, procs, files);
        // 内存扫描（ACE ms_scan_* 口径）：Minecraft 进程私有可执行内存 / RWX / 注入模块；没在跑或没权限时返回空，不误报
        try { items.AddRange(MemoryScan.Scan()); } catch { }
        int score = Math.Min(100, items.Sum(i => i.Weight));
        string level = score >= 70 ? "block" : score >= 40 ? "review" : score >= 15 ? "notice" : "clean";
        var r = new ScanResult { Score = score, Level = level, Items = items, At = DateTime.Now };
        r.SummaryText = BuildSummary(r);
        return r;
    }

    /// <summary>补一条命中（同规则已命中则跳过）并按总分重算 level / 摘要。</summary>
    public static void AddHit(ScanResult r, string rule, int weight, string detail)
    {
        if (r == null || string.IsNullOrEmpty(rule)) return;
        if (r.Items.Any(i => i.Rule == rule)) return;
        r.Items.Add(new Hit(rule, weight, detail));
        Recalc(r);
    }

    public static void Recalc(ScanResult r)
    {
        if (r == null) return;
        r.Score = Math.Min(100, r.Items.Sum(i => i.Weight));
        r.Level = r.Score >= 70 ? "block" : r.Score >= 40 ? "review" : r.Score >= 15 ? "notice" : "clean";
        r.SummaryText = BuildSummary(r);
    }

    /// <summary>保护期间的周期内存复扫：用最新的内存类命中替换旧的内存类命中（mem.*），有变化返回 true。</summary>
    public static bool MergeMemoryHits(ScanResult r, List<Hit> memHits)
    {
        if (r == null) return false;
        var owned = new[] { "mem.elf", "mem.hook", "mem.hidden", "mem.exec" };
        var before = r.Items.Where(i => owned.Contains(i.Rule)).Select(i => i.Rule + "|" + i.Weight + "|" + i.Detail).ToList();
        r.Items.RemoveAll(i => owned.Contains(i.Rule));
        if (memHits != null)
        {
            foreach (var h in memHits)
            {
                if (h == null || owned.Contains(h.Rule) == false) continue;
                if (!r.Items.Any(i => i.Rule == h.Rule && i.Detail == h.Detail)) r.Items.Add(h);
            }
        }
        var after = r.Items.Where(i => owned.Contains(i.Rule)).Select(i => i.Rule + "|" + i.Weight + "|" + i.Detail).ToList();
        if (before.SequenceEqual(after)) return false;
        Recalc(r);
        return true;
    }

    /// <summary>内存特征引擎自检（selftest 用）：合成 ELF/特征串/UTF-16LE/普通文本必须符合预期。</summary>
    public static bool SignatureSelfTest() => MemoryScan.SignatureSelfTest();

    public static string BuildSummary(ScanResult r)
    {
        var sb = new System.Text.StringBuilder();
        sb.Append("side=client score=").Append(r.Score).Append(" level=").Append(r.Level).Append(" rules=").Append(r.Items.Count);
        foreach (var h in r.Items)
            sb.Append("\n  - ").Append(h.Rule).Append(" (+").Append(h.Weight).Append(") ").Append(h.Detail);
        return sb.ToString();
    }

    private static string BaseName(string path)
    {
        if (string.IsNullOrEmpty(path)) return "";
        int i = Math.Max(path.LastIndexOf('/'), path.LastIndexOf('\\'));
        return i >= 0 ? path[(i + 1)..] : path;
    }

    private static string Crop(string s)
    {
        string t = (s ?? "").Trim();
        return t.Length > 96 ? t[..96] + "…" : t;
    }
}
