package com.bedrock.ac;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 统一报告。字段与网易 DRPF 对齐（is_root / is_emulator / debugger / device.*），
 * 另加 score / level / evidence / side，便于服务端与客户端报告并排比对。
 * 手写 JSON，不依赖 org.json，纯 JVM 可跑。
 */
public final class Report {

    public static final String MODULE = "bedrock-ac";
    public static final String VERSION = "1.0.0";

    private final List<Evidence> evidence = new ArrayList<>();
    private final Map<String, String> device = new LinkedHashMap<>();
    private int score;
    private String level = "clean";
    private String side = "client";
    private String subject = "";
    private boolean root;
    private boolean emulator;
    private boolean debugger;

    public static final class Evidence {
        public final String rule;
        public final int weight;
        public final String detail;

        public Evidence(String rule, int weight, String detail) {
            this.rule = rule;
            this.weight = weight;
            this.detail = detail;
        }
    }

    public Report device(String key, String value) {
        if (value != null) {
            device.put(key, value);
        }
        return this;
    }

    public Report hit(String rule, int weight, String detail) {
        if (weight <= 0) {
            return this;
        }
        evidence.add(new Evidence(rule, weight, detail));
        score += weight;
        return this;
    }

    public Report flagRoot(boolean value) { root = root || value; return this; }
    public Report flagEmulator(boolean value) { emulator = emulator || value; return this; }
    public Report flagDebugger(boolean value) { debugger = debugger || value; return this; }
    public Report side(String value) { side = value; return this; }
    public Report subject(String value) { subject = value == null ? "" : value; return this; }

    public Report finish() {
        score = Math.min(score, 100);
        if (score >= 70) {
            level = "block";
        } else if (score >= 40) {
            level = "review";
        } else if (score >= 15) {
            level = "notice";
        } else {
            level = "clean";
        }
        return this;
    }

    public Report score(int value) { this.score = Math.max(0, Math.min(100, value)); return this; }

    /** 合并客户端报告时保留客户端原始分级。 */
    public Report levelFromClient(String value) {
        this.level = value == null ? "clean" : value;
        return this;
    }

    public int score() { return score; }
    public String level() { return level; }
    public String side() { return side; }
    public String subject() { return subject; }
    public boolean isRoot() { return root; }
    public boolean isEmulator() { return emulator; }
    public boolean isDebugger() { return debugger; }
    public List<Evidence> evidence() { return evidence; }

    public boolean hasRule(String rule) {
        for (Evidence e : evidence) {
            if (e.rule.equals(rule)) {
                return true;
            }
        }
        return false;
    }

    public String summary() {
        StringBuilder sb = new StringBuilder();
        sb.append(String.format("side=%s subject=%s score=%d level=%s root=%b emu=%b dbg=%b rules=%d",
                side, subject, score, level, root, emulator, debugger, evidence.size()));
        for (Evidence e : evidence) {
            sb.append("\n  - ").append(e.rule).append(" (+").append(e.weight).append(") ").append(e.detail);
        }
        return sb.toString();
    }

    public String toJson() {
        StringBuilder sb = new StringBuilder(512);
        sb.append('{');
        kv(sb, "module", MODULE).append(',');
        kv(sb, "ver", VERSION).append(',');
        sb.append("\"time\":").append(System.currentTimeMillis() / 1000L).append(',');
        kv(sb, "side", side).append(',');
        kv(sb, "subject", subject).append(',');
        sb.append("\"is_root\":").append(root ? 1 : 0).append(',');
        sb.append("\"is_emulator\":").append(emulator ? 1 : 0).append(',');
        sb.append("\"debugger\":").append(debugger).append(',');
        sb.append("\"score\":").append(score).append(',');
        kv(sb, "level", level).append(',');
        sb.append("\"device\":{");
        boolean first = true;
        for (Map.Entry<String, String> e : device.entrySet()) {
            if (!first) { sb.append(','); }
            first = false;
            kv(sb, e.getKey(), e.getValue());
        }
        sb.append("},");
        sb.append("\"evidence\":[");
        for (int i = 0; i < evidence.size(); i++) {
            Evidence e = evidence.get(i);
            if (i > 0) { sb.append(','); }
            sb.append('{');
            kv(sb, "rule", e.rule).append(',');
            sb.append("\"weight\":").append(e.weight).append(',');
            kv(sb, "detail", e.detail);
            sb.append('}');
        }
        sb.append("]}");
        return sb.toString();
    }

    private static StringBuilder kv(StringBuilder sb, String key, String value) {
        sb.append('"').append(escape(key)).append("\":\"").append(escape(value)).append('"');
        return sb;
    }

    private static String escape(String s) {
        if (s == null) { return ""; }
        StringBuilder out = new StringBuilder(s.length() + 8);
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case '"' -> out.append("\\\"");
                case '\\' -> out.append("\\\\");
                case '\n' -> out.append("\\n");
                case '\r' -> out.append("\\r");
                case '\t' -> out.append("\\t");
                default -> {
                    if (c < 0x20) {
                        out.append(String.format("\\u%04x", (int) c));
                    } else {
                        out.append(c);
                    }
                }
            }
        }
        return out.toString();
    }
}
