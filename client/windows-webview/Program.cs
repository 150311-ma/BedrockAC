using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;

namespace BedrockAC.Client;

internal static class Program
{
    [STAThread]
    private static int Main(string[] args)
    {
        string configOverride = null, selfTestOut = null, uiTestOut = null;
        bool devTools = false, uiE2E = false, autoUpdate = true;
        for (int i = 0; i < args.Length; i++)
        {
            switch (args[i])
            {
                case "--devtools": devTools = true; break;
                case "--e2e": uiE2E = true; break;
                case "--config": if (i + 1 < args.Length) configOverride = args[++i]; break;
                case "--selftest": if (i + 1 < args.Length) selfTestOut = args[++i]; break;
                case "--uitest": if (i + 1 < args.Length) uiTestOut = args[++i]; break;
                case "--no-auto-update": autoUpdate = false; break;
                case "--apply-update":
                    // 独立更新进程模式：--apply-update <zip> <targetDir> <parentPid>
                    if (i + 3 < args.Length && int.TryParse(args[i + 3], out int ppid))
                        return Updater.ApplyUpdate(args[i + 1], args[i + 2], ppid);
                    return 2;
            }
        }

        string configPath = AppConfig.ResolveConfigPath(configOverride);

        if (!string.IsNullOrEmpty(selfTestOut))
        {
            var cfg = AppConfig.Load(configPath);
            var scan = DesktopScanner.Scan(cfg.MinecraftPath);
            try { SelfGuard.Apply(scan); } catch { }
            var payload = new
            {
                ok = true,
                version = MainForm.Version,
                clientVersion = MainForm.ClientVersion,
                platform = "Windows",
                score = scan.Score,
                level = scan.Level,
                rules = scan.Items.Select(h => new { rule = h.Rule, weight = h.Weight, detail = h.Detail }).ToArray(),
                memorySelfTest = DesktopScanner.SignatureSelfTest(),
                machineCode = MachineId.Code(),
                deviceSecretLoaded = !string.IsNullOrWhiteSpace(cfg.DeviceSecret),
                configPath,
            };
            var opts = new JsonSerializerOptions { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping, WriteIndented = true };
            File.WriteAllText(selfTestOut, JsonSerializer.Serialize(payload, opts), new UTF8Encoding(false));
            return 0;
        }

        var config = AppConfig.Load(configPath);
        Application.SetHighDpiMode(HighDpiMode.PerMonitorV2);
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Application.Run(new MainForm(config, devTools, uiTestOut, uiE2E, autoUpdate));
        return 0;
    }
}
