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
    private const uint TH32CS_SNAPTHREAD = 0x00000004;
    private const uint THREAD_QUERY_INFORMATION = 0x0040;
    private const uint PROCESS_DUP_HANDLE = 0x0040;
    private const uint PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;
    private const uint DUPLICATE_SAME_ACCESS = 0x00000002;
    private const int THREAD_QUERY_WIN32_START_ADDRESS = 9;
    private const int SYSTEM_EXTENDED_HANDLE_INFORMATION = 64;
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

    [StructLayout(LayoutKind.Sequential)]
    private struct THREADENTRY32
    {
        public uint dwSize;
        public uint cntUsage;
        public uint th32ThreadID;
        public uint th32OwnerProcessID;
        public int tpBasePri;
        public int tpDeltaPri;
        public uint dwFlags;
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
    private static extern bool Thread32First(IntPtr hSnapshot, ref THREADENTRY32 lpte);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool Thread32Next(IntPtr hSnapshot, ref THREADENTRY32 lpte);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern IntPtr OpenThread(uint dwDesiredAccess, bool bInheritHandle, uint dwThreadId);

    [DllImport("ntdll.dll")]
    private static extern int NtQueryInformationThread(IntPtr threadHandle, int cls, out IntPtr info, int infoLength, out uint returnLength);

    [DllImport("ntdll.dll")]
    private static extern int NtQuerySystemInformation(int cls, IntPtr buffer, uint bufferLength, out uint returnLength);

    [DllImport("kernel32.dll")]
    private static extern bool CheckRemoteDebuggerPresent(IntPtr hProcess, out bool pbDebuggerPresent);

    [DllImport("kernel32.dll")]
    private static extern uint GetProcessId(IntPtr hProcess);

    [DllImport("kernel32.dll")]
    private static extern IntPtr GetCurrentProcess();

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool DuplicateHandle(IntPtr hSourceProcess, IntPtr hSource, IntPtr hTargetProcess, out IntPtr hTarget, uint dwDesiredAccess, bool bInheritHandle, uint dwOptions);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern IntPtr CreateToolhelp32Snapshot(uint dwFlags, uint th32ProcessID);

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool Module32First(IntPtr hSnapshot, ref MODULEENTRY32 lpme);

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool Module32Next(IntPtr hSnapshot, ref MODULEENTRY32 lpme);

    public sealed record CheatProc(string Name, string Sha256, string Path);

    private static readonly object CheatProcLock = new();
    private static List<CheatProc> _lastCheatProcs = new();

    /// <summary>最近一次内存扫描发现的违规修改 Minecraft 的进程快照（供心跳上报，服务端拉黑为外挂特征码）。</summary>
    internal static CheatProc[] CheatProcsSnapshot()
    {
        lock (CheatProcLock) { return _lastCheatProcs.ToArray(); }
    }

    private static void SetCheatProcs(List<CheatProc> list)
    {
        lock (CheatProcLock) { _lastCheatProcs = list ?? new(); }
    }

    private static string FileSha256(string path)
    {
        try
        {
            if (string.IsNullOrWhiteSpace(path) || !File.Exists(path)) return "";
            var fi = new FileInfo(path);
            if (fi.Length <= 0 || fi.Length > 96L * 1024 * 1024) return "";
            using var fs = File.OpenRead(path);
            byte[] h = System.Security.Cryptography.SHA256.HashData(fs);
            var sb = new StringBuilder(h.Length * 2);
            foreach (byte x in h) sb.Append(x.ToString("x2"));
            return sb.ToString();
        }
        catch { return ""; }
    }

    private sealed class Acc
    {
        public bool Elf;
        public string ElfWhere = "";
        public readonly HashSet<string> Tokens = new(StringComparer.OrdinalIgnoreCase);
        public readonly HashSet<string> Hidden = new(StringComparer.OrdinalIgnoreCase);
        public long RwxBytes;
        public int RwxCount;
        public string ProcessName = "";
        public bool McDebugged;
        public readonly List<string> ForeignThreads = new();
        public readonly List<string> ModifierProcs = new();
        public readonly List<CheatProc> CheatProcs = new();
        public readonly List<int> TargetPids = new();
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
                try { acc.TargetPids.Add(p.Id); ScanProcess(p, acc); }
                catch { }
                finally { try { p.Dispose(); } catch { } }
            }
            if (acc.TargetPids.Count > 0)
            {
                try { FindModifierProcesses(acc.TargetPids, acc); } catch { }
            }
        }
        catch { /* 内存扫描失败绝不拖垮客户端 */ }

        SetCheatProcs(acc.CheatProcs);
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
        if (acc.McDebugged)
            hits.Add(new DesktopScanner.Hit("dbg.api", 35,
                $"{acc.ProcessName} 进程被调试器附加（CheckRemoteDebuggerPresent）"));
        if (acc.ForeignThreads.Count > 0)
            hits.Add(new DesktopScanner.Hit("mem.exec", 50,
                $"{acc.ProcessName} 存在模块外起始地址的线程（远程线程注入）: " + string.Join(", ", acc.ForeignThreads.Take(4))));
        if (acc.ModifierProcs.Count > 0)
            hits.Add(new DesktopScanner.Hit("desk.tool", 40,
                "发现进程持有对 Minecraft 的写/注入权限句柄: " + string.Join(", ", acc.ModifierProcs.Take(4))));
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
            var moduleRanges = new List<(ulong Base, ulong End)>();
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
                                try
                                {
                                    ulong mb = (ulong)me.modBaseAddr.ToInt64();
                                    if (mb != 0 && me.modBaseSize > 0) moduleRanges.Add((mb, mb + me.modBaseSize));
                                }
                                catch { }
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

            // 1.5) Minecraft 被调试器附加？
            try
            {
                if (CheckRemoteDebuggerPresent(h, out bool dbgAttached) && dbgAttached) acc.McDebugged = true;
            }
            catch { }

            // 1.6) 远程线程注入：线程起始地址不在任何已加载模块范围内（CreateRemoteThread / shellcode）
            if (moduleRanges.Count > 0)
            {
                try { ScanForeignThreads(pid, moduleRanges, acc); } catch { }
            }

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

    private static void ScanForeignThreads(int pid, List<(ulong Base, ulong End)> ranges, Acc acc)
    {
        IntPtr snap = CreateToolhelp32Snapshot(TH32CS_SNAPTHREAD, 0);
        if (snap == IntPtr.Zero || snap == new IntPtr(-1)) return;
        try
        {
            var te = new THREADENTRY32 { dwSize = (uint)Marshal.SizeOf<THREADENTRY32>() };
            int guard = 0;
            if (Thread32First(snap, ref te))
            {
                do
                {
                    if (++guard > 8192) break;
                    if (te.th32OwnerProcessID != (uint)pid) continue;
                    IntPtr ht = OpenThread(THREAD_QUERY_INFORMATION, false, te.th32ThreadID);
                    if (ht == IntPtr.Zero) continue;
                    try
                    {
                        if (NtQueryInformationThread(ht, THREAD_QUERY_WIN32_START_ADDRESS, out IntPtr start, IntPtr.Size, out _) == 0)
                        {
                            ulong a = (ulong)start.ToInt64();
                            if (!IsAddrInAnyModule(a, ranges) && acc.ForeignThreads.Count < 6)
                                acc.ForeignThreads.Add($"tid={te.th32ThreadID}@0x{a:x}");
                        }
                    }
                    catch { }
                    finally { CloseHandle(ht); }
                } while (Thread32Next(snap, ref te));
            }
        }
        finally { CloseHandle(snap); }
    }

    /// <summary>纯函数：地址是否落在已加载模块范围内（0 视为未知，不算模块外）。</summary>
    internal static bool IsAddrInAnyModule(ulong addr, List<(ulong Base, ulong End)> ranges)
    {
        if (addr == 0) return true;
        if (ranges == null) return true;
        foreach (var (b, e) in ranges)
        {
            if (addr >= b && addr < e) return true;
        }
        return false;
    }

    /// <summary>纯函数：持有 Minecraft 写/注入权限句柄的进程路径是否可疑。
    /// 只认「用户可写临时区/下载区/公共目录」里的进程（注入器常见落点）；系统目录、Program Files、WindowsApps（OEM 游戏控制中心）、
    /// AppData\Local\Programs（常见正当软件安装目录）一律不算，避免误报 HP Omen / 显卡 / 录屏 / 杀软等合法软件。</summary>
    private static readonly string[] SuspiciousModifierPathTokens = {
        "\\temp\\", "\\windows\\temp\\", "\\downloads\\", "\\users\\public\\",
        "\\$recycle", "\\appdata\\local\\temp\\", "\\appdata\\roaming\\temp\\",
    };
    internal static bool IsSuspiciousModifierPath(string path)
    {
        if (string.IsNullOrWhiteSpace(path)) return false;
        string p = path.ToLowerInvariant();
        if (p.Contains("\\windowsapps\\")) return false;
        foreach (string t in SuspiciousModifierPathTokens) { if (p.Contains(t)) return true; }
        return false;
    }

    /// <summary>枚举系统句柄：找出对目标（Minecraft）进程持有 VM_WRITE + VM_OPERATION 权限的进程（修改/注入/调试器）。</summary>
    private static void FindModifierProcesses(List<int> targetPids, Acc acc)
    {
        var targets = new HashSet<uint>(targetPids.Select(x => (uint)x));
        int size = 1 << 20;
        IntPtr buf = Marshal.AllocHGlobal(size);
        IntPtr self = GetCurrentProcess();
        try
        {
            bool ok = false;
            for (int attempt = 0; attempt < 3; attempt++)
            {
                int st = NtQuerySystemInformation(SYSTEM_EXTENDED_HANDLE_INFORMATION, buf, (uint)size, out uint need);
                if (st == 0) { ok = true; break; }
                if (st == unchecked((int)0xC0000004) && need > (uint)size && need <= 64 * 1024 * 1024)
                {
                    Marshal.FreeHGlobal(buf);
                    size = (int)Math.Min((long)need + (1 << 16), 64L * 1024 * 1024);
                    buf = Marshal.AllocHGlobal(size);
                    continue;
                }
                break;
            }
            if (!ok) return;
            long count = Marshal.ReadInt64(buf, 0);
            IntPtr p = IntPtr.Add(buf, 16);
            const int entrySize = 40;
            var checkedOwners = new HashSet<int>();
            var dupCache = new Dictionary<int, IntPtr>();
            try
            {
                for (long i = 0; i < count && i < 600000; i++, p = IntPtr.Add(p, entrySize))
                {
                    long ownerPid = Marshal.ReadInt64(p, 8);
                    long handleVal = Marshal.ReadInt64(p, 16);
                    uint access = (uint)Marshal.ReadInt32(p, 24);
                    if (ownerPid <= 4 || ownerPid == Environment.ProcessId || handleVal == 0) continue;
                    if ((access & 0x0028) != 0x0028) continue; // PROCESS_VM_OPERATION(0x08) + PROCESS_VM_WRITE(0x20)
                    if (acc.ModifierProcs.Count >= 6) break;
                    int opid = (int)ownerPid;
                    if (!dupCache.TryGetValue(opid, out IntPtr hOwner))
                    {
                        hOwner = OpenProcess(PROCESS_DUP_HANDLE, false, opid);
                        dupCache[opid] = hOwner;
                    }
                    if (hOwner == IntPtr.Zero) continue;
                    if (!DuplicateHandle(hOwner, new IntPtr(handleVal), self, out IntPtr dup, 0, false, DUPLICATE_SAME_ACCESS)) continue;
                    try
                    {
                        uint tpid = GetProcessId(dup);
                        if (!targets.Contains(tpid)) continue;
                    }
                    finally { CloseHandle(dup); }
                    if (checkedOwners.Contains(opid)) continue;
                    checkedOwners.Add(opid);
                    string name = "", path = "";
                    try
                    {
                        using var owner = Process.GetProcessById(opid);
                        name = owner.ProcessName ?? "";
                        try { path = owner.MainModule?.FileName ?? ""; } catch { path = ""; }
                    }
                    catch { }
                    if (name.Length == 0) continue;
                    string lowName = name.ToLowerInvariant();
                    if (lowName.Contains("minecraft") || lowName.Contains("bedrock") || lowName == "javaw" || lowName == "java") continue;
                    if (IsBenignOverlayName(name)) continue; // HP Omen / 显卡 / 录屏 / 外设 / Discord 等合法软件不当作外挂进程
                    bool toolName = ModuleNameTokens.Any(t => lowName.Contains(t)) || ToolNames.Any(t => lowName.Contains(t));
                    if (toolName || IsSuspiciousModifierPath(path))
                    {
                        string shown = path.Length > 0 ? $"{name} ({CropPath(path)})" : name;
                        acc.ModifierProcs.Add(shown);
                        string sha = FileSha256(path);
                        if (sha.Length == 64 && !acc.CheatProcs.Any(c => c.Sha256 == sha))
                            acc.CheatProcs.Add(new CheatProc(name, sha, path.Length > 200 ? path[..200] : path));
                    }
                }
            }
            finally
            {
                foreach (var kv in dupCache) { if (kv.Value != IntPtr.Zero) CloseHandle(kv.Value); }
            }
        }
        finally { Marshal.FreeHGlobal(buf); }
    }

    /// <summary>合法 OEM 游戏控制中心 / 显卡 / 录屏 / 外设 / 语音叠层软件（可能对游戏进程持有 VM 句柄，绝不算外挂进程）；与 Worker 端 BENIGN_PROC_TOKENS 保持同口径。</summary>
    private static readonly string[] BenignOverlayTokens = {
        "omencommand", "omencc", "omen", "nahimic", "nvcontainer", "nvsphelper", "nvshare", "nvidia",
        "radeonsoftware", "amdsoftware", "amdrsserv", "amdow", "gamebar", "xboxgamebar", "discord",
        "overwolf", "rtss", "afterburner", "msiab", "armoury", "aicli", "aurora", "vantage", "alienware",
        "icue", "lghub", "logitech", "razer", "synapse", "corsair", "steelseries", "gamefirst", "msi",
    };
    private static bool IsBenignOverlayName(string name)
    {
        string n = (name ?? "").ToLowerInvariant();
        if (n.Length == 0) return false;
        foreach (string t in BenignOverlayTokens) if (n.Contains(t)) return true;
        return false;
    }

    private static readonly string[] ToolNames = { "cheatengine", "cheat", "inject", "dllinject", "extrem", "processhacker", "x64dbg", "x32dbg", "frida", "artmoney", "scylla", "horion", "ambrosial", "lunahack", "packetlogger", "megadumper" };

    private static string CropPath(string path)
    {
        string p = path ?? "";
        return p.Length > 72 ? "…" + p[^71..] : p;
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
            // 远程线程判定：模块范围内正常、模块外为 0（含 0 地址视为未知不报）
            var ranges = new List<(ulong, ulong)> { (0x140000000UL, 0x140100000UL), (0x7FFB00000000UL, 0x7FFB00100000UL) };
            if (!IsAddrInAnyModule(0x140012345UL, ranges)) return false;
            if (IsAddrInAnyModule(0x0000000001234000UL, ranges)) return false;
            if (!IsAddrInAnyModule(0UL, ranges)) return false;
            // 注入器进程路径判定：系统目录/Program Files 不算可疑，临时目录/用户目录算可疑
            if (IsSuspiciousModifierPath(@"C:\Windows\System32\vmtoolsd.exe")) return false;
            if (IsSuspiciousModifierPath(@"C:\Program Files\NVIDIA Corporation\nvinject.exe")) return false;
            if (IsSuspiciousModifierPath(@"C:\Program Files\WindowsApps\OmenCommandCenter\OmenCommandCenterBackground.exe")) return false;
            if (IsSuspiciousModifierPath(@"C:\Users\steve\AppData\Local\Programs\Discord\Discord.exe")) return false;
            if (!IsSuspiciousModifierPath(@"C:\Users\steve\AppData\Local\Temp\injector.exe")) return false;
            if (!IsSuspiciousModifierPath(@"C:\Users\steve\Downloads\loader.exe")) return false;
            return true;
        }
        catch { return false; }
    }
}
