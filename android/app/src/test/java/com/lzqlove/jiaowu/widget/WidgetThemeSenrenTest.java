package com.lzqlove.jiaowu.widget;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import com.lzqlove.jiaowu.R;

import org.junit.Test;

/**
 * 千恋万花组件的浅色限定：固定和纸配色，不跟随系统深色；
 * 不透明档铺和纸卡片，玻璃档铺半透明奶油底，全透明档铺低透明度和纸底。
 */
public class WidgetThemeSenrenTest {

    @Test
    public void opaqueUsesPaperCardAndLightInk() {
        WidgetTheme theme = WidgetTheme.senren(WidgetStore.STYLE_OPAQUE);

        assertTrue(theme.isSenren());
        assertFalse(theme.isDark());
        assertEquals(0xFFFFFDF7, theme.background);
        assertEquals(0xFF2B2622, theme.text);
        assertEquals(0xFF776D5F, theme.tertiary);
        assertEquals(0xFFA63A2E, theme.accent);
        assertEquals(R.drawable.widget_senren_bg, theme.rootBackgroundRes());
    }

    @Test
    public void glassUsesTranslucentCard() {
        WidgetTheme theme = WidgetTheme.senren(WidgetStore.STYLE_GLASS);

        assertTrue(theme.isSenren());
        assertEquals(R.drawable.widget_senren_glass, theme.rootBackgroundRes());
        // 玻璃 / 全透明档的底不可控，中灰文字要压深
        assertEquals(0xFF3A342E, theme.secondary);
        assertEquals(0xFF514A42, theme.tertiary);
    }

    @Test
    public void transparentUsesTranslucentPaper() {
        WidgetTheme theme = WidgetTheme.senren(WidgetStore.STYLE_TRANSPARENT);

        assertEquals(R.drawable.widget_senren_transparent, theme.rootBackgroundRes());
        // 透明档的底仍不可控，中灰文字要压深
        assertEquals(0xFF3A342E, theme.secondary);
        assertEquals(0xFF514A42, theme.tertiary);
    }

    @Test
    public void coursesUseSixColorPaletteWithWhiteInk() {
        WidgetTheme theme = WidgetTheme.senren(WidgetStore.STYLE_OPAQUE);

        assertEquals(0xFFA63A2E, theme.courseFill(0));
        assertEquals(0xFF2E4A6B, theme.courseFill(1));
        assertEquals(0xFF7468A8, theme.courseFill(2));
        assertEquals(0xFF5F7F53, theme.courseFill(3));
        assertEquals(0xFF7A4B63, theme.courseFill(4));
        assertEquals(0xFF2F6F6B, theme.courseFill(5));
        // 负数与越界也必须落在调色盘内
        assertEquals(0xFF2F6F6B, theme.courseFill(-1));
        assertEquals(0xFFA63A2E, theme.courseFill(6));
        assertEquals(0xFFFFFFFF, theme.courseInk());
    }

    @Test
    public void todayAccentStaysReadableOnWallpaper() {
        assertEquals(0xFFA63A2E, WidgetTheme.senren(WidgetStore.STYLE_OPAQUE).todayAccent());
        assertEquals(0xFF8F2D24, WidgetTheme.senren(WidgetStore.STYLE_GLASS).todayAccent());
        assertEquals(0xFF8F2D24, WidgetTheme.senren(WidgetStore.STYLE_TRANSPARENT).todayAccent());
    }
}
