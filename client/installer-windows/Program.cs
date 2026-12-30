using System.IO.Compression;
using System.Reflection;
using Microsoft.Win32;
using System.Drawing;
using System.Windows.Forms;

namespace BedrockAC.Installer;

internal static class Program
{
    [STAThread]
    static int Main(string[] args)
    {
        bool silent = args.Any(a => a == "--silent");
        bool noShortcuts = args.Any(a => a == "--no-shortcuts") || silent;
        string dirArg = null;
        for (int i = 0; i < args.Length - 1; i++) if (args[i] == "--dir") dirArg = args[i + 1];
        string dest = string.IsNullOrWhiteSpace(dirArg)
            ? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "BedrockAC-Client")
            : dirArg;
        if (silent)
        {
            try { InstallerCore.Install(dest, !noShortcuts, false, null); return 0; }
            catch (Exception ex) { try { File.WriteAllText(Path.Combine(Path.GetTempPath(), "BedrockAC-Install.log"), "FAIL\n" + ex.Message); } catch { } return 1; }
        }
        ApplicationConfiguration.Initialize();
        Application.Run(new InstallForm(dest));
        return 0;
    }
}

internal static class InstallerCore
{
    public static void Install(string dest, bool shortcuts, bool launch, Action<int, string> progress)
    {
        progress?.Invoke(3, "准备解压安装包…");
        // 覆盖安装：保留已有 client.properties（玩家名 / 服务器 / 客户端密钥 / 设备凭据 deviceSecretEnc），
        // 否则重装等于清空设备密钥 → 重新 enroll 会被服务端 409 DEVICE_ALREADY_ENROLLED 拒掉，看起来像「设备码变了」
        byte[] oldConfig = null;
        if (Directory.Exists(dest))
        {
            try
            {
                string oldCfg = Path.Combine(dest, "client.properties");
                if (File.Exists(oldCfg)) oldConfig = File.ReadAllBytes(oldCfg);
            }
            catch { oldConfig = null; }
            try { Directory.Delete(dest, true); }
            catch (Exception ex) { throw new IOException("无法清理旧安装目录（客户端是否正在运行？）：" + ex.Message); }
        }
        Directory.CreateDirectory(dest);
        var asm = Assembly.GetExecutingAssembly();
        using Stream rs = asm.GetManifestResourceStream("payload.zip") ?? throw new InvalidOperationException("安装包内缺少 payload.zip");
        using var za = new ZipArchive(rs, ZipArchiveMode.Read);
        int total = Math.Max(1, za.Entries.Count), done = 0;
        foreach (var e in za.Entries)
        {
            string name = e.FullName.Replace('/', Path.DirectorySeparatorChar);
            const string top = "BedrockAC-Client-win" + "\\";
            if (name.StartsWith(top, StringComparison.OrdinalIgnoreCase)) name = name.Substring(top.Length);
            if (string.IsNullOrWhiteSpace(name)) { done++; continue; }
            string target = Path.Combine(dest, name);
            string full = Path.GetFullPath(target);
            if (!full.StartsWith(Path.GetFullPath(dest), StringComparison.OrdinalIgnoreCase)) continue;
            if (e.FullName.EndsWith("/") || e.FullName.EndsWith("\\"))
            {
                Directory.CreateDirectory(full);
            }
            else
            {
                Directory.CreateDirectory(Path.GetDirectoryName(full)!);
                e.ExtractToFile(full, true);
            }
            done++;
            if (done % 25 == 0 || done >= total) progress?.Invoke(5 + done * 80 / total, "正在安装文件… " + done + "/" + total);
        }
        // 覆盖安装时恢复原配置（解压出的 client.properties 只是空白模板，不能覆盖玩家的真实配置）
        if (oldConfig != null && oldConfig.Length > 0)
        {
            try { File.WriteAllBytes(Path.Combine(dest, "client.properties"), oldConfig); } catch { }
        }
        string exe = Path.Combine(dest, "BedrockAC-Client.exe");
        if (!File.Exists(exe)) throw new InvalidOperationException("解压后未找到 BedrockAC-Client.exe");
        progress?.Invoke(88, "写入卸载程序…");
        string uninstall = string.Join("\r\n", new[]
        {
            "$dest = Split-Path -Parent $MyInvocation.MyCommand.Path",
            "$desktop = [Environment]::GetFolderPath('Desktop')",
            "Remove-Item (Join-Path $desktop 'BedrockAC 专用客户端.lnk') -Force -ErrorAction SilentlyContinue",
            "$start = [Environment]::GetFolderPath('Programs')",
            "Remove-Item (Join-Path $start 'BedrockAC 专用客户端.lnk') -Force -ErrorAction SilentlyContinue",
            "Remove-Item 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\BedrockACClient' -Recurse -Force -ErrorAction SilentlyContinue",
            "Set-Location $env:TEMP",
            "Start-Process -FilePath 'cmd.exe' -ArgumentList '/c','timeout /t 2 /nobreak >nul & rmdir /s /q \"' + $dest + '\"' -WindowStyle Hidden"
        });
        File.WriteAllText(Path.Combine(dest, "uninstall.ps1"), uninstall, System.Text.Encoding.UTF8);
        if (shortcuts)
        {
            progress?.Invoke(92, "创建桌面 / 开始菜单快捷方式…");
            try
            {
                string desktop = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "BedrockAC 专用客户端.lnk");
                string menu = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "BedrockAC 专用客户端.lnk");
                CreateShortcut(desktop, exe, dest);
                CreateShortcut(menu, exe, dest);
            }
            catch (Exception ex) { throw new InvalidOperationException("创建快捷方式失败：" + ex.Message); }
            progress?.Invoke(96, "写入卸载注册项…");
            using var key = Registry.CurrentUser.CreateSubKey(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\BedrockACClient");
            key.SetValue("DisplayName", "BedrockAC 专用客户端");
            key.SetValue("DisplayVersion", "2.0.0");
            key.SetValue("Publisher", "BedrockAC");
            key.SetValue("InstallLocation", dest);
            key.SetValue("DisplayIcon", exe);
            key.SetValue("UninstallString", "powershell -NoProfile -ExecutionPolicy Bypass -File \"" + Path.Combine(dest, "uninstall.ps1") + "\"");
            key.SetValue("NoModify", 1, RegistryValueKind.DWord);
            key.SetValue("NoRepair", 1, RegistryValueKind.DWord);
        }
        if (launch)
        {
            progress?.Invoke(99, "启动客户端…");
            try { System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(exe) { WorkingDirectory = dest, UseShellExecute = true }); } catch { }
        }
        progress?.Invoke(100, "安装完成");
    }

    static void CreateShortcut(string lnk, string target, string workdir)
    {
        Type t = Type.GetTypeFromProgID("WScript.Shell") ?? throw new InvalidOperationException("无法访问 WScript.Shell");
        object ws = Activator.CreateInstance(t)!;
        object sc = t.InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, ws, new object[] { lnk })!;
        Type st = sc.GetType();
        st.InvokeMember("TargetPath", BindingFlags.SetProperty, null, sc, new object[] { target });
        st.InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, sc, new object[] { workdir });
        st.InvokeMember("IconLocation", BindingFlags.SetProperty, null, sc, new object[] { target + ",0" });
        st.InvokeMember("Save", BindingFlags.InvokeMethod, null, sc, null);
    }
}

