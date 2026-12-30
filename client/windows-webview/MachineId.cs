using System.Net.NetworkInformation;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using Microsoft.Win32;

namespace BedrockAC.Client;

/// <summary>
/// 设备机器码（HWID，与 Android/Java 客户端同一套口径：稳定硬件标识 + 固定盐 → SHA-256 取 32 位大写 hex）。
/// Windows：MachineGuid（HKLM\SOFTWARE\Microsoft\Cryptography）+ 系统盘卷序列号 + 计算机名/CPU 架构；拿不到时回落网卡 MAC。
/// 服务端要求 16~64 位十六进制；同一设备重装/重启不变（换硬件/重装系统会变）。
/// </summary>
internal static class MachineId
{
    private const string Salt = "BedrockAC-Device-v1";

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool GetVolumeInformation(string rootPathName, StringBuilder volumeNameBuffer, int volumeNameSize,
        out uint volumeSerialNumber, out uint maximumComponentLength, out uint fileSystemFlags,
        StringBuilder fileSystemNameBuffer, int fileSystemNameSize);

    public static string Code()
    {
        try
        {
            var parts = new List<string> { Salt };
            string guid = "";
            try
            {
                using var baseKey = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64);
                using var k = baseKey.OpenSubKey(@"SOFTWARE\Microsoft\Cryptography");
                guid = Convert.ToString(k?.GetValue("MachineGuid")) ?? "";
            }
            catch { guid = ""; }
            parts.Add("guid=" + guid.Trim());
            parts.Add("mach=" + Environment.MachineName);
            if (string.IsNullOrWhiteSpace(guid))
            {
                // 读不到 MachineGuid 时才回落 MAC（避免正常情况 MAC 变动导致机器码抖动）
                try
                {
                    var macs = NetworkInterface.GetAllNetworkInterfaces()
                        .Where(n => n.NetworkInterfaceType != NetworkInterfaceType.Loopback && n.NetworkInterfaceType != NetworkInterfaceType.Tunnel)
                        .Select(n => n.GetPhysicalAddress()?.ToString() ?? "")
                        .Where(x => x.Length >= 12).Distinct().OrderBy(x => x, StringComparer.Ordinal).Take(3);
                    parts.Add("mac=" + string.Join(",", macs));
                }
                catch { }
            }

            string raw = string.Join("|", parts);
            byte[] hash = SHA256.HashData(Encoding.UTF8.GetBytes(raw));
            var sb = new StringBuilder(32);
            for (int i = 0; i < 16; i++) sb.Append(hash[i].ToString("X2"));
            return sb.ToString();
        }
        catch
        {
            // 极端兜底：仍然产出稳定 32 位 hex（避免服务端 400）
            try
            {
                byte[] hash = SHA256.HashData(Encoding.UTF8.GetBytes(Salt + "|" + Environment.MachineName + "|" + Environment.UserName));
                var sb = new StringBuilder(32);
                for (int i = 0; i < 16; i++) sb.Append(hash[i].ToString("X2"));
                return sb.ToString();
            }
            catch { return "00000000000000000000000000000000"; }
        }
    }
}
