package com.lzqlove.jiaowu.widget;

import android.view.View;
import android.widget.RemoteViews;

import com.lzqlove.jiaowu.R;

/**
 * 千恋万花彩蛋的标题装饰：标题行左侧的小鸟居只在 senren 主题下显示，并跟随强调色。
 * 其他主题一律 GONE，避免 RemoteViews 复用视图时残留。
 */
final class WidgetSenrenBinder {

    private WidgetSenrenBinder() {
    }

    static void bind(RemoteViews views, WidgetTheme theme) {
        boolean senren = theme.isSenren();
        views.setViewVisibility(R.id.widget_torii, senren ? View.VISIBLE : View.GONE);
        if (senren) {
            views.setInt(R.id.widget_torii, "setColorFilter", theme.accent);
        }
    }
}
