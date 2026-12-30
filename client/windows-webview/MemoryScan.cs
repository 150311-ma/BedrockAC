using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

namespace BedrockAC.Client;

/// <summary>
/// Windows 进程内存扫描（ACE ms_scan_* 口径，只读扫描，不修改目标进程）：
///   mem.exec   私有 RWX（可写可执行）内存段（注入/壳/修改器典型）
///   mem.elf    私有可执行内存里出现 ELF 头（内存加载模块/注入器）
///   mem.hook   私有可执行内存命中 hook/外挂框架特征串（frida/xposed/horion/...，ASCII + UTF-16LE）
///   mem.hidden Minecraft 进程加载了来自临时/下载/公共目录的模块、已知作弊/注入模块、或非系统目录的代理 DLL
/// 目标：进程名含 Minecraft 且非 Launcher（Minecraft.Windows 等）；打不开（权限/已退出）直接跳过，不误报。
/// </summary>
internal static class MemoryScan
{
    private const uint PROCESS_QUERY_INFORMATION = 0x0400;
    private const uint PROCESS_VM_READ = 0x0010;
    private const uint MEM_COMMIT = 0x1000;
    private const uint MEM_PRIVATE = 0x20000;
    private const uint PAGE_GUARD = 0x100;
    private const uint PAGE_NOACCESS = 0x01;
    private const uint TH32CS_SNAPMODULE = 0x00000008;
    private const uint TH32CS_SNAPMODULE32 = 0x00000010;

    private const int MAX_REGIONS = 4096;
    private const int BYTES_PER_REGION = 48 * 1024;
    private const int MAX_TOTAL_SCAN = 8 * 1024 * 1024;
    private const int ELF_SEARCH_LIMIT = 4096;

    internal static readonly string[] HookTokens =
    {
        "frida", "gum-js-loop", "frida-agent", "frida-gadget", "pool-frida",
        "xposed", "lsposed", "edxposed", "substrate", "cydia",
        "zygisk", "riru", "magisk", "magiskd",
        "sandhook", "libsandhook", "libepic", "libdobby", "libpine", "libwhale",
        "horion", "ambrosial", "lunahack", "packetlogger", "cheatengine", "x64dbg",
        "ollydbg", "artmoney", "megadumper", "x64netdumper",
    };

    private static readonly string[] ModuleNameTokens =
    {
        "frida", "gadget", "horion", "ambrosial", "lunahack", "packetlogger",
        "cheatengine", "cheat-menu", "cheatmenu", "injector", "injected", "magisk",
        "xposed", "lsposed", "zygisk", "sandhook", "libdobby", "libpine", "libwhale",
    };

    // 加载模块里只查经典代理 DLL（vcruntime/msvcp/ucrtbase 等 UWP 框架会合法从 WindowsApps 加载，不算）
    private static readonly HashSet<string> LoadedProxyNames = new(StringComparer.OrdinalIgnoreCase)
    {
        "dinput8.dll", "version.dll", "winmm.dll", "dxgi.dll", "dsound.dll", "d3d9.dll",
        "d3d11.dll", "d3d12.dll", "opengl32.dll", "xinput1_3.dll", "xinput1_4.dll",
        "xinput9_1_0.dll", "d3dcompiler_47.dll", "dbghelp.dll", "winsta.dll", "nvngx.dll", "secur32.dll",
    };

    private static readonly string[] BadModulePathTokens =
    {
        "\\temp\\", "\\downloads\\", "\\users\\public\\", "\\windows\\temp\\", "\\recycle",
        "\\appdata\\local\\temp\\", "\\appdata\\roaming\\temp\\",
    };

