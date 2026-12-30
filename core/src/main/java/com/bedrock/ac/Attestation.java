package com.bedrock.ac;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.HashMap;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 双端插件握手：服务端发挑战，客户端插件用共享密钥对「nonce + 过期时间 + 客户端报告」
 * 做 HMAC-SHA256 签名；服务端校验签名、时效与防重放，并把客户端报告并进风控。
 *
 * <p>协议（纯文本，4 段，以 | 分隔，reportJson 允许含 |）：
 * <pre>
 *   challenge: nonce|expireMs
 *   response:  nonce|expireMs|reportJson|hmacHex
 *   hmac = HMAC_SHA256(secret, nonce + "|" + expireMs + "|" + reportJson)
 * </pre>
 * 注意：共享密钥只用于插件双端身份校验，不是加密信道；生产环境请配合服务端 TLS/专用端口。
 */
public final class Attestation {

    private static final SecureRandom RNG = new SecureRandom();
    private final AcConfig cfg;
    private final Map<String, Challenge> challenges = new HashMap<>();

    public Attestation(AcConfig cfg) {
        this.cfg = cfg == null ? AcConfig.defaults() : cfg;
    }

    public static final class Challenge {
        public final String nonce;
        public final long expireMs;
        public Challenge(String nonce, long expireMs) {
            this.nonce = nonce;
            this.expireMs = expireMs;
        }
        public String encode() { return nonce + "|" + expireMs; }
    }

    public static final class Result {
        public final boolean ok;
        public final String reason;
        public final Report clientReport;
        Result(boolean ok, String reason, Report clientReport) {
            this.ok = ok;
            this.reason = reason;
            this.clientReport = clientReport;
        }
    }

    public synchronized Challenge issue(String player, long nowMs) {
        byte[] buf = new byte[16];
        RNG.nextBytes(buf);
        String nonce = hex(buf);
        long expire = nowMs + cfg.attestWindowMs();
        Challenge c = new Challenge(nonce, expire);
        challenges.put(key(player), c);
        return c;
    }

    /** 客户端侧：对服务端挑战生成响应串。 */
    public static String respond(String challenge, String reportJson, String secret) {
        String[] parts = challenge.split("\\|", 2);
        if (parts.length != 2) { return null; }
        String nonce = parts[0];
        String expire = parts[1];
        String signed = nonce + "|" + expire + "|" + reportJson;
        return nonce + "|" + expire + "|" + reportJson + "|" + hmac(secret, signed);
    }

    /** 服务端侧：校验响应并把客户端报告解析出来。 */
    public synchronized Result verify(String player, String response, long nowMs) {
        if (response == null) { return fail("空响应"); }
        String[] parts = response.split("\\|", 4);
        if (parts.length != 4) { return fail("响应格式错误"); }
        String nonce = parts[0], expireStr = parts[1], reportJson = parts[2], sig = parts[3];
        Challenge c = challenges.remove(key(player));
        if (c == null) { return fail("无待验证挑战或已消费（重放）"); }
        if (!c.nonce.equals(nonce)) { return fail("nonce 不匹配"); }
        long expire;
        try { expire = Long.parseLong(expireStr); } catch (NumberFormatException e) { return fail("过期时间非法"); }
        if (expire != c.expireMs || nowMs > expire) { return fail("挑战已过期"); }
        String expected = hmac(cfg.secret(), nonce + "|" + expireStr + "|" + reportJson);
        if (!MessageDigest.isEqual(expected.getBytes(StandardCharsets.UTF_8),
                sig.getBytes(StandardCharsets.UTF_8))) {
            return fail("HMAC 签名不符");
        }
        return new Result(true, "ok", fromJson(reportJson, player));
    }

    public synchronized void purge(long nowMs) {
        challenges.entrySet().removeIf(e -> e.getValue().expireMs < nowMs);
    }

    private static Result fail(String reason) {
        return new Result(false, reason, null);
    }

    private static String key(String player) {
        return player == null ? "" : player;
    }

    public static String hmac(String secret, String data) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            return hex(mac.doFinal(data.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception e) {
            throw new IllegalStateException("HMAC 不可用", e);
        }
    }

