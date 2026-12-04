package com.lzqlove.jiaowu.widget;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;

import org.junit.Test;

/**
 * 退出登录占位 payload 的角色保留：避免千恋万花组件徽章回退为默认的丛雨。
 */
public class WidgetPayloadCharacterTest {

    @Test
    public void loggedOutJsonKeepsSelectedCharacter() {
        WidgetPayload payload = WidgetPayload.parse(WidgetPayload.loggedOutJson("fangno"));

        assertFalse(payload.loggedIn);
        assertEquals("fangno", payload.character);
    }

    @Test
    public void loggedOutJsonWithoutCharacterFallsBackToMurasame() {
        assertEquals("murasame", WidgetPayload.parse(WidgetPayload.loggedOutJson("")).character);
    }
}
