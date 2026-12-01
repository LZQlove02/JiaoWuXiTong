package com.lzqlove.jiaowu;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.Base64;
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
        assertTrue("network_security_config.xml 中缺少 SHA-256 pin", matcher.find());

        byte[] digest = Base64.getDecoder().decode(matcher.group(1).trim());
        assertEquals(
                "SsoPin 与 network_security_config 的 SPKI 指纹不一致",
                toHex(digest),
                SsoPin.SPKI_SHA256);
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
