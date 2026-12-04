package com.lzqlove.jiaowu.widget;

import android.content.Context;
import android.content.res.Configuration;
import android.graphics.Color;

import com.lzqlove.jiaowu.R;

/**
 * 组件配色：与 App 内 theme.css 的变量保持一致，
 * system 时跟随系统深浅色，light/dark 由 App 主题设置指定。
 */
public final class WidgetTheme {

    public static final String SYSTEM = "system";
    public static final String LIGHT = "light";
    public static final String DARK = "dark";
    public static final String SENREN = "senren";

    public final boolean dark;
    public final boolean senren;
    public final int background;
    public final int text;
    public final int secondary;
    public final int tertiary;
    public final int border;
    public final int accent;
    // 背景样式：glass / transparent / opaque
    public final String style;

    private WidgetTheme(boolean dark, boolean senren, String style, int background, int text,
                        int secondary, int tertiary, int border, int accent) {
        this.dark = dark;
        this.senren = senren;
        this.style = style;
        this.background = background;
        this.text = text;
        this.secondary = secondary;
        this.tertiary = tertiary;
        this.border = border;
        this.accent = accent;
    }

    public static WidgetTheme resolve(Context context, String storedTheme, String style) {
        // 千恋万花组件固定浅色和纸，不跟随系统深色
        if (SENREN.equals(storedTheme)) return senren(style);
        boolean isDark;
        if (LIGHT.equals(storedTheme)) {
            isDark = false;
        } else if (DARK.equals(storedTheme)) {
            isDark = true;
        } else {
            int mode = context.getResources().getConfiguration().uiMode
                & Configuration.UI_MODE_NIGHT_MASK;
            isDark = mode == Configuration.UI_MODE_NIGHT_YES;
        }
        return isDark ? dark(style) : light(style);
    }

    /**
     * 用户自定义文字色：只用选中的颜色，二级/三级文字靠透明度保留层级。
     * 空串或非法值返回自身，继续用主题默认色。
     */
    public WidgetTheme withTextColor(String hex) {
        int color = parseTextColor(hex);
        if (color == 0) return this;
        return new WidgetTheme(dark, senren, style, background, color,
            withAlpha(color, 0xE6), withAlpha(color, 0xBF), border, accent);
    }

    // "#RRGGBB" -> 不透明 ARGB；非法或空返回 0（表示没设置）
    public static int parseTextColor(String hex) {
        if (hex == null) return 0;
        String value = hex.trim();
        if (value.length() != 7 || value.charAt(0) != '#') return 0;
        int rgb = 0;
        for (int i = 1; i < 7; i += 1) {
            int digit = Character.digit(value.charAt(i), 16);
            if (digit < 0) return 0;
            rgb = (rgb << 4) | digit;
        }
        return 0xFF000000 | rgb;
    }

    private static int withAlpha(int color, int alpha) {
        return (color & 0x00FFFFFF) | (alpha << 24);
    }

    public boolean isOpaque() {
        return WidgetStore.STYLE_OPAQUE.equals(style);
    }

    public boolean isGlass() {
        return WidgetStore.STYLE_GLASS.equals(style);
    }

    // 三档都铺和纸卡片：不透明为实色，玻璃与全透明使用不同透明度的奶油底
    public int rootBackgroundRes() {
        if (senren) {
            if (isOpaque()) return R.drawable.widget_senren_bg;
            if (isGlass()) return R.drawable.widget_senren_glass;
            return R.drawable.widget_senren_transparent;
        }
        if (isOpaque()) {
            return dark ? R.drawable.widget_bg_dark : R.drawable.widget_bg_light;
        }
        if (isGlass()) {
            return dark ? R.drawable.widget_glass_dark : R.drawable.widget_glass_light;
        }
        return 0;
    }

    // 布局与不透明一致：文字块不再单独铺底，整块卡片由 root 承担

    // 玻璃与全透明两档的底不可控（壁纸透出多少不知道），
    // 这两档的文字必须压到主文字级别，否则中灰落在壁纸上是 1.2:1（真机实测）。
    // 不透明档有实色卡片兜底，保留原来的中灰层级。
    private static boolean needsDeepText(String style) {
        return !WidgetStore.STYLE_OPAQUE.equals(style);
    }

    private static WidgetTheme light(String style) {
        boolean deep = needsDeepText(style);
        return new WidgetTheme(
            false,
            false,
            style,
            Color.parseColor("#FFFFFF"),
            Color.parseColor("#1A1C1F"),
            Color.parseColor(deep ? "#1A1C1F" : "#5F6368"),
            Color.parseColor(deep ? "#23272D" : "#6A7078"),
            Color.parseColor("#E6E8EB"),
            Color.parseColor("#1B5FAA")
        );
    }

