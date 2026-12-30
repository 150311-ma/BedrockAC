using System.Text;

namespace BedrockAC.Client;

/// <summary>
/// 客户端配置：与 jar 版共用同一份 client.properties（name / host / clientKey / minecraftPath / heartbeatSeconds），
/// 放在 exe 同目录；exe 目录不可写时退到 %LOCALAPPDATA%\BedrockAC-Client\。
/// </summary>
internal sealed class AppConfig
{
    public const string DefaultHost = "bans.example.com";
    public const int DefaultHeartbeatSeconds = 300;

    public string Name = "";
    public string Host = DefaultHost;
    public string ClientKey = "";
    public string MinecraftPath = "";
    public string DeviceSecret = "";
    public string Channel = "";
    public int HeartbeatSeconds = DefaultHeartbeatSeconds;

    public string FilePath { get; private set; } = "";

    public static string ResolveConfigPath(string overridePath)
    {
        if (!string.IsNullOrWhiteSpace(overridePath)) return Path.GetFullPath(overridePath);
        string env = Environment.GetEnvironmentVariable("BEDROCKAC_CLIENT_CONFIG");
        if (!string.IsNullOrWhiteSpace(env)) return Path.GetFullPath(env);
        string beside = Path.Combine(AppContext.BaseDirectory, "client.properties");
        if (File.Exists(beside)) return beside;
        if (IsDirectoryWritable(AppContext.BaseDirectory)) return beside;
        string fallbackDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "BedrockAC-Client");
        Directory.CreateDirectory(fallbackDir);
        return Path.Combine(fallbackDir, "client.properties");
    }

    private static bool IsDirectoryWritable(string dir)
    {
        try
        {
            string probe = Path.Combine(dir, ".write-probe-" + Guid.NewGuid().ToString("N"));
            File.WriteAllText(probe, "x");
            File.Delete(probe);
            return true;
        }
        catch { return false; }
    }

    public static AppConfig Load(string configPath)
    {
        var cfg = new AppConfig { FilePath = configPath };
        if (!File.Exists(configPath)) return cfg;
        string legacySecret = "";
        string sealedSecret = "";
        try
        {
            foreach (string raw in File.ReadAllLines(configPath, Encoding.UTF8))
            {
                string line = raw.Trim();
                if (line.Length == 0 || line[0] == '#' || line[0] == '!') continue;
                int eq = line.IndexOf('=');
                if (eq <= 0) continue;
                string key = line[..eq].Trim();
                string val = line[(eq + 1)..].Trim();
                switch (key)
                {
                    case "name": cfg.Name = val; break;
                    case "host": cfg.Host = val.Length == 0 ? DefaultHost : NormalizeHost(val); break;
                    case "clientKey": cfg.ClientKey = val; break;
                    case "minecraftPath": cfg.MinecraftPath = val; break;
                    case "deviceSecret": legacySecret = val; break;
                    case "deviceSecretEnc": sealedSecret = val; break;
                    case "channel": cfg.Channel = val.Trim().ToLowerInvariant(); break;
                    case "heartbeatSeconds":
                        if (int.TryParse(val, out int sec) && sec >= 30) cfg.HeartbeatSeconds = sec;
                        break;
                }
            }
        }
        catch { /* 配置坏了退回默认，不拖崩客户端 */ }
        // 设备凭据静态保护（v1: AES-GCM 绑定本机机器码）；旧版明文兼容并会在下次保存时迁移
        if (SecretBox.IsSealed(sealedSecret))
        {
            string dec = SecretBox.Decrypt(sealedSecret, MachineId.Code());
            cfg.DeviceSecret = dec ?? "";
        }
        else
        {
            cfg.DeviceSecret = legacySecret;
        }
        // 安装目录被整个删掉重装（卸载重装 / 旧安装程序覆盖）时 client.properties 会丢；
        // 设备密钥另存一份在 %LOCALAPPDATA%\BedrockAC-Client\identity.dat（同样用机器码封存），
        // 能恢复就不用重新 enroll（否则服务端 409 DEVICE_ALREADY_ENROLLED，必须管理员重置）
        if (string.IsNullOrWhiteSpace(cfg.DeviceSecret))
        {
            string restored = ReadBackupSecret();
            if (!string.IsNullOrWhiteSpace(restored)) cfg.DeviceSecret = restored;
        }
        return cfg;
    }

    /// <summary>设备凭据备份文件（位于安装目录之外，卸载安装目录不会删除）。</summary>
    public static string IdentityBackupPath()
    {
        // 自动化测试可指定独立备份文件，避免把假面板签发的测试密钥写进用户真实凭据
        string over = Environment.GetEnvironmentVariable("BEDROCKAC_IDENTITY_BACKUP");
        if (!string.IsNullOrWhiteSpace(over)) return Path.GetFullPath(over);
        string dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "BedrockAC-Client");
        return Path.Combine(dir, "identity.dat");
    }

    private static string ReadBackupSecret()
    {
        try
        {
            string p = IdentityBackupPath();
            if (!File.Exists(p)) return "";
            string sealedStr = File.ReadAllText(p, Encoding.UTF8).Trim();
            if (!SecretBox.IsSealed(sealedStr)) return "";
            return SecretBox.Decrypt(sealedStr, MachineId.Code()) ?? "";
        }
        catch { return ""; }
    }

    private static void WriteBackupSecret(string sealedStr)
    {
        try
        {
            string p = IdentityBackupPath();
            if (string.IsNullOrEmpty(sealedStr))
            {
                if (File.Exists(p)) File.Delete(p);
                return;
            }
            string dir = Path.GetDirectoryName(p);
            if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
            File.WriteAllText(p, sealedStr, new UTF8Encoding(false));
        }
        catch { }
    }

    public string EffectiveChannel()
    {
        string c = (Channel ?? "").Trim().ToLowerInvariant();
        if (c == "personal" || c == "server" || c == "public") return c;
        if (string.IsNullOrWhiteSpace(ClientKey) || ClientKey.StartsWith("YOUR_", StringComparison.OrdinalIgnoreCase)
            || string.Equals(NormalizeHost(Host), "https://bans.example.com", StringComparison.OrdinalIgnoreCase)) return "public";
        return string.IsNullOrWhiteSpace(Name) ? "server" : "personal";
    }

    public bool Save()
    {
        try
        {
            Host = NormalizeHost(Host);
            string dir = Path.GetDirectoryName(FilePath);
            if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
            var sb = new StringBuilder();
            sb.AppendLine("#BedrockAC dedicated client config");
            sb.AppendLine("#" + DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss"));
            sb.AppendLine("name=" + Name);
            sb.AppendLine("host=" + Host);
            sb.AppendLine("clientKey=" + ClientKey);
            sb.AppendLine("minecraftPath=" + MinecraftPath);
            string sealedOut = "";
            if (!string.IsNullOrWhiteSpace(DeviceSecret))
            {
                string enc = SecretBox.Encrypt(DeviceSecret, MachineId.Code());
                if (enc.Length > 0) { sb.AppendLine("deviceSecretEnc=" + enc); sealedOut = enc; }
                else sb.AppendLine("deviceSecret=" + DeviceSecret);
            }
            sb.AppendLine("heartbeatSeconds=" + HeartbeatSeconds);
            File.WriteAllText(FilePath, sb.ToString(), new UTF8Encoding(false));
            WriteBackupSecret(sealedOut);
            return true;
        }
        catch { return false; }
    }

    public static string NormalizeHost(string raw)
    {
        string h = (raw ?? "").Trim();
        if (h.Length == 0) return "";
        if (!h.StartsWith("http://", StringComparison.OrdinalIgnoreCase) && !h.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
            h = "https://" + h;
        return h.TrimEnd('/');
    }

    public AppConfig Clone() => new()
    {
        Name = Name, Host = Host, ClientKey = ClientKey,
        MinecraftPath = MinecraftPath, DeviceSecret = DeviceSecret, HeartbeatSeconds = HeartbeatSeconds, FilePath = FilePath,
    };
}
