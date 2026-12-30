package com.bedrock.ac;

import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Base64;

/**
 * 本地敏感值（客户端 deviceSecret）静态保护：AES-256-GCM，密钥由绑定串（机器码）派生。
 * 换机、复制配置文件到其他设备、或篡改密文都会解密失败（返回 null），迫使设备重新注册。
 */
public final class SecretBox {

    private static final String PREFIX = "v1:";
    private static final byte[] AAD = "BedrockAC-Device-v1".getBytes(StandardCharsets.UTF_8);
    private static final int IV_LEN = 12;
    private static final int TAG_BITS = 128;

    private SecretBox() { }

    public static boolean isSealed(String stored) {
        return stored != null && stored.startsWith(PREFIX);
    }

    /** 加密失败返回空串（调用方回落原文存储）。 */
    public static String encrypt(String plain, String bind) {
        if (plain == null || plain.isEmpty() || bind == null || bind.isEmpty()) {
            return "";
        }
        try {
            byte[] iv = new byte[IV_LEN];
            new SecureRandom().nextBytes(iv);
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.ENCRYPT_MODE, key(bind), new GCMParameterSpec(TAG_BITS, iv));
            c.updateAAD(AAD);
            byte[] ct = c.doFinal(plain.getBytes(StandardCharsets.UTF_8));
            byte[] out = new byte[IV_LEN + ct.length];
            System.arraycopy(iv, 0, out, 0, IV_LEN);
            System.arraycopy(ct, 0, out, IV_LEN, ct.length);
            return PREFIX + Base64.getEncoder().encodeToString(out);
        } catch (Exception e) {
            return "";
        }
    }

    /** 解密失败（绑定串不符 / 密文被改 / 格式不对）返回 null。 */
    public static String decrypt(String stored, String bind) {
        if (!isSealed(stored) || bind == null || bind.isEmpty()) {
            return null;
        }
        try {
            byte[] raw = Base64.getDecoder().decode(stored.substring(PREFIX.length()));
            if (raw.length < IV_LEN + 16) {
                return null;
            }
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.DECRYPT_MODE, key(bind), new GCMParameterSpec(TAG_BITS, raw, 0, IV_LEN));
            c.updateAAD(AAD);
            return new String(c.doFinal(raw, IV_LEN, raw.length - IV_LEN), StandardCharsets.UTF_8);
        } catch (Exception e) {
            return null;
        }
    }

    private static SecretKeySpec key(String bind) throws Exception {
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        byte[] k = md.digest(("BedrockAC-Device-v1|" + bind).getBytes(StandardCharsets.UTF_8));
        return new SecretKeySpec(k, "AES");
    }
}
