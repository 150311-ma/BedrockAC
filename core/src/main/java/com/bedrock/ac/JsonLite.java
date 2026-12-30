package com.bedrock.ac;

import java.util.HashMap;
import java.util.Map;

/**
 * 零依赖极简 JSON 解析器（对象 / 数组跳过 / 字符串 / 数字 / true / false / null）。
 * 配置与独立风控服务的帧数据共用这一份，避免两处各写一套解析。
 */
public final class JsonLite {

    private JsonLite() { }

    /** 解析顶层 JSON 对象；格式非法抛 IllegalArgumentException。 */
    public static Map<String, Object> parseObject(String json) {
        if (json == null) { throw new IllegalArgumentException("null json"); }
        Parser p = new Parser(json);
        Map<String, Object> out = p.object();
        p.skipWs();
        if (p.pos != p.s.length()) { throw new IllegalArgumentException("trailing content"); }
        return out;
    }

    public static String str(Map<String, Object> m, String key, String def) {
        Object v = m == null ? null : m.get(key);
        return v instanceof String s ? s : def;
    }

    public static double num(Map<String, Object> m, String key, double def) {
        Object v = m == null ? null : m.get(key);
        if (v instanceof Number n) { return n.doubleValue(); }
        if (v instanceof String s) {
            try { return Double.parseDouble(s); } catch (NumberFormatException ignored) { }
        }
        return def;
    }

    public static boolean bool(Map<String, Object> m, String key, boolean def) {
        Object v = m == null ? null : m.get(key);
        return v instanceof Boolean b ? b : def;
    }

    public static String escape(String s) {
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
                    if (c < 0x20) { out.append(String.format("\\u%04x", (int) c)); }
                    else { out.append(c); }
                }
            }
        }
        return out.toString();
    }

    private static final class Parser {
        final String s;
        int pos;

        Parser(String s) { this.s = s; }

        void skipWs() {
            while (pos < s.length() && Character.isWhitespace(s.charAt(pos))) { pos++; }
        }

        char peek() {
            skipWs();
            if (pos >= s.length()) { throw new IllegalArgumentException("unexpected EOF"); }
            return s.charAt(pos);
        }

        Map<String, Object> object() {
            if (peek() != '{') { throw new IllegalArgumentException("expect {"); }
            pos++;
            Map<String, Object> out = new HashMap<>();
            if (peek() == '}') { pos++; return out; }
            while (true) {
                if (peek() != '"') { throw new IllegalArgumentException("expect key"); }
                String key = string();
                if (peek() != ':') { throw new IllegalArgumentException("expect :"); }
                pos++;
                out.put(key, value());
                char c = peek();
                if (c == ',') { pos++; continue; }
                if (c == '}') { pos++; return out; }
                throw new IllegalArgumentException("expect , or }");
            }
        }

        Object value() {
            char c = peek();
            return switch (c) {
                case '{' -> object();
                case '"' -> string();
                case 't' -> literal("true", Boolean.TRUE);
                case 'f' -> literal("false", Boolean.FALSE);
                case 'n' -> literal("null", null);
                case '[' -> array();
                default -> num();
            };
        }

        Object literal(String lit, Object val) {
            if (!s.startsWith(lit, pos)) { throw new IllegalArgumentException("bad literal"); }
            pos += lit.length();
            return val;
        }

        Object array() {
            pos++;
            if (peek() == ']') { pos++; return new Object[0]; }
            while (true) {
                value();
                char c = peek();
                if (c == ',') { pos++; continue; }
                if (c == ']') { pos++; return new Object[0]; }
                throw new IllegalArgumentException("expect , or ]");
            }
        }

        String string() {
            if (peek() != '"') { throw new IllegalArgumentException("expect string"); }
            pos++;
            StringBuilder sb = new StringBuilder();
            while (pos < s.length()) {
                char c = s.charAt(pos++);
                if (c == '"') { return sb.toString(); }
                if (c == '\\') {
                    if (pos >= s.length()) { break; }
                    char n = s.charAt(pos++);
                    switch (n) {
                        case '"', '\\', '/' -> sb.append(n);
                        case 'n' -> sb.append('\n');
                        case 'r' -> sb.append('\r');
                        case 't' -> sb.append('\t');
                        case 'u' -> {
                            if (pos + 4 > s.length()) { throw new IllegalArgumentException("bad unicode"); }
                            sb.append((char) Integer.parseInt(s.substring(pos, pos + 4), 16));
                            pos += 4;
                        }
                        default -> throw new IllegalArgumentException("bad escape");
                    }
                } else {
                    sb.append(c);
                }
            }
            throw new IllegalArgumentException("unterminated string");
        }

        Number num() {
            int start = pos;
            while (pos < s.length() && "-+.eE0123456789".indexOf(s.charAt(pos)) >= 0) { pos++; }
            if (start == pos) { throw new IllegalArgumentException("expect number"); }
            try {
                String v = s.substring(start, pos);
                return v.contains(".") || v.contains("e") || v.contains("E")
                        ? Double.parseDouble(v) : Long.parseLong(v);
            } catch (NumberFormatException e) {
                throw new IllegalArgumentException("bad number", e);
            }
        }
    }
}
