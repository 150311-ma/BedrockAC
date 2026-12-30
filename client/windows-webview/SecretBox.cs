using System.Security.Cryptography;
using System.Text;

namespace BedrockAC.Client;

/// <summary>
/// 本地敏感值（deviceSecret）静态保护：AES-256-GCM，密钥由绑定串（本机机器码）派生。
/// 与 Java 端 SecretBox 同口径（前缀 v1:、AAD / 盐一致），换机或复制配置无法解密。
/// </summary>
internal static class SecretBox
{
    private const string Prefix = "v1:";
    private static readonly byte[] Aad = Encoding.UTF8.GetBytes("BedrockAC-Device-v1");
    private const int IvLen = 12;
    private const int TagLen = 16;

    public static bool IsSealed(string stored) =>
        !string.IsNullOrEmpty(stored) && stored.StartsWith(Prefix, StringComparison.Ordinal);

    public static string Encrypt(string plain, string bind)
    {
        if (string.IsNullOrEmpty(plain) || string.IsNullOrEmpty(bind)) return "";
        try
        {
            byte[] key = DeriveKey(bind);
            byte[] nonce = RandomNumberGenerator.GetBytes(IvLen);
            byte[] pt = Encoding.UTF8.GetBytes(plain);
            byte[] ct = new byte[pt.Length];
            byte[] tag = new byte[TagLen];
            using (var gcm = new AesGcm(key, TagLen)) gcm.Encrypt(nonce, pt, ct, tag, Aad);
            byte[] all = new byte[IvLen + ct.Length + TagLen];
            Buffer.BlockCopy(nonce, 0, all, 0, IvLen);
            Buffer.BlockCopy(ct, 0, all, IvLen, ct.Length);
            Buffer.BlockCopy(tag, 0, all, IvLen + ct.Length, TagLen);
            return Prefix + Convert.ToBase64String(all);
        }
        catch { return ""; }
    }

    public static string Decrypt(string stored, string bind)
    {
        if (!IsSealed(stored) || string.IsNullOrEmpty(bind)) return null;
        try
        {
            byte[] all = Convert.FromBase64String(stored.Substring(Prefix.Length));
            if (all.Length < IvLen + TagLen) return null;
            byte[] key = DeriveKey(bind);
            byte[] nonce = new byte[IvLen];
            byte[] tag = new byte[TagLen];
            byte[] ct = new byte[all.Length - IvLen - TagLen];
            Buffer.BlockCopy(all, 0, nonce, 0, IvLen);
            Buffer.BlockCopy(all, IvLen, ct, 0, ct.Length);
            Buffer.BlockCopy(all, IvLen + ct.Length, tag, 0, TagLen);
            byte[] pt = new byte[ct.Length];
            using (var gcm = new AesGcm(key, TagLen)) gcm.Decrypt(nonce, ct, tag, pt, Aad);
            return Encoding.UTF8.GetString(pt);
        }
        catch { return null; }
    }

    private static byte[] DeriveKey(string bind) =>
        SHA256.HashData(Encoding.UTF8.GetBytes("BedrockAC-Device-v1|" + bind));
}
