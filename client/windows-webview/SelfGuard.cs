using System.Diagnostics;
using System.Runtime.InteropServices;

namespace BedrockAC.Client;

/// <summary>
/// 客户端自保护（加固）：检测调试器 / WebView2 远程调试参数 / 注入框架模块。
/// 复用现有规则目录 dbg.api(35) 与 hook.maps(40)，不新增规则 ID；已命中同规则不重复计分。
/// </summary>
internal static class SelfGuard
{
    [DllImport("kernel32.dll")]
    private static extern bool IsDebuggerPresent();

    [DllImport("kernel32.dll")]
    private static extern bool CheckRemoteDebuggerPresent(IntPtr hProcess, out bool pbDebuggerPresent);

    [DllImport("kernel32.dll")]
    private static extern IntPtr GetCurrentProcess();

    private static readonly string[] HookModuleTokens =
    {
        "frida", "gadget", "xposed", "cycript", "substrate", "lunarhack", "horion", "ambrosial",
    };

    public static void Apply(DesktopScanner.ScanResult r)
    {
        if (r == null) return;
        try
        {
            bool dbg = false;
            string why = "";
            try { if (IsDebuggerPresent()) { dbg = true; why = "IsDebuggerPresent"; } } catch { }
            try
            {
                if (CheckRemoteDebuggerPresent(GetCurrentProcess(), out bool remote) && remote)
                {
                    dbg = true; why = "CheckRemoteDebuggerPresent";
                }
            }
            catch { }
            try { if (Debugger.IsAttached) { dbg = true; why = "Debugger.IsAttached"; } } catch { }
            try
            {
                string envArgs = Environment.GetEnvironmentVariable("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS") ?? "";
                if (envArgs.Contains("--remote-debugging", StringComparison.OrdinalIgnoreCase)
                    || envArgs.Contains("--auto-open-devtools", StringComparison.OrdinalIgnoreCase))
                {
                    dbg = true; why = "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS";
                }
            }
            catch { }
            if (dbg) DesktopScanner.AddHit(r, "dbg.api", 35, "检测到调试器或调试参数（" + why + "）");

            var mods = new List<string>();
            try
            {
                using var self = Process.GetCurrentProcess();
                foreach (ProcessModule m in self.Modules)
                {
                    string n = (m.ModuleName ?? "").ToLowerInvariant();
                    if (n.Length > 0 && HookModuleTokens.Any(t => n.Contains(t)) && !mods.Contains(n)) mods.Add(n);
                }
            }
            catch { }
            if (mods.Count > 0)
                DesktopScanner.AddHit(r, "hook.maps", 40, "客户端进程加载注入框架模块: " + string.Join(", ", mods));
        }
        catch { }
    }
}
