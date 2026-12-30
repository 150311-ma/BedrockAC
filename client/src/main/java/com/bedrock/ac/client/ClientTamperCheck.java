package com.bedrock.ac.client;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.List;

/**
 * 客户端文件完整性校验：清单每行 "<相对路径> <sha256>"，# 开头为注释。
 * 用来发现客户端插件 / 资源包被替换，纯 JVM，Android 与 PC 伴生端都能用。
 */
public final class ClientTamperCheck {

    private ClientTamperCheck() { }

    /** 返回被改动或缺失的文件相对路径列表；清单不存在返回空列表。 */
    public static List<String> verify(Path manifest, Path root) {
        List<String> bad = new ArrayList<>();
        if (manifest == null || root == null || !Files.isRegularFile(manifest)) { return bad; }
        try {
            for (String line : Files.readAllLines(manifest, StandardCharsets.UTF_8)) {
                String s = line.trim();
                if (s.isEmpty() || s.startsWith("#")) { continue; }
                String[] parts = s.split("\\s+", 2);
                if (parts.length != 2) { continue; }
                Path target = root.resolve(parts[0]).normalize();
                if (!target.startsWith(root.normalize())) { bad.add(parts[0] + " (越界路径)"); continue; }
                String actual = sha256(target);
                if (actual == null || !actual.equalsIgnoreCase(parts[1].trim())) {
                    bad.add(parts[0]);
                }
            }
        } catch (IOException ignored) { }
        return bad;
    }

    /** ACE 格式清单校验（__acinfo.tsc/tsd + RSA-2048 签名）；返回问题列表，空 = 通过。 */
    public static List<String> verifyAce(Path manifestDir, Path root, java.security.PublicKey key) {
        com.bedrock.ac.AceIntegrity.Result r = com.bedrock.ac.AceIntegrity.verifyManifest(root, manifestDir, key);
        return r.ok ? new ArrayList<>() : new ArrayList<>(r.problems);
    }

    public static String sha256(Path path) {
        try {
            if (!Files.isRegularFile(path)) { return null; }
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] data = Files.readAllBytes(path);
            byte[] digest = md.digest(data);
            StringBuilder sb = new StringBuilder(digest.length * 2);
            for (byte b : digest) { sb.append(String.format("%02x", b)); }
            return sb.toString();
        } catch (Exception e) {
            return null;
        }
    }
}