    private static String hex(byte[] b) {
        StringBuilder sb = new StringBuilder(b.length * 2);
        for (byte x : b) { sb.append(String.format("%02x", x)); }
        return sb.toString();
    }

    /** 从客户端报告的顶层 JSON 字段还原最小报告对象（不依赖 JSON 库）。 */
    public static Report fromJson(String json, String fallbackSubject) {
        Report r = new Report().side("client");
        if (json == null || json.isBlank()) { return r.finish(); }
        String subject = stringField(json, "subject");
        r.subject(subject == null ? fallbackSubject : subject);
        String level = stringField(json, "level");
        r.score((int) Math.round(numField(json, "score", 0)));
        r.flagRoot("1".equals(stringField(json, "is_root")));
        r.flagEmulator("1".equals(stringField(json, "is_emulator")));
        r.flagDebugger(Boolean.parseBoolean(stringField(json, "debugger")));
        r.finish();
        // 尊重客户端原始分级，不让 finish() 按分数重算覆盖
        if (level != null) { r.levelFromClient(level); }
        Matcher m = Pattern.compile("\"rule\"\\s*:\\s*\"([^\"]+)\"").matcher(evidenceSection(json));
        while (m.find()) {
            r.evidence().add(new Report.Evidence(m.group(1), 0, "客户端上报"));
        }
        return r;
    }

    /** 扫描顶层字段，跳过嵌套对象/数组。 */
    private static String stringField(String json, String field) {
        String needle = "\"" + field + "\"";
        int i = json.indexOf(needle);
        if (i < 0) { return null; }
        // 根对象贡献 1 层深度，因此顶层字段必须恰好处于 depth == 1
        int depth = 0;
        boolean inStr = false;
        for (int p = 0; p < i; p++) {
            char c = json.charAt(p);
            if (c == '"' && !escaped(json, p)) {
                inStr = !inStr;
            } else if (!inStr) {
                if (c == '{' || c == '[') { depth++; }
                else if (c == '}' || c == ']') { depth--; }
            }
        }
        if (depth != 1 || inStr) { return null; }
        int colon = json.indexOf(':', i + needle.length());
        if (colon < 0) { return null; }
        int p = colon + 1;
        while (p < json.length() && Character.isWhitespace(json.charAt(p))) { p++; }
        if (p >= json.length()) { return null; }
        if (json.charAt(p) == '"') {
            StringBuilder sb = new StringBuilder();
            p++;
            while (p < json.length() && json.charAt(p) != '"') {
                if (json.charAt(p) == '\\' && p + 1 < json.length()) { p++; }
                sb.append(json.charAt(p++));
            }
            return sb.toString();
        }
        int end = p;
        while (end < json.length() && ",}] \n\r\t".indexOf(json.charAt(end)) < 0) { end++; }
        return json.substring(p, end);
    }

    /** 截取顶层 evidence 数组内容；找不到返回空串。 */
    private static String evidenceSection(String json) {
        int key = json.indexOf("\"evidence\"");
        if (key < 0) { return ""; }
        int open = json.indexOf('[', key);
        if (open < 0) { return ""; }
        int depth = 0;
        boolean inStr = false;
        for (int p = open; p < json.length(); p++) {
            char c = json.charAt(p);
            if (c == '"' && !escaped(json, p)) { inStr = !inStr; }
            else if (!inStr) {
                if (c == '[') { depth++; }
                else if (c == ']') {
                    depth--;
                    if (depth == 0) { return json.substring(open, p + 1); }
                }
            }
        }
        return "";
    }

    private static boolean escaped(String s, int quotePos) {
        int backslashes = 0;
        for (int p = quotePos - 1; p >= 0 && s.charAt(p) == '\\'; p--) { backslashes++; }
        return (backslashes & 1) == 1;
    }

    private static double numField(String json, String field, double def) {
        String s = stringField(json, field);
        if (s == null) { return def; }
        try { return Double.parseDouble(s); } catch (NumberFormatException e) { return def; }
    }
}
