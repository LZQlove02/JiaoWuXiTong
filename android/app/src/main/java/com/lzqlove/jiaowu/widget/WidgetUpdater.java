package com.lzqlove.jiaowu.widget;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.util.Log;
import android.widget.RemoteViews;

import java.util.Calendar;

/**
 * 统一刷新入口：读一次 payload + 主题，再按「每个组件实例自己的样式」逐个渲染。
 * 组件不访问网络，全部数据来自 App 写入的快照。
 */
public final class WidgetUpdater {

    private WidgetUpdater() {
    }

    // 同步整个读取到投递过程，保证登出刷新不会被先前读取的快照覆盖。
    public static synchronized boolean refreshAll(Context context) {
        return render(context, WidgetPayload.parse(WidgetStore.readPayload(context)));
    }

    // 即使删除失败，本次也必须主动推送未登录占位，不能重新读旧课表渲染。
    public static synchronized boolean clearAll(Context context, String character) {
        boolean saved;
        try {
            saved = WidgetStore.clearPayload(context, character);
        } catch (RuntimeException error) {
            saved = false;
        }
        WidgetPayload empty = WidgetPayload.parse(WidgetPayload.loggedOutJson(character));
        return render(context, empty) && saved;
    }

    private static boolean render(Context context, WidgetPayload payload) {
        Context app = context.getApplicationContext();
        AppWidgetManager manager = AppWidgetManager.getInstance(app);
        if (manager == null) return false;

        String themeName = WidgetStore.readTheme(app);
        Calendar now = Calendar.getInstance();
        WidgetScheduleDeriver.prepareForDisplay(payload, now);
        WidgetTimeTickReceiver.schedule(app, payload, now);
        // 跨周（stale）时把 4x4 的周次页拨回本周：上一周的 week[] 已经不可信，
        // 再停在下周页只会显示错数据。未登录 / 未同步不动它——那些状态整块降级成提示，
        // 用户重新登录后仍能看到上次选的页。
        if (payload.stale) {
            for (int id : ids(app, manager, WeekWidgetProvider.class)) {
                WidgetStore.writeWeekOffset(app, id, WidgetWeekDisplay.THIS_WEEK);
            }
        }
        // 只记状态，不记成绩、未读数等个人数据（日志脱敏）
        Log.i("JiaowuWidget", "payload loggedIn=" + payload.loggedIn
            + " loaded=" + payload.scheduleLoaded
            + " stale=" + payload.stale
            + " week=" + payload.week.size());

        // 任一实例失败仍尝试刷新所有其他实例。
        boolean ok = pushNext(app, manager, payload, themeName);
        ok &= pushToday(app, manager, payload, themeName);
        ok &= pushWeek(app, manager, payload, themeName);
        return ok;
    }

    private static boolean pushNext(Context app, AppWidgetManager manager,
                                 WidgetPayload payload, String themeName) {
        boolean ok = true;
        int[] ids = ids(app, manager, NextClassWidgetProvider.class);
        for (int id : ids) {
            WidgetTheme theme = themeFor(app, id, themeName);
            ok &= safeUpdate(manager, id, NextClassWidgetBinder.build(app, payload, theme, id),
                NextClassWidgetProvider.class.getSimpleName(), theme.style);
        }
        return ok;
    }

    private static boolean pushToday(Context app, AppWidgetManager manager,
                                 WidgetPayload payload, String themeName) {
        boolean ok = true;
        int[] ids = ids(app, manager, TodayWidgetProvider.class);
        for (int id : ids) {
            WidgetTheme theme = themeFor(app, id, themeName);
            ok &= safeUpdate(manager, id, TodayWidgetBinder.build(app, payload, theme, id),
                TodayWidgetProvider.class.getSimpleName(), theme.style);
        }
        return ok;
    }

    private static boolean pushWeek(Context app, AppWidgetManager manager,
                                 WidgetPayload payload, String themeName) {
        boolean ok = true;
        int[] ids = ids(app, manager, WeekWidgetProvider.class);
        for (int id : ids) {
            WidgetTheme theme = themeFor(app, id, themeName);
            ok &= safeUpdate(manager, id, WeekWidgetBinder.build(app, payload, theme, id),
                WeekWidgetProvider.class.getSimpleName(), theme.style);
        }
        return ok;
    }

    // 每个实例自己的样式 + 文字色：样式决定底色，文字色是用户手动覆盖
    private static WidgetTheme themeFor(Context app, int id, String themeName) {
        String style = WidgetStore.readStyle(app, id);
        return WidgetTheme.resolve(app, themeName, style)
            .withTextColor(WidgetStore.readTextColor(app, id));
    }

    // 三档组件里有任何一个实例还在桌面：闹钟链（每天重算 / 每小时重绘）才需要保留。
    // onDisabled 是按 provider 触发的，只凭它判断会把另外两档也在用的闹钟一并掐掉。
    public static boolean hasAnyWidget(Context context) {
        Context app = context.getApplicationContext();
        AppWidgetManager manager = AppWidgetManager.getInstance(app);
        if (manager == null) return false;
        return ids(app, manager, NextClassWidgetProvider.class).length > 0
            || ids(app, manager, TodayWidgetProvider.class).length > 0
            || ids(app, manager, WeekWidgetProvider.class).length > 0;
    }

    private static int[] ids(Context app, AppWidgetManager manager, Class<?> provider) {
        int[] ids = manager.getAppWidgetIds(new ComponentName(app, provider));
        return ids == null ? new int[0] : ids;
    }

    private static boolean safeUpdate(AppWidgetManager manager, int id, RemoteViews views,
                                   String name, String style) {
        if (views == null) return false;
        try {
            manager.updateAppWidget(id, views);
            Log.d("JiaowuWidget", name + ": 刷新 id=" + id + " style=" + style);
            return true;
        } catch (RuntimeException error) {
            // 位图过大时 Binder 会抛 TransactionTooLargeException，这里不能崩 App
            Log.w("JiaowuWidget", name + " 刷新失败 id=" + id, error);
            return false;
        }
    }
}
