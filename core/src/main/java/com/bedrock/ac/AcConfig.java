package com.bedrock.ac;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.Map;

/**
 * 零依赖配置：只支持扁平或一层嵌套的 JSON 对象（值可为数字 / 字符串 / 布尔 / null）。
 * 解析失败时保留默认值，不让反作弊把服务端拖崩。JSON 解析复用 {@link JsonLite}。
 */
public final class AcConfig {

    private final Map<String, Object> flat = new HashMap<>();
    private String secret = "bedrock-ac-change-me";
    private long attestWindowMs = 300_000L;

    public static AcConfig defaults() {
        return new AcConfig();
    }

    public static AcConfig load(Path path) {
        AcConfig cfg = new AcConfig();
        try {
            if (Files.isRegularFile(path)) {
                cfg.parse(Files.readString(path, StandardCharsets.UTF_8));
            }
        } catch (IOException | RuntimeException ignored) {
            // 配置坏了就退回默认值，绝不抛到宿主线程
        }
        return cfg;
    }

    /** 解析 JSON；返回 true 表示格式合法。 */
    public boolean parse(String json) {
        try {
            Map<String, Object> root = JsonLite.parseObject(json);
            flat.clear();
            for (Map.Entry<String, Object> e : root.entrySet()) {
                Object v = e.getValue();
                if (v instanceof Map<?, ?> nested) {
                    for (Map.Entry<?, ?> n : nested.entrySet()) {
                        flat.put(e.getKey() + "." + n.getKey(), n.getValue());
                    }
                } else {
                    flat.put(e.getKey(), v);
                }
            }
            String s = text("secret", null);
            if (s != null && !s.isBlank()) { secret = s; }
            attestWindowMs = (long) number("attestWindowMs", 300_000);
            return true;
        } catch (IllegalArgumentException bad) {
            return false;
        }
    }

    public String secret() { return secret; }
    public long attestWindowMs() { return Math.max(30_000L, attestWindowMs); }

    /** 轻特征只覆盖阈值/权重，不覆盖本地密钥与窗口。 */
    public void inheritCredentials(AcConfig base) {
        if (base != null) {
            this.secret = base.secret;
            this.attestWindowMs = base.attestWindowMs;
        }
    }

    public String text(String key, String def) {
        Object v = flat.get(key);
        return v instanceof String s ? s : def;
    }

    public double number(String key, double def) {
        Object v = flat.get(key);
        if (v instanceof Number n) { return n.doubleValue(); }
        if (v instanceof String s) {
            try { return Double.parseDouble(s); } catch (NumberFormatException ignored) { }
        }
        return def;
    }

    public boolean bool(String key, boolean def) {
        Object v = flat.get(key);
        return v instanceof Boolean b ? b : def;
    }

    public int weight(String rule, int def) {
        return (int) Math.round(number("deviceWeights." + rule, number("motionWeights." + rule, def)));
    }

    public double threshold(String key, double def) {
        return number("thresholds." + key, def);
    }
}
