package com.lzqlove.jiaowu;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.Base64;
import java.util.HashSet;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** 证书固定配置一致性：Java 内置 SPKI 指纹必须与 network_security_config.xml 的 pin 相同。 */
public class SsoPinTest {

    @Test
    public void networkSecurityConfigUsesSameSpkiPin() throws Exception {
        File xml = new File("src/main/res/xml/network_security_config.xml");
        if (!xml.isFile()) {
            // 不同 Gradle 版本的工作目录可能是模块目录或 android 根目录
            xml = new File("app/src/main/res/xml/network_security_config.xml");
        }
        assertTrue("未找到 network_security_config.xml：" + xml.getAbsolutePath(), xml.isFile());

        String content = new String(Files.readAllBytes(xml.toPath()), StandardCharsets.UTF_8);
        Matcher matcher = Pattern
                .compile("<pin\\s+digest=\"SHA-256\"\\s*>\\s*([^<]+?)\\s*</pin>")
                .matcher(content);
        Set<String> pins = new HashSet<>();
        while (matcher.find()) {
            pins.add(toHex(Base64.getDecoder().decode(matcher.group(1).trim())));
        }
        assertFalse("network_security_config.xml 中缺少 SHA-256 pin", pins.isEmpty());

        // 允许轮换期同时配置旧/新 pin：主 pin 与已配置的备用 pin 都必须出现在 XML 中
        assertTrue(
                "SsoPin 主指纹不在 network_security_config.xml 的 pin-set 中",
                pins.contains(SsoPin.SPKI_SHA256));
        if (!SsoPin.SPKI_SHA256_BACKUP.isEmpty()) {
            assertTrue(
                    "SsoPin 备用指纹不在 network_security_config.xml 的 pin-set 中",
                    pins.contains(SsoPin.SPKI_SHA256_BACKUP));
        }
    }

    @Test
    public void acceptsPrimaryPinAndRejectsUnknown() {
        assertTrue(SsoPin.isPinnedHash(SsoPin.SPKI_SHA256));
        assertFalse(SsoPin.isPinnedHash(""));
        assertFalse(SsoPin.isPinnedHash(null));
        assertFalse(SsoPin.isPinnedHash(
                "00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:"
                        + "00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00"));
        if (!SsoPin.SPKI_SHA256_BACKUP.isEmpty()) {
            assertTrue(SsoPin.isPinnedHash(SsoPin.SPKI_SHA256_BACKUP));
        }
        // 过渡期兼容旧 DER 指纹，但 SPKI 指纹不能误判为 DER
        assertTrue(SsoPin.isLegacyCertHash(SsoPin.LEGACY_CERT_SHA256));
        assertFalse(SsoPin.isLegacyCertHash(SsoPin.SPKI_SHA256));
    }

    private static String toHex(byte[] bytes) {
        StringBuilder builder = new StringBuilder();
        for (int index = 0; index < bytes.length; index += 1) {
            if (index > 0) builder.append(':');
            builder.append(String.format("%02X", bytes[index]));
        }
        return builder.toString();
    }
}
