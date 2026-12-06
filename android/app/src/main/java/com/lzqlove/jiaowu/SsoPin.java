package com.lzqlove.jiaowu;

import java.security.MessageDigest;
import java.security.PublicKey;
import java.security.cert.X509Certificate;
import java.util.Locale;

/**
 * 学校统一认证服务器公钥（SPKI）的 SHA-256 指纹，唯一来源。
 * 与 res/xml/network_security_config.xml 的 SPKI pin 同源同格式；
 * 证书轮换时两处必须一起核对（单测会校验两者一致）。
 */
final class SsoPin {

    static final String SPKI_SHA256 =
            "99:5B:60:6A:41:BD:E0:47:96:43:DA:85:34:7A:D8:47:"
                    + "1D:84:0A:65:E3:DE:66:D6:45:21:D3:7F:0D:E5:D5:A0";
    /**
     * 备用公钥指纹（SPKI SHA-256，十六进制，冒号分隔）。
     * 证书轮换前填入新公钥，并在 network_security_config.xml 的 pin-set 中加入对应 Base64 pin；
     * 留空表示未配置备用密钥。
     *
     * 注意：WebView 一侧的 pin-set 带 expiration 兜底，到期回退系统 CA 校验；
     * 这里的 Java 校验没有到期机制，因此更换证书时必须同步本文件，否则 SsoSilentRenewer
     * 仍按旧指纹判定，会把有效会话误判为不可恢复。
     */
    static final String SPKI_SHA256_BACKUP = "";
    /**
     * 过渡期兼容：旧版本固定的整张证书 DER SHA-256。
     * 仅用于 SPKI 配置异常/升级窗口内避免全员无法登录；完成线上证书验证后应移除。
     */
    static final String LEGACY_CERT_SHA256 =
            "85:BA:F1:69:43:27:A8:B7:82:D2:CE:BC:A6:A1:A8:14:"
                    + "E1:22:19:D3:F2:D6:4F:1B:F3:6B:A5:66:E9:13:4A:50";

    private SsoPin() {
    }

    static boolean matches(X509Certificate certificate) {
        if (certificate == null) return false;
        if (isPinnedHash(spkiSha256(certificate))) return true;
        return isLegacyCertHash(certSha256(certificate));
    }

    static boolean isLegacyCertHash(String hash) {
        return hash != null && LEGACY_CERT_SHA256.equals(hash);
    }

    static String certSha256(X509Certificate certificate) {
        if (certificate == null) return "";
        try {
            return sha256(certificate.getEncoded());
        } catch (Exception error) {
            return "";
        }
    }

    /** 主 pin 或已配置的备用 pin 任一命中即可。 */
    static boolean isPinnedHash(String hash) {
        if (hash == null || hash.isEmpty()) return false;
        if (SPKI_SHA256.equals(hash)) return true;
        return !SPKI_SHA256_BACKUP.isEmpty() && SPKI_SHA256_BACKUP.equals(hash);
    }

    /** 与 network_security_config.xml 的 pin 同一输入：公钥 SubjectPublicKeyInfo。 */
    static String spkiSha256(X509Certificate certificate) {
        if (certificate == null) return "";
        PublicKey key = certificate.getPublicKey();
        byte[] encoded = key == null ? null : key.getEncoded();
        return encoded == null ? "" : sha256(encoded);
    }

    static String sha256(byte[] data) {
        try {
            byte[] hash = MessageDigest.getInstance("SHA-256").digest(data);
            StringBuilder builder = new StringBuilder();
            for (int index = 0; index < hash.length; index += 1) {
                if (index > 0) builder.append(':');
                builder.append(String.format(Locale.US, "%02X", hash[index]));
            }
            return builder.toString();
        } catch (Exception error) {
            return "";
        }
    }
}
