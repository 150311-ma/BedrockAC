package com.bedrock.ac.client;

import javax.swing.JOptionPane;
import javax.swing.SwingUtilities;
import java.io.IOException;
import java.io.Writer;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.DirectoryStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.jar.JarFile;
import java.util.jar.Manifest;

/**
 * 独立更新进程（由旧客户端在发现新版本时启动，旧客户端随即退出释放文件锁）：
 *   1) 等待旧客户端进程退出；
 *   2) 下载新版客户端 jar 到临时文件并校验（大小 / zip 魔数 / Main-Class）；
 *   3) 将旧版客户端改名备份（.bak-时间戳）；
 *   4) 把新版安装到原位置并再次校验；
 *   5) 安装成功后删除旧版备份；
 *   6) 启动新版客户端（失败则恢复旧版并以 --no-auto-update 重新打开，避免自动更新死循环）。
 * 参数：&lt;parentPid&gt; &lt;jarPath&gt; &lt;host&gt; &lt;channel&gt; &lt;clientKey&gt; &lt;targetVersion&gt;
 */
public class ClientUpdater {
    public static void main(String[] args) {
        String logFile = null;
        Path jarPath = null;
        Path backupRef = null;
        try {
            if (args == null || args.length < 6) throw new IllegalArgumentException("参数不足");
            long pid = Long.parseLong(args[0]);
            jarPath = Paths.get(args[1]).toAbsolutePath();
            String host = args[2];
            String channel = args[3];
            String clientKey = args[4] == null ? "" : args[4];
            String target = args[5];
            logFile = jarPath.resolveSibling(jarPath.getFileName().toString() + ".update.log").toString();
            ulog(logFile, "开始更新：pid=" + pid + " target=" + target + " jar=" + jarPath);
            waitForExit(pid, 20000);
            Thread.sleep(350);
            // 1) 下载新版 jar 到同目录临时文件
            String url = host + "/api/public/client/jar?channel=" + channel;
            Path tmp = jarPath.resolveSibling(jarPath.getFileName().toString() + ".new");
            Files.deleteIfExists(tmp);
            ulog(logFile, "下载 " + url);
            HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10))
                    .followRedirects(HttpClient.Redirect.NORMAL).build();
            HttpRequest.Builder rb = HttpRequest.newBuilder(URI.create(url)).timeout(Duration.ofSeconds(60)).GET();
            if (clientKey != null && !clientKey.isEmpty()) rb.header("X-Client-Key", clientKey);
            HttpResponse<byte[]> res = http.send(rb.build(), HttpResponse.BodyHandlers.ofByteArray());
            if (res.statusCode() != 200) throw new IOException("下载新版失败：HTTP " + res.statusCode());
            byte[] data = res.body();
            if (data == null || data.length < 30000) throw new IOException("下载内容过小/不完整（" + (data == null ? 0 : data.length) + " 字节）");
            if (!(data[0] == 'P' && data[1] == 'K')) throw new IOException("下载内容不是有效的 jar 包");
            Files.write(tmp, data, StandardOpenOption.CREATE, StandardOpenOption.TRUNCATE_EXISTING);
            verifyJar(tmp);
            // 2) 旧版改名备份
            Path backup = jarPath.resolveSibling(jarPath.getFileName().toString() + ".bak-" + System.currentTimeMillis());
            Files.move(jarPath, backup, StandardCopyOption.REPLACE_EXISTING);
            backupRef = backup;
            ulog(logFile, "旧版已改名备份：" + backup.getFileName());
            // 3) 安装新版（同目录 rename 覆盖；失败则回滚）
            try {
                try { Files.move(tmp, jarPath, StandardCopyOption.REPLACE_EXISTING); }
                catch (Exception eMove) {
                    Files.copy(tmp, jarPath, StandardCopyOption.REPLACE_EXISTING);
                    Files.deleteIfExists(tmp);
                }
                verifyJar(jarPath);
            } catch (Exception eInst) {
                try {
                    if (Files.exists(backup)) {
                        Files.deleteIfExists(jarPath);
                        Files.move(backup, jarPath, StandardCopyOption.REPLACE_EXISTING);
                        backupRef = null;
                    }
                } catch (Exception eRestore) { ulog(logFile, "回滚旧版失败：" + eRestore); }
                throw eInst;
            }
            // 4) 安装成功后删除旧版备份
            try {
                Files.deleteIfExists(backup);
                backupRef = null;
                ulog(logFile, "新版安装完成，已删除旧版备份");
            } catch (Exception eDel) {
                ulog(logFile, "旧版备份删除失败（可手动删除）：" + backup + " " + eDel);
            }
            try { Files.deleteIfExists(tmp); } catch (Exception ignored) { }
            ulog(logFile, "更新成功 v" + target);
            if (!"1".equals(System.getenv("BEDROCKAC_UPDATER_NO_LAUNCH"))) launchJar(jarPath, null);
        } catch (Throwable e) {
            ulog(logFile, "更新失败：" + e);
            try {
                if (jarPath != null) {
                    Path restore = backupRef;
                    if (restore == null || !Files.exists(restore)) {
                        Path dir = jarPath.getParent();
                        if (dir != null && Files.isDirectory(dir)) {
                            try (DirectoryStream<Path> ds = Files.newDirectoryStream(dir, jarPath.getFileName().toString() + ".bak-*")) {
                                for (Path p : ds) {
                                    if (restore == null || Files.getLastModifiedTime(p).toMillis() > Files.getLastModifiedTime(restore).toMillis()) restore = p;
                                }
                            }
                        }
                    }
                    if (restore != null && Files.exists(restore)) {
                        try {
                            Files.deleteIfExists(jarPath);
                            Files.move(restore, jarPath, StandardCopyOption.REPLACE_EXISTING);
                            backupRef = null;
                            ulog(logFile, "已恢复旧版客户端");
                        } catch (Exception eR) { ulog(logFile, "恢复旧版失败：" + eR); }
                    }
                    if (Files.exists(jarPath)) {
                        if (!"1".equals(System.getenv("BEDROCKAC_UPDATER_NO_LAUNCH"))) launchJar(jarPath, "--no-auto-update");
                    }
                }
            } catch (Exception ignored) { }
            try {
                DedicatedClient.installDarkTheme();
                SwingUtilities.invokeAndWait(() -> {
                    try {
                        JOptionPane.showMessageDialog(null, "自动更新失败：" + e.getMessage() + "\n已恢复旧版客户端并重新打开，请稍后再试。", "更新失败", JOptionPane.WARNING_MESSAGE);
                    } catch (Throwable ignored) { }
                });
            } catch (Throwable ignored) { }
        }
        System.exit(0);
    }

    private static void waitForExit(long pid, long timeoutMs) {
        long end = System.currentTimeMillis() + timeoutMs;
        while (System.currentTimeMillis() < end) {
            boolean alive = ProcessHandle.of(pid).map(ProcessHandle::isAlive).orElse(false);
            if (!alive) return;
            try { Thread.sleep(200); } catch (InterruptedException e) { return; }
        }
    }

    private static void verifyJar(Path p) throws IOException {
        if (!Files.isRegularFile(p) || Files.size(p) < 30000) throw new IOException("jar 文件大小异常");
        try (JarFile jf = new JarFile(p.toFile())) {
            Manifest mf = jf.getManifest();
            String main = mf == null ? null : mf.getMainAttributes().getValue("Main-Class");
            if (main == null || !main.contains("DedicatedClient")) throw new IOException("jar 缺少有效的启动入口");
        }
    }

    private static void launchJar(Path jar, String extraArg) throws IOException {
        boolean win = System.getProperty("os.name", "").toLowerCase().contains("win");
        Path exe = Paths.get(System.getProperty("java.home"), "bin", win ? "javaw.exe" : "java");
        if (!Files.isExecutable(exe)) exe = Paths.get(System.getProperty("java.home"), "bin", "java");
        List<String> cmd = new ArrayList<>();
        cmd.add(exe.toString());
        cmd.add("-jar");
        cmd.add(jar.toString());
        if (extraArg != null) cmd.add(extraArg);
        ProcessBuilder pb = new ProcessBuilder(cmd);
        if (jar.getParent() != null) pb.directory(jar.getParent().toFile());
        pb.redirectOutput(ProcessBuilder.Redirect.DISCARD);
        pb.redirectError(ProcessBuilder.Redirect.DISCARD);
        pb.start();
    }

    private static void ulog(String logFile, String msg) {
        if (logFile == null) return;
        try (Writer w = Files.newBufferedWriter(Paths.get(logFile), StandardCharsets.UTF_8, StandardOpenOption.CREATE, StandardOpenOption.APPEND)) {
            w.write("[" + LocalDateTime.now().withNano(0) + "] " + msg + System.lineSeparator());
        } catch (Exception ignored) { }
    }
}
