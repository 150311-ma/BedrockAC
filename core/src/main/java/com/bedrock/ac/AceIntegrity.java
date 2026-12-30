package com.bedrock.ac;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.MessageDigest;
import java.security.PrivateKey;
import java.security.PublicKey;
import java.security.Signature;
import java.security.spec.PKCS8EncodedKeySpec;
import java.security.spec.X509EncodedKeySpec;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.zip.CRC32;

/**
 * ACE 同款完整性校验：按腾讯 ACE 模块（libanort.so + __acinfo.tsc/__acinfo.tsd + RSA 签名）的
 * 二进制清单格式实现「gen / verify」两件事，纯 JVM 零依赖。
 *
 * <p>格式（从真实模块实测反向）：
 * <pre>
 *   __acinfo.tsc: [00 7f 54 7f][53 7f 43 00][count u32le] + count × [tag u32le][size u32le][crc32 u32le]
 *   __acinfo.tsd: [00 7f 54 7f][53 7f 44 00][count u32le] + N × [tag u32le][SHA-256 hex ASCII][0x00]
 *                 （实测原版 count=79 而实际 78 条，解析时接受 count == N 或 N+1）
 *   __acinfo.tsc.sig / .tsd.sig: RSA-2048 PKCS#1 v1.5 签名（SHA256withRSA，签名对象为对应文件原始字节）
 * </pre>
 * ACE 原版用内部 tag 映射文件；我们把 tag 定义为「相对路径 SHA-256 的前 4 字节」，这样校验器只凭
 * 清单 + 根目录就能对号入座，格式不变、语义自洽。
 *
 * <p>注意：不包含、不加载 ACE 的任何 .so 或 .sig（腾讯签名/代码无法也不该随我们分发）。
 */
public final class AceIntegrity {

    public static final byte[] MAGIC = {0x00, 0x7f, 0x54, 0x7f};
    public static final byte[] TYPE_TSC = {0x53, 0x7f, 0x43, 0x00};
    public static final byte[] TYPE_TSD = {0x53, 0x7f, 0x44, 0x00};

    public record TscRecord(int tag, long size, int crc32) { }
    public record TsdRecord(int tag, String sha256) { }

    public static final class Result {
        public final boolean ok;
        public final List<String> problems;
        Result(boolean ok, List<String> problems) { this.ok = ok; this.problems = problems; }
        public String summary() { return ok ? "OK" : ("FAIL(" + problems.size() + "): " + String.join("; ", problems)); }
    }

    private AceIntegrity() { }

    // ------------------------------------------------------------ 解析

    public static List<TscRecord> parseTsc(byte[] data) {
        checkHeader(data, TYPE_TSC, "__acinfo.tsc");
        List<TscRecord> out = new ArrayList<>();
        int off = 12;
        while (off + 12 <= data.length) {
            int tag = le32(data, off);
            long size = le32(data, off + 4) & 0xffffffffL;
            int crc = le32(data, off + 8);
            out.add(new TscRecord(tag, size, crc));
            off += 12;
        }
        if (off != data.length) { throw new IllegalArgumentException("tsc 尾部有多余字节: " + (data.length - off)); }
        int declared = le32(data, 8);
        if (declared != out.size()) { throw new IllegalArgumentException("tsc count 字段 " + declared + " != 记录数 " + out.size()); }
        return out;
    }

    public static List<TsdRecord> parseTsd(byte[] data) {
        checkHeader(data, TYPE_TSD, "__acinfo.tsd");
        List<TsdRecord> out = new ArrayList<>();
        int off = 12;
        while (off + 4 <= data.length) {
            int tag = le32(data, off);
            off += 4;
            int end = off;
            while (end < data.length && data[end] != 0) { end++; }
            if (end >= data.length) { break; }
            String hex = new String(data, off, end - off, StandardCharsets.US_ASCII).trim();
            off = end + 1;
            if (!hex.isEmpty()) { out.add(new TsdRecord(tag, hex)); }
        }
        int declared = le32(data, 8);
        // 实测 ACE 原版 __acinfo.tsd：count 字段 79，NUL 结尾记录 78 条（固定多 1）；生成侧写精确条数，两种都接受
        if (declared != out.size() && declared != out.size() + 1) {
            throw new IllegalArgumentException("tsd count 字段 " + declared + " 与记录数 " + out.size() + " 不符");
        }
        return out;
    }

    private static void checkHeader(byte[] data, byte[] type, String name) {
        if (data == null || data.length < 12) { throw new IllegalArgumentException(name + " 太短"); }
        for (int i = 0; i < 4; i++) {
            if (data[i] != MAGIC[i] || data[4 + i] != type[i]) {
                throw new IllegalArgumentException(name + " 头部 magic/type 不匹配");
            }
        }
    }

    // ------------------------------------------------------------ 生成