internal sealed class InstallForm : Form
{
    static readonly Color Bg = Color.FromArgb(15, 23, 42), Card = Color.FromArgb(22, 31, 49), Fg = Color.FromArgb(226, 232, 240), Muted = Color.FromArgb(148, 163, 184), Green = Color.FromArgb(34, 197, 94);
    readonly TextBox pathBox = new() { Text = "", Dock = DockStyle.Fill };
    readonly ProgressBar bar = new() { Dock = DockStyle.Fill, Minimum = 0, Maximum = 100, Style = ProgressBarStyle.Continuous };
    readonly Label status = new() { AutoSize = false, Dock = DockStyle.Fill, Text = "准备安装 BedrockAC 专用客户端", ForeColor = Muted };
    readonly Button btn = new() { Text = "开始安装", Width = 150, Height = 36 };
    readonly CheckBox launchBox = new() { Text = "安装完成后启动客户端", Checked = true, ForeColor = Fg, BackColor = Color.Transparent };
    readonly string dest;

    public InstallForm(string defaultDest)
    {
        dest = defaultDest;
        Text = "BedrockAC 专用客户端 安装程序";
        ClientSize = new Size(620, 360);
        StartPosition = FormStartPosition.CenterScreen;
        FormBorderStyle = FormBorderStyle.FixedSingle;
        MaximizeBox = false;
        BackColor = Bg;
        ForeColor = Fg;
        Font = new Font("Microsoft YaHei UI", 9.5f);
        pathBox.Text = dest; pathBox.BackColor = Color.FromArgb(15, 23, 42); pathBox.ForeColor = Fg; pathBox.BorderStyle = BorderStyle.FixedSingle;

        var title = new Label { Text = "BedrockAC 专用客户端", Font = new Font("Microsoft YaHei UI", 20f, FontStyle.Bold), AutoSize = true, Location = new Point(24, 20), ForeColor = Fg };
        var sub = new Label { Text = "安装后自带运行环境，无需安装 Java；安装完成后请打开客户端，填写游戏 ID 并手动点「开始保护」。", AutoSize = true, Location = new Point(26, 62), ForeColor = Muted };
        var card = new Panel { Location = new Point(24, 98), Size = new Size(572, 184), BackColor = Card };
        var lbl = new Label { Text = "安装目录", AutoSize = true, Location = new Point(16, 14), ForeColor = Muted };
        pathBox.Location = new Point(16, 36); pathBox.Size = new Size(540, 28); pathBox.Parent = card;
        var note = new Label { Text = "默认安装到当前用户目录，无需管理员权限；会创建桌面与开始菜单快捷方式及卸载项。", AutoSize = true, Location = new Point(16, 74), ForeColor = Muted };
        bar.Location = new Point(16, 108); bar.Size = new Size(540, 22); bar.Parent = card;
        status.Location = new Point(16, 138); status.Size = new Size(540, 24); status.Parent = card;
        card.Controls.AddRange(new Control[] { lbl, pathBox, note, bar, status });

        btn.Location = new Point(420, 302); btn.FlatStyle = FlatStyle.Flat; btn.FlatAppearance.BorderSize = 0; btn.BackColor = Green; btn.ForeColor = Color.White; btn.Font = new Font("Microsoft YaHei UI", 9.5f, FontStyle.Bold);
        btn.Click += async (_, _) => await DoInstallAsync();
        launchBox.Location = new Point(24, 308);
        Controls.AddRange(new Control[] { title, sub, card, btn, launchBox });
        AcceptButton = btn;
    }

