package com.lzqlove.jiaowu.widget;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

import java.util.Calendar;

/**
 * 整点后第 2 分钟或更早的上课/下课边界刷新。Doze 可能延迟触发，
 * 每次由 WidgetUpdater 按实际时间重算并续排，不联网、不写 payload。
 */
public class WidgetTimeTickReceiver extends BroadcastReceiver {

    private static final int REQUEST_CODE = 1002;
    private static final int TICK_MINUTE = 2;

    @Override
    public void onReceive(Context context, Intent intent) {
        WidgetUpdater.refreshAll(context);
    }

    // 桌面一个实例都没有（例如开机后用户把组件全删了）就不排，避免空转唤醒。
    static void schedule(Context context, WidgetPayload payload, Calendar now) {
        if (!WidgetUpdater.hasAnyWidget(context)) return;
        PendingIntent pending = WidgetAlarms.pending(context, WidgetTimeTickReceiver.class, REQUEST_CODE);
        if (pending == null) return;

        Calendar next = (Calendar) now.clone();
        next.set(Calendar.MINUTE, TICK_MINUTE);
        next.set(Calendar.SECOND, 0);
        next.set(Calendar.MILLISECOND, 0);
        if (!next.after(now)) {
            next.add(Calendar.HOUR_OF_DAY, 1);
        }
        long when = WidgetScheduleDeriver.nextRefreshMillis(payload, now, next.getTimeInMillis());
        WidgetAlarms.setOnce(context, pending, when, "刷新闹钟排程失败");
    }

    static void cancel(Context context) {
        WidgetAlarms.cancel(context, WidgetAlarms.pending(context, WidgetTimeTickReceiver.class, REQUEST_CODE));
    }
}