    /** tag = 相对路径 SHA-256 的前 4 字节按大端读成 int。 */
    public static int tagOf(String relativePath) {
        byte[] d = sha256(relativePath.replace('\\', '/').getBytes(StandardCharsets.UTF_8));
        return ((d[0] & 0xff) << 24) | ((d[1] & 0xff) << 16) | ((d[2] & 0xff) << 8) | (d[3] & 0xff);
    }

    /** 为 root 目录（递归所有文件，跳过 *.__acinfo.* 自身）生成 ACE 格式的清单到 outDir 并签名。 */
    public static void generateManifest(Path root, Path outDir, PrivateKey privateKey) throws Exception {
        TreeMap<String, Path> files = listFiles(root);
        List<TscRecord> tsc = new ArrayList<>();
        List<TsdRecord> tsd = new ArrayList<>();
        for (Map.Entry<String, Path> e : files.entrySet()) {
            byte[] data = Files.readAllBytes(e.getValue());
            int tag = tagOf(e.getKey());
            CRC32 c = new CRC32();
            c.update(data);
            tsc.add(new TscRecord(tag, data.length, (int) c.getValue()));
            tsd.add(new TsdRecord(tag, sha256Hex(data)));
        }
        byte[] tscBytes = buildTsc(tsc);
        byte[] tsdBytes = buildTsd(tsd);
        Files.createDirectories(outDir);
        Files.write(outDir.resolve("__acinfo.tsc"), tscBytes);
        Files.write(outDir.resolve("__acinfo.tsd"), tsdBytes);
        Files.write(outDir.resolve("__acinfo.tsc.sig"), sign(tscBytes, privateKey));
        Files.write(outDir.resolve("__acinfo.tsd.sig"), sign(tsdBytes, privateKey));
    }

    public static byte[] buildTsc(List<TscRecord> recs) {
        ByteArrayOutputStream o = new ByteArrayOutputStream(12 + recs.size() * 12);
        o.writeBytes(MAGIC); o.writeBytes(TYPE_TSC); writeLe32(o, recs.size());
        for (TscRecord r : recs) { writeLe32(o, r.tag()); writeLe32(o, r.size()); writeLe32(o, r.crc32()); }
        return o.toByteArray();
    }

    public static byte[] buildTsd(List<TsdRecord> recs) {
        ByteArrayOutputStream o = new ByteArrayOutputStream(12 + recs.size() * 70);
        o.writeBytes(MAGIC); o.writeBytes(TYPE_TSD); writeLe32(o, recs.size());
        for (TsdRecord r : recs) {
            writeLe32(o, r.tag());
            o.writeBytes(r.sha256().getBytes(StandardCharsets.US_ASCII));
            o.write(0);
        }
        return o.toByteArray();
    }

    // ------------------------------------------------------------ 校验

    /** 校验清单签名 + 目录内每个文件的 size/crc32/sha256；任何不符→ ok=false。 */
    public static Result verifyManifest(Path root, Path manifestDir, PublicKey publicKey) {
        List<String> problems = new ArrayList<>();
        try {
            for (String name : new String[] {"__acinfo.tsc", "__acinfo.tsd",
                    "__acinfo.tsc.sig", "__acinfo.tsd.sig"}) {
                if (!Files.isRegularFile(manifestDir.resolve(name))) {
                    problems.add("缺少清单文件: " + name);
                }
            }
            if (!problems.isEmpty()) { return new Result(false, problems); }
            byte[] tscBytes = Files.readAllBytes(manifestDir.resolve("__acinfo.tsc"));
            byte[] tsdBytes = Files.readAllBytes(manifestDir.resolve("__acinfo.tsd"));
            byte[] tscSig = Files.readAllBytes(manifestDir.resolve("__acinfo.tsc.sig"));
            byte[] tsdSig = Files.readAllBytes(manifestDir.resolve("__acinfo.tsd.sig"));
            if (publicKey != null) {
                if (!verify(tscBytes, tscSig, publicKey)) { problems.add("__acinfo.tsc.sig 签名不符"); }
                if (!verify(tsdBytes, tsdSig, publicKey)) { problems.add("__acinfo.tsd.sig 签名不符"); }
            }
            List<TscRecord> tsc = parseTsc(tscBytes);
            List<TsdRecord> tsd = parseTsd(tsdBytes);
            Map<Integer, TscRecord> byTagTsc = new HashMap<>();
            for (TscRecord r : tsc) { byTagTsc.put(r.tag(), r); }
            Map<Integer, TsdRecord> byTagTsd = new HashMap<>();
            for (TsdRecord r : tsd) { byTagTsd.put(r.tag(), r); }

            TreeMap<String, Path> files = listFiles(root);
            for (Map.Entry<String, Path> e : files.entrySet()) {
                int tag = tagOf(e.getKey());
                byte[] data = Files.readAllBytes(e.getValue());
                TscRecord t = byTagTsc.get(tag);
                TsdRecord s = byTagTsd.get(tag);
                if (t == null || s == null) { problems.add("清单里没有文件: " + e.getKey()); continue; }
                CRC32 c = new CRC32();
                c.update(data);
                if (t.size() != data.length) { problems.add("size 不符: " + e.getKey()); }
                if (t.crc32() != (int) c.getValue()) { problems.add("crc32 不符: " + e.getKey()); }
                if (!s.sha256().equalsIgnoreCase(sha256Hex(data))) { problems.add("sha256 不符: " + e.getKey()); }
            }
            if (files.size() != byTagTsc.size() || files.size() != byTagTsd.size()) {
                problems.add("清单条目数(" + byTagTsc.size() + ")与目录文件数(" + files.size() + ")不一致");
            }
        } catch (Exception e) {
            problems.add("校验异常: " + e.getMessage());
        }
        return new Result(problems.isEmpty(), problems);
    }