    async Task DoInstallAsync()
    {
        string target = pathBox.Text.Trim();
        if (string.IsNullOrEmpty(target)) { MessageBox.Show(this, "请输入安装目录", Text); return; }
        btn.Enabled = false; pathBox.Enabled = false;
        status.Text = "正在安装…"; status.ForeColor = Muted; bar.Value = 0;
        try
        {
            await Task.Run(() => InstallerCore.Install(target, true, launchBox.Checked, (p, s) =>
            {
                if (IsDisposed) return;
                BeginInvoke(() => { bar.Value = Math.Min(100, Math.Max(0, p)); status.Text = s; });
            }));
            status.Text = "安装完成。"; status.ForeColor = Green;
            MessageBox.Show(this, "BedrockAC 专用客户端已安装到：\n" + target + "\n\n桌面已创建快捷方式。打开后填写玩家名（游戏 ID），手动点「开始保护」，状态变绿后再进服务器。", "安装完成", MessageBoxButtons.OK, MessageBoxIcon.Information);
            Close();
        }
        catch (Exception ex)
        {
            status.Text = "安装失败：" + ex.Message; status.ForeColor = Color.FromArgb(248, 113, 113);
            btn.Enabled = true; pathBox.Enabled = true;
            MessageBox.Show(this, "安装失败：\n" + ex.Message, "BedrockAC 安装程序", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }
}
