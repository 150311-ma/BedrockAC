using System.Diagnostics;
using System.IO.Compression;

namespace BedrockAC.Client;

/// <summary>
/// 独立更新进程（与 jar 版 ClientUpdater 同思路）：
/// 主程序把自身复制到临时目录后以 `--apply-update &lt;zip&gt; &lt;targetDir&gt; &lt;parentPid&gt;` 启动本进程。
/// 流程：等待旧进程退出 → 旧 exe / wwwroot 改名备份 → 解压新版（保留现有 client.properties）→ 成功删除备份并启动新版；
/// 任一步失败则回滚恢复旧版并重启旧版，不会把客户端弄坏。
/// </summary>
internal static class Updater
{
    private const string ExeName = "BedrockAC-Client.exe";

    public static int ApplyUpdate(string zipPath, string targetDir, int parentPid)
    {
        string logFile = Path.Combine(Path.GetTempPath(), "BedrockAC-update.log");
        void L(string s) { try { File.AppendAllText(logFile, DateTime.Now.ToString("HH:mm:ss") + " " + s + "\n"); } catch { } }

        string stamp = DateTime.Now.ToString("yyyyMMddHHmmss");
        string exePath = Path.Combine(targetDir, ExeName);
        string exeBak = exePath + ".bak-" + stamp;
        string www = Path.Combine(targetDir, "wwwroot");
        string wwwBak = Path.Combine(targetDir, "wwwroot.bak-" + stamp);
        bool movedExe = false, movedWww = false, installedExe = false;
        string stage = Path.Combine(Path.GetTempPath(), "bedrockac-upd-" + stamp);
        try
        {
            L("apply start zip=" + zipPath + " target=" + targetDir + " parent=" + parentPid);
            // 1) 等旧进程完全退出（释放 exe / wwwroot 文件锁）
            try
            {
                var p = Process.GetProcessById(parentPid);
                if (!p.WaitForExit(90000)) L("parent wait timeout, continue");
            }
            catch { }
            try { Task.Delay(800).Wait(); } catch { }

            if (!File.Exists(zipPath) || new FileInfo(zipPath).Length < 1024) throw new Exception("更新包不存在或过小");

            // 2) 解压到临时目录并定位包内主程序（压缩包可能带一层顶层目录）
            if (Directory.Exists(stage)) Directory.Delete(stage, true);
            ZipFile.ExtractToDirectory(zipPath, stage);
            string srcRoot = null;
            if (File.Exists(Path.Combine(stage, ExeName))) srcRoot = stage;
            else
            {
                foreach (string d in Directory.GetDirectories(stage))
                {
                    if (File.Exists(Path.Combine(d, ExeName))) { srcRoot = d; break; }
                }
            }
            if (srcRoot == null) throw new Exception("更新包内未找到 " + ExeName);

            // 3) 备份旧版（改名，不删除）
            if (File.Exists(exePath)) { File.Move(exePath, exeBak, true); movedExe = true; }
            if (Directory.Exists(www)) { Directory.Move(www, wwwBak); movedWww = true; }

            // 4) 安装新版：先 wwwroot 再 exe；保留用户现有 client.properties
            string srcWww = Path.Combine(srcRoot, "wwwroot");
            if (Directory.Exists(srcWww)) CopyDir(srcWww, www);
            File.Copy(Path.Combine(srcRoot, ExeName), exePath, true);
            installedExe = true;
            foreach (string f in Directory.GetFiles(srcRoot))
            {
                string name = Path.GetFileName(f);
                if (string.Equals(name, ExeName, StringComparison.OrdinalIgnoreCase)) continue;
                if (string.Equals(name, "client.properties", StringComparison.OrdinalIgnoreCase)) continue;
                try { File.Copy(f, Path.Combine(targetDir, name), true); } catch { }
            }
            if (!File.Exists(exePath)) throw new Exception("安装后缺少主程序");
            try { Directory.Delete(stage, true); } catch { }
            try { if (Path.GetFileName(zipPath).StartsWith("BedrockAC-update-", StringComparison.OrdinalIgnoreCase)) File.Delete(zipPath); } catch { }

            // 5) 成功后删除旧版备份
            try { if (movedExe && File.Exists(exeBak)) File.Delete(exeBak); } catch { }
            try { if (movedWww && Directory.Exists(wwwBak)) Directory.Delete(wwwBak, true); } catch { }

            L("apply ok, launching new version");
            bool noLaunch = string.Equals(Environment.GetEnvironmentVariable("BEDROCKAC_UPDATER_NO_LAUNCH"), "1", StringComparison.Ordinal);
            if (!noLaunch) { try { Process.Start(new ProcessStartInfo(exePath) { WorkingDirectory = targetDir, UseShellExecute = true }); } catch { } }
            return 0;
        }
        catch (Exception ex)
        {
            L("apply FAIL: " + ex.Message);
            // 回滚：恢复旧 exe / wwwroot，重启旧版
            try { if (installedExe && movedExe && File.Exists(exeBak)) { try { File.Delete(exePath); } catch { } } } catch { }
            try { if (movedExe && File.Exists(exeBak)) File.Move(exeBak, exePath, true); } catch { }
            try
            {
                if (movedWww)
                {
                    try { if (Directory.Exists(www)) Directory.Delete(www, true); } catch { }
                    if (Directory.Exists(wwwBak)) Directory.Move(wwwBak, www);
                }
            }
            catch { }
            try { if (Directory.Exists(stage)) Directory.Delete(stage, true); } catch { }
            bool noLaunch2 = string.Equals(Environment.GetEnvironmentVariable("BEDROCKAC_UPDATER_NO_LAUNCH"), "1", StringComparison.Ordinal);
            if (!noLaunch2) { try { if (File.Exists(exePath)) Process.Start(new ProcessStartInfo(exePath) { WorkingDirectory = targetDir, UseShellExecute = true }); } catch { } }
            return 1;
        }
    }

    private static void CopyDir(string src, string dst)
    {
        Directory.CreateDirectory(dst);
        foreach (string f in Directory.GetFiles(src)) File.Copy(f, Path.Combine(dst, Path.GetFileName(f)), true);
        foreach (string d in Directory.GetDirectories(src)) CopyDir(d, Path.Combine(dst, Path.GetFileName(d)));
    }
}