    public static boolean verify(byte[] data, byte[] signature, PublicKey key) {
        try {
            Signature s = Signature.getInstance("SHA256withRSA");
            s.initVerify(key);
            s.update(data);
            return s.verify(signature);
        } catch (Exception e) {
            return false;
        }
    }

    public static byte[] sign(byte[] data, PrivateKey key) throws Exception {
        Signature s = Signature.getInstance("SHA256withRSA");
        s.initSign(key);
        s.update(data);
        return s.sign();
    }

    // ------------------------------------------------------------ 密钥

    public static KeyPair generateKeyPair() throws Exception {
        KeyPairGenerator g = KeyPairGenerator.getInstance("RSA");
        g.initialize(2048);
        return g.generateKeyPair();
    }

    public static void writeKeyPair(Path dir) throws Exception {
        KeyPair kp = generateKeyPair();
        Files.createDirectories(dir);
        Files.write(dir.resolve("ace_pub.der"), kp.getPublic().getEncoded());
        Files.write(dir.resolve("ace_priv.der"), kp.getPrivate().getEncoded());
    }

    public static PublicKey loadPublicKey(Path der) throws Exception {
        return KeyFactory.getInstance("RSA").generatePublic(new X509EncodedKeySpec(Files.readAllBytes(der)));
    }

    public static PrivateKey loadPrivateKey(Path der) throws Exception {
        return KeyFactory.getInstance("RSA").generatePrivate(new PKCS8EncodedKeySpec(Files.readAllBytes(der)));
    }

    // ------------------------------------------------------------ 工具

    private static TreeMap<String, Path> listFiles(Path root) throws IOException {
        TreeMap<String, Path> out = new TreeMap<>();
        try (var st = Files.walk(root)) {
            for (Path p : (Iterable<Path>) st::iterator) {
                if (!Files.isRegularFile(p)) { continue; }
                String rel = root.relativize(p).toString().replace('\\', '/');
                if (rel.endsWith(".sig") || rel.contains("__acinfo")) { continue; }
                out.put(rel, p);
            }
        }
        return out;
    }

    private static int le32(byte[] b, int off) {
        return (b[off] & 0xff) | ((b[off + 1] & 0xff) << 8) | ((b[off + 2] & 0xff) << 16) | ((b[off + 3] & 0xff) << 24);
    }

    private static void writeLe32(ByteArrayOutputStream o, long v) {
        o.write((int) (v & 0xff)); o.write((int) ((v >> 8) & 0xff));
        o.write((int) ((v >> 16) & 0xff)); o.write((int) ((v >> 24) & 0xff));
    }

    public static byte[] sha256(byte[] data) {
        try { return MessageDigest.getInstance("SHA-256").digest(data); }
        catch (Exception e) { throw new IllegalStateException(e); }
    }

    public static String sha256Hex(byte[] data) {
        byte[] d = sha256(data);
        StringBuilder sb = new StringBuilder(d.length * 2);
        for (byte b : d) { sb.append(String.format("%02x", b)); }
        return sb.toString();
    }

    // ------------------------------------------------------------ CLI

    public static void main(String[] args) throws Exception {
        if (args.length == 0) {
            System.out.println("用法: AceIntegrity keygen <outDir> | gen <dir> <manifestDir> <priv.der> | verify <dir> <manifestDir> <pub.der>");
            return;
        }
        switch (args[0]) {
            case "keygen" -> { writeKeyPair(Path.of(args[1])); System.out.println("写出 ace_pub.der / ace_priv.der -> " + args[1]); }
            case "gen" -> {
                generateManifest(Path.of(args[1]), Path.of(args[2]), loadPrivateKey(Path.of(args[3])));
                System.out.println("已生成 __acinfo.tsc / __acinfo.tsd + 签名 -> " + args[2]);
            }
            case "verify" -> {
                Result r = verifyManifest(Path.of(args[1]), Path.of(args[2]), loadPublicKey(Path.of(args[3])));
                System.out.println(r.summary());
                if (!r.ok) { System.exit(1); }
            }
            default -> { System.err.println("未知子命令 " + args[0]); System.exit(2); }
        }
    }
}