    [StructLayout(LayoutKind.Sequential)]
    private struct MEMORY_BASIC_INFORMATION64
    {
        public ulong BaseAddress;
        public ulong AllocationBase;
        public uint AllocationProtect;
        public uint __alignment1;
        public ulong RegionSize;
        public uint State;
        public uint Protect;
        public uint Type;
        public uint __alignment2;
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct MODULEENTRY32
    {
        public uint dwSize;
        public uint th32ModuleID;
        public uint th32ProcessID;
        public uint GlblcntUsage;
        public uint ProccntUsage;
        public IntPtr modBaseAddr;
        public uint modBaseSize;
        public IntPtr hModule;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 256)] public string szModule;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string szExePath;
    }

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern IntPtr OpenProcess(uint dwDesiredAccess, bool bInheritHandle, int dwProcessId);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool CloseHandle(IntPtr hObject);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern UIntPtr VirtualQueryEx(IntPtr hProcess, IntPtr lpAddress, out MEMORY_BASIC_INFORMATION64 lpBuffer, UIntPtr dwLength);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool ReadProcessMemory(IntPtr hProcess, IntPtr lpBaseAddress, [Out] byte[] lpBuffer, UIntPtr nSize, out UIntPtr lpNumberOfBytesRead);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern IntPtr CreateToolhelp32Snapshot(uint dwFlags, uint th32ProcessID);

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool Module32First(IntPtr hSnapshot, ref MODULEENTRY32 lpme);

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool Module32Next(IntPtr hSnapshot, ref MODULEENTRY32 lpme);

    private sealed class Acc
    {
        public bool Elf;
        public string ElfWhere = "";
        public readonly HashSet<string> Tokens = new(StringComparer.OrdinalIgnoreCase);
        public readonly HashSet<string> Hidden = new(StringComparer.OrdinalIgnoreCase);
        public long RwxBytes;
        public int RwxCount;
        public string ProcessName = "";
    }

    internal static List<DesktopScanner.Hit> Scan()
    {
        var acc = new Acc();
        try
        {
            if (!RuntimeInformation.IsOSPlatform(OSPlatform.Windows)) return new List<DesktopScanner.Hit>();
            var targets = new List<Process>();
            foreach (var p in Process.GetProcesses())
            {
                try
                {
                    string n = p.ProcessName ?? "";
                    if (n.Contains("Minecraft", StringComparison.OrdinalIgnoreCase)
                        && !n.Contains("Launcher", StringComparison.OrdinalIgnoreCase))
                    {
                        targets.Add(p);
                        if (targets.Count >= 2) break;
                    }
                }
                catch { try { p.Dispose(); } catch { } }
            }
            foreach (var p in targets)
            {
                try { ScanProcess(p, acc); }
                catch { }
                finally { try { p.Dispose(); } catch { } }
            }
        }
        catch { /* 内存扫描失败绝不拖垮客户端 */ }

        var hits = new List<DesktopScanner.Hit>();
        if (acc.Hidden.Count > 0)
            hits.Add(new DesktopScanner.Hit("mem.hidden", 45,
                $"{acc.ProcessName} 加载可疑模块/路径: " + string.Join(", ", acc.Hidden.Take(6))));
        if (acc.Elf)
            hits.Add(new DesktopScanner.Hit("mem.elf", 60,
                $"{acc.ProcessName} 私有可执行内存发现 ELF 头（内存加载模块/注入器）@{acc.ElfWhere}"));
        if (acc.Tokens.Count > 0)
            hits.Add(new DesktopScanner.Hit("mem.hook", 55,
                $"{acc.ProcessName} 私有可执行内存命中 hook/外挂特征: " + string.Join(", ", acc.Tokens)));
        if (acc.RwxBytes >= 256 * 1024)
            hits.Add(new DesktopScanner.Hit("mem.exec", 50,
                $"{acc.ProcessName} 存在私有 RWX 可写可执行内存 {acc.RwxCount} 段 / {acc.RwxBytes / 1024} KB"));
        return hits;
    }

    private static void ScanProcess(Process p, Acc acc)
    {
        int pid = p.Id;
        if (acc.ProcessName.Length == 0) acc.ProcessName = p.ProcessName;
        IntPtr h = OpenProcess(PROCESS_QUERY_INFORMATION | PROCESS_VM_READ, false, pid);
        if (h == IntPtr.Zero) return;
        try
        {
            // 1) 已加载模块：临时目录/下载目录/公开目录 或 作弊/注入/hook 模块名 或 非系统目录代理 DLL
            try
            {
                IntPtr snap = CreateToolhelp32Snapshot(TH32CS_SNAPMODULE | TH32CS_SNAPMODULE32, (uint)pid);
                if (snap != IntPtr.Zero && snap != new IntPtr(-1))
                {
                    try
                    {
                        var me = new MODULEENTRY32 { dwSize = (uint)Marshal.SizeOf<MODULEENTRY32>() };
                        if (Module32First(snap, ref me))
                        {
                            int modGuard = 0;
                            do
                            {
                                if (++modGuard > 4096) break;
                                string path = (me.szExePath ?? "").Trim();
                                string name = (me.szModule ?? "").Trim();
                                if (path.Length == 0) continue;
                                string low = path.ToLowerInvariant();
                                string fn = name.ToLowerInvariant();
                                bool bad = false;
                                foreach (string t in BadModulePathTokens) if (low.Contains(t)) { bad = true; break; }
                                if (!bad)
                                {
                                    foreach (string t in ModuleNameTokens)
                                        if (fn.Contains(t)) { bad = true; break; }
                                }
                                if (!bad && LoadedProxyNames.Contains(fn)
                                    && !low.StartsWith(@"c:\windows\system32\") && !low.StartsWith(@"c:\windows\syswow64\")
                                    && !low.Contains(@"\windowsapps\"))
                                    bad = true; // 非系统/非 WindowsApps 框架目录的代理 DLL 被注入游戏进程（排除 UWP vclibs 的 VC 运行库）
                                if (bad)
                                {
                                    string shown = path.Length > 96 ? "…" + path[^95..] : path;
                                    acc.Hidden.Add(shown);
                                }
                            } while (Module32Next(snap, ref me));
                        }
                    }
                    finally { CloseHandle(snap); }
                }
            }
            catch { }

            // 2) 虚拟内存区域：统计私有 RWX，扫描私有可执行页内容
            ulong addr = 0;
            int regionGuard = 0, scannedRegions = 0, scannedBytes = 0;
            int mbiSize = Marshal.SizeOf<MEMORY_BASIC_INFORMATION64>();
            byte[] buf = new byte[BYTES_PER_REGION];
            while (regionGuard++ < MAX_REGIONS)
            {
                UIntPtr ret = VirtualQueryEx(h, (IntPtr)addr, out MEMORY_BASIC_INFORMATION64 mbi, (UIntPtr)mbiSize);
                if (ret == UIntPtr.Zero) break;
                ulong size = mbi.RegionSize;
                if (size == 0) break;
                ulong next = mbi.BaseAddress + size;
                if (next <= addr) break;

                if (mbi.State == MEM_COMMIT && mbi.Type == MEM_PRIVATE)
                {
                    uint prot = mbi.Protect & 0xFF;
                    bool guardPage = (mbi.Protect & PAGE_GUARD) != 0;
                    bool exec = prot == 0x10 || prot == 0x20 || prot == 0x40 || prot == 0x80; // EXECUTE / EXECUTE_READ / EXECUTE_READWRITE / EXECUTE_WRITECOPY
                    bool rwx = prot == 0x40 || prot == 0x80;
                    if (rwx && !guardPage)
                    {
                        acc.RwxCount++;
                        acc.RwxBytes += (long)Math.Min(size, long.MaxValue / 2);
                    }
                    if (exec && !guardPage && prot != PAGE_NOACCESS && scannedRegions < 512 && scannedBytes < MAX_TOTAL_SCAN)
                    {
                        int want = (int)Math.Min(Math.Min(size, (ulong)BYTES_PER_REGION), (ulong)(MAX_TOTAL_SCAN - scannedBytes));
                        if (want >= 16)
                        {
                            if (ReadProcessMemory(h, (IntPtr)mbi.BaseAddress, buf, (UIntPtr)want, out UIntPtr got) && got != UIntPtr.Zero)
                            {
                                int n = (int)got.ToUInt64();
                                scannedRegions++;
                                scannedBytes += n;
                                ScanBuffer(buf, n, out bool hasElf, out List<string> tokens);
                                if (hasElf && !acc.Elf)
                                {
                                    acc.Elf = true;
                                    acc.ElfWhere = $"0x{mbi.BaseAddress:x}({size / 1024}KB)";
                                }
                                foreach (string t in tokens) acc.Tokens.Add(t);
                            }
                        }
                    }
                }
                addr = next;
                if (addr >= 0x7FFFFFFF0000UL) break;
            }
        }
        finally { CloseHandle(h); }
    }

    /// <summary>纯函数：扫描一段内存字节，返回 ELF 头与命中的 hook/外挂特征（ASCII + UTF-16LE，忽略大小写）。</summary>
    internal static void ScanBuffer(byte[] buf, int length, out bool hasElf, out List<string> tokens)
    {
        hasElf = false;
        tokens = new List<string>();
        if (buf == null || length < 4) return;
        int len = Math.Min(length, buf.Length);
        int elfLimit = Math.Min(len - 3, ELF_SEARCH_LIMIT);
        for (int i = 0; i < elfLimit; i++)
        {
            if (buf[i] == 0x7F && buf[i + 1] == (byte)'E' && buf[i + 2] == (byte)'L' && buf[i + 3] == (byte)'F')
            {
                hasElf = true;
                break;
            }
        }
        var sb = new StringBuilder(len);
        for (int i = 0; i < len; i++)
        {
            byte b = buf[i];
            sb.Append(b >= (byte)'A' && b <= (byte)'Z' ? (char)(b + 32) : (char)b);
        }
        string ascii = sb.ToString();
        string utf16 = "";
        try
        {
            int even = len & ~1;
            if (even >= 4) utf16 = Encoding.Unicode.GetString(buf, 0, even).ToLowerInvariant();
        }
        catch { utf16 = ""; }
        foreach (string t in HookTokens)
        {
            if (ascii.Contains(t, StringComparison.Ordinal) || (utf16.Length > 0 && utf16.Contains(t, StringComparison.Ordinal)))
                tokens.Add(t);
        }
    }

    /// <summary>自检：合成 ELF+特征缓冲必须命中、UTF-16LE 必须命中、普通文本不得命中（防正则/编码回归）。</summary>
    internal static bool SignatureSelfTest()
    {
        try
        {
            var elf = new List<byte> { 0x7F, (byte)'E', (byte)'L', (byte)'F', 2, 1, 1, 0 };
            elf.AddRange(Encoding.ASCII.GetBytes("frida-agent-64.so\u0000gum-js-loop"));
            byte[] b1 = elf.ToArray();
            ScanBuffer(b1, b1.Length, out bool e1, out List<string> t1);
            if (!e1 || !t1.Contains("frida") || !t1.Contains("gum-js-loop")) return false;

            byte[] b2 = Encoding.Unicode.GetBytes("xx LSPosed yy zygisk");
            ScanBuffer(b2, b2.Length, out bool e2, out List<string> t2);
            if (e2 || !t2.Contains("lsposed") || !t2.Contains("zygisk")) return false;

            byte[] b3 = Encoding.ASCII.GetBytes("normal compiled code hello world, no signatures here");
            ScanBuffer(b3, b3.Length, out bool e3, out List<string> t3);
            if (e3 || t3.Count != 0) return false;
            return true;
        }
        catch { return false; }
    }
}
