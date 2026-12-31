package com.lzqlove.jiaowu.widget;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

import java.util.Calendar;

/**
 * 跨天或开机时重排闹钟并刷新，重算统一由渲染入口完成，不回写旧快照。
 *
 * 只做本地重算，不联网、不发通知。
 */
public class WidgetAlarmReceiver extends BroadcastReceiver {

    private static final int REQUEST_CODE = 1001;
    private static final int MIDNIGHT_HOUR = 0;
    private static final int MIDNIGHT_MINUTE = 5;

    @Override
    public void onReceive(Context context, Intent intent) {
        Context app = context.getApplicationContext();
        schedule(app);
        WidgetUpdater.refreshAll(app);
    }

    // 排下一次 00:05；重复闹钟由系统自己往后滚，这里只在首次/开机时调用
    static void schedule(Context context) {
        PendingIntent pending = WidgetAlarms.pending(context, WidgetAlarmReceiver.class, REQUEST_CODE);
        if (pending == null) return;

        Calendar next = Calendar.getInstance();
        next.set(Calendar.HOUR_OF_DAY, MIDNIGHT_HOUR);
        next.set(Calendar.MINUTE, MIDNIGHT_MINUTE);
        next.set(Calendar.SECOND, 0);
        next.set(Calendar.MILLISECOND, 0);
        if (next.getTimeInMillis() <= System.currentTimeMillis()) {
            next.add(Calendar.DAY_OF_MONTH, 1);
        }
        WidgetAlarms.setOnce(context, pending, next.getTimeInMillis(), "跨天闹钟排程失败");
    }

    static void cancel(Context context) {
        WidgetAlarms.cancel(context, WidgetAlarms.pending(context, WidgetAlarmReceiver.class, REQUEST_CODE));
    }
}