    private static WidgetTheme dark(String style) {
        boolean deep = needsDeepText(style);
        return new WidgetTheme(
            true,
            false,
            style,
            Color.parseColor("#171B20"),
            Color.parseColor("#ECEDEE"),
            Color.parseColor(deep ? "#ECEDEE" : "#A0A6AD"),
            Color.parseColor(deep ? "#C6CCD4" : "#858D96"),
            Color.parseColor("#262B31"),
            Color.parseColor("#4A9BE8")
        );
    }

    // 千恋万花组件固定浅色和纸，不跟随系统深色。
    // 这里直接用 ARGB 常量，不调用 Color.parseColor：纯 JVM 单测可以覆盖配色。
    static WidgetTheme senren(String style) {
        boolean deep = needsDeepText(style);
        return new WidgetTheme(
            false,
            true,
            style,
            0xFFFFFDF7,
            0xFF2B2622,
            deep ? 0xFF3A342E : 0xFF6B6259,
            deep ? 0xFF514A42 : 0xFF776D5F,
            0xFFDED3C2,
            0xFFA63A2E
        );
    }

    // 全透明卡片：不再需要底色与衬底，只保留深色判断
    public boolean isDark() {
        return dark;
    }

    public boolean isSenren() {
        return senren;
    }

    public int gridLine() {
        if (senren) return isOpaque() ? 0x26A63A2E : 0x33A63A2E;
        // 玻璃档的网格退到 20%，否则和卡片渐变叠在一起显碎
        if (isGlass()) {
            return dark ? 0x33FFFFFF : 0x2E000000;
        }
        return dark ? 0x59FFFFFF : 0x4D000000;
    }

    // 今天列的底色：原 10% 落在壁纸上几乎看不出，提到 14%
    public int todayTint() {
        if (senren) return 0x14A63A2E;
        return dark ? 0x24FFFFFF : 0x241B5FAA;
    }

    // 今天的表头与圆点：透明 / 玻璃档的底是壁纸，主题蓝直接压上去实测 3.6:1，
    // 这两档单独压深一档到 #14508F；不透明档有实色卡片兜底，沿用主题蓝。
    public int todayAccent() {
        if (senren) return isOpaque() ? 0xFFA63A2E : 0xFF8F2D24;
        if (dark) return 0xFF4A9BE8;
        return isOpaque() ? 0xFF1B5FAA : 0xFF14508F;
    }

    public boolean isTransparent() {
        return WidgetStore.STYLE_TRANSPARENT.equals(style);
    }

    // 课程块的冷色三档（浅 / 中 / 深）：只换明度，色相锁在蓝—石板蓝
    private static final int[][] COOL_LIGHT = {
        {150, 178, 206}, {80, 124, 170}, {10, 40, 90}
    };
    private static final int[][] COOL_DARK = {
        {200, 220, 240}, {150, 185, 220}, {90, 130, 175}
    };

    // 千恋万花课表色：朱红、靛蓝、紫阳花、常盘绿、梅紫、深青
    private static final int[] SENREN_COURSE = {
        0xFFA63A2E, 0xFF2E4A6B, 0xFF7468A8, 0xFF5F7F53, 0xFF7A4B63, 0xFF2F6F6B
    };

    // 课程块填充：不透明档 20% 不透明度，液态玻璃档 40%（全透明档走液态玻璃，不用课程色）。
    // 0x33 / 0x66 正好对应 ARGB_4444 的 3/15、6/15，不会在 4bit 量化里跑偏。
    public int courseFill(int tier) {
        if (senren) return SENREN_COURSE[Math.floorMod(tier, SENREN_COURSE.length)];
        int[] c = (dark ? COOL_DARK : COOL_LIGHT)[Math.floorMod(tier, 3)];
        int alpha = isOpaque() ? 0x33 : 0x66;
        return Color.argb(alpha, c[0], c[1], c[2]);
    }

    // 课程块里的字：三档填充都浅（深色主题下都深），统一用同一种字色
    public int courseInk() {
        if (senren) return 0xFFFFFFFF;
        return dark ? 0xFFEAF1F8 : 0xFF12202C;
    }

    // 全透明档的液态玻璃块：半透明白 + 顶边高光（位图没有背景模糊，只能近似）
    public int glassFill() {
        return dark ? 0x28FFFFFF : 0x42FFFFFF;
    }

    public int glassHighlight() {
        return dark ? 0x3DFFFFFF : 0x8CFFFFFF;
    }

}