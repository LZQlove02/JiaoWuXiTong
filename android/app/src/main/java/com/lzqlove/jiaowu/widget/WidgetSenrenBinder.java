package com.lzqlove.jiaowu.widget;

import android.view.View;
import android.widget.RemoteViews;

import com.lzqlove.jiaowu.R;

/**
 * 千恋万花彩蛋的组件装饰：鸟居、角色徽章、金线分隔、footer 灯笼与 4x4 角色水印。
 * 所有视图在非 senren 主题下一律 GONE，避免 RemoteViews 复用视图时残留。
 */
final class WidgetSenrenBinder {

    private WidgetSenrenBinder() {
    }

    static void bind(RemoteViews views, WidgetTheme theme, WidgetPayload payload) {
        boolean senren = theme.isSenren();
        views.setViewVisibility(R.id.widget_torii, senren ? View.VISIBLE : View.GONE);
        if (senren) {
            views.setInt(R.id.widget_torii, "setColorFilter", theme.accent);
        }
        views.setViewVisibility(R.id.widget_senren_divider, senren ? View.VISIBLE : View.GONE);
        views.setViewVisibility(R.id.widget_character, senren ? View.VISIBLE : View.GONE);
        if (senren) {
            views.setImageViewResource(R.id.widget_character, portraitRes(payload.character));
        }
    }

    /** footer 灯笼只在 2x2 / 4x2 布局里存在。 */
    static void bindFooterIcon(RemoteViews views, WidgetTheme theme) {
        views.setViewVisibility(R.id.widget_footer_icon, theme.isSenren() ? View.VISIBLE : View.GONE);
    }

    /** 4x4 整身角色水印只在该布局里存在；状态降级时不显示，避免压在提示文案后面。 */
    static void bindWeekWatermark(RemoteViews views, WidgetTheme theme, WidgetPayload payload) {
        boolean show = theme.isSenren() && payload.loggedIn && payload.scheduleLoaded && !payload.stale;
        views.setViewVisibility(R.id.widget_week_character, show ? View.VISIBLE : View.GONE);
        if (show) {
            views.setImageViewResource(R.id.widget_week_character, watermarkRes(payload.character));
        }
    }

    private static int portraitRes(String character) {
        if ("fangno".equals(character)) return R.drawable.widget_character_fangno;
        if ("makoto".equals(character)) return R.drawable.widget_character_makoto;
        if ("lena".equals(character)) return R.drawable.widget_character_lena;
        return R.drawable.widget_character_murasame;
    }

    private static int watermarkRes(String character) {
        if ("fangno".equals(character)) return R.drawable.widget_watermark_fangno;
        if ("makoto".equals(character)) return R.drawable.widget_watermark_makoto;
        if ("lena".equals(character)) return R.drawable.widget_watermark_lena;
        return R.drawable.widget_watermark_murasame;
    }
}
