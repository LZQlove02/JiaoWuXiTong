package com.lzqlove.jiaowu;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;

import org.junit.Test;

/** PC 标准浏览器模式：桌面 UA 生成规则。 */
public class SsoLoginActivityUserAgentTest {

    private static final String DESKTOP_PREFIX =
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) ";

    @Test
    public void replacesMobileUserAgentAndKeepsChromiumVersion() {
        String androidUa = "Mozilla/5.0 (Linux; Android 14; 23127PN0CC Build/UKQ1.231003.002; wv) "
                + "AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 "
                + "Chrome/126.0.6478.122 Mobile Safari/537.36";

        String desktopUa = SsoLoginActivity.desktopUserAgent(androidUa);

        assertEquals(DESKTOP_PREFIX + "Chrome/126.0.6478.122 Safari/537.36", desktopUa);
        assertFalse(desktopUa.contains("Android"));
        assertFalse(desktopUa.contains("Mobile"));
    }

    @Test
    public void fallsBackToFixedChromeVersionWithoutChromiumVersion() {
        assertEquals(DESKTOP_PREFIX + "Chrome/120.0.0.0 Safari/537.36",
                SsoLoginActivity.desktopUserAgent(null));
        assertEquals(DESKTOP_PREFIX + "Chrome/120.0.0.0 Safari/537.36",
                SsoLoginActivity.desktopUserAgent(""));
    }
}
