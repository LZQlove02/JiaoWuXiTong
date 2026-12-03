package com.lzqlove.jiaowu;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import android.view.KeyEvent;

import org.junit.Test;

/** PC 标准浏览器模式：桌面快捷键映射（纯函数，不需要真机）。 */
public class SsoBrowserShortcutTest {

    @Test
    public void reloadShortcuts() {
        assertEquals(SsoLoginActivity.SHORTCUT_RELOAD,
                SsoLoginActivity.shortcutFor(KeyEvent.KEYCODE_F5, false, false));
        assertEquals(SsoLoginActivity.SHORTCUT_RELOAD,
                SsoLoginActivity.shortcutFor(KeyEvent.KEYCODE_R, true, false));
    }

    @Test
    public void historyShortcutsNeedAlt() {
        assertEquals(SsoLoginActivity.SHORTCUT_BACK,
                SsoLoginActivity.shortcutFor(KeyEvent.KEYCODE_DPAD_LEFT, false, true));
        assertEquals(SsoLoginActivity.SHORTCUT_FORWARD,
                SsoLoginActivity.shortcutFor(KeyEvent.KEYCODE_DPAD_RIGHT, false, true));
    }

    @Test
    public void zoomShortcutsNeedCtrl() {
        assertEquals(SsoLoginActivity.SHORTCUT_ZOOM_IN,
                SsoLoginActivity.shortcutFor(KeyEvent.KEYCODE_PLUS, true, false));
        assertEquals(SsoLoginActivity.SHORTCUT_ZOOM_IN,
                SsoLoginActivity.shortcutFor(KeyEvent.KEYCODE_EQUALS, true, false));
        assertEquals(SsoLoginActivity.SHORTCUT_ZOOM_IN,
                SsoLoginActivity.shortcutFor(KeyEvent.KEYCODE_NUMPAD_ADD, true, false));
        assertEquals(SsoLoginActivity.SHORTCUT_ZOOM_OUT,
                SsoLoginActivity.shortcutFor(KeyEvent.KEYCODE_MINUS, true, false));
        assertEquals(SsoLoginActivity.SHORTCUT_ZOOM_OUT,
                SsoLoginActivity.shortcutFor(KeyEvent.KEYCODE_NUMPAD_SUBTRACT, true, false));
    }

    @Test
    public void escapeClosesBrowser() {
        assertEquals(SsoLoginActivity.SHORTCUT_CLOSE,
                SsoLoginActivity.shortcutFor(KeyEvent.KEYCODE_ESCAPE, false, false));
    }

    @Test
    public void plainTypingIsLeftToWebView() {
        assertNull(SsoLoginActivity.shortcutFor(KeyEvent.KEYCODE_R, false, false));
        assertNull(SsoLoginActivity.shortcutFor(KeyEvent.KEYCODE_A, false, false));
        assertNull(SsoLoginActivity.shortcutFor(KeyEvent.KEYCODE_DPAD_LEFT, false, false));
        assertNull(SsoLoginActivity.shortcutFor(KeyEvent.KEYCODE_DPAD_RIGHT, false, false));
        assertNull(SsoLoginActivity.shortcutFor(KeyEvent.KEYCODE_DEL, false, false));
        assertNull(SsoLoginActivity.shortcutFor(KeyEvent.KEYCODE_ENTER, false, false));
    }
}
