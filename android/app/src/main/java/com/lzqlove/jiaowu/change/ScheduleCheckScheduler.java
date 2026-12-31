package com.lzqlove.jiaowu.change;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

import java.util.Calendar;

/**
 * 每天两次单次闹钟（默认 07:10 / 12:50，可在设置中修改），触发后各自排下一天。
 * 用 setAndAllowWhileIdle（非精确），避免申请 SCHEDULE_EXACT_ALARM 权限。
 */
public final class ScheduleCheckScheduler {

    static final int SLOT_MORNING = 1;
    static final int SLOT_NOON = 2;
    private static final int REQUEST_BASE = 2100;

    private ScheduleCheckScheduler() {
    }

    /**
     * 默认不覆盖已存在的待执行闹钟：Doze 可能把 07:10 的检查延迟到 07:25，
     * 用户 07:15 打开 App 时不能把它重排到次日，否则当天检查被取消。
     * 只有用户修改检查时间、开机/换时区等明确需要重排的场景才传 force=true。
     */
    public static void scheduleAll(Context context) {
        scheduleAll(context, false);
    }

    public static void scheduleAll(Context context, boolean force) {
        Context app = context.getApplicationContext();
        if (!BackgroundCheckPolicy.isAnyEnabled(app)) {
            cancelAll(app);
            return;
        }
        scheduleSlot(app, SLOT_MORNING, force);
        scheduleSlot(app, SLOT_NOON, force);
    }

    public static void cancelAll(Context context) {
        Context app = context.getApplicationContext();
        AlarmManager manager = (AlarmManager) app.getSystemService(Context.ALARM_SERVICE);
        if (manager == null) return;
        cancelSlot(manager, app, SLOT_MORNING);
        cancelSlot(manager, app, SLOT_NOON);
    }

    static void scheduleSlot(Context context, int slot) {
        scheduleSlot(context, slot, false);
    }

    static void scheduleSlot(Context context, int slot, boolean force) {
        if (slot < SLOT_MORNING || slot > SLOT_NOON) return;
        Context app = context.getApplicationContext();
        AlarmManager manager = (AlarmManager) app.getSystemService(Context.ALARM_SERVICE);
        if (manager == null) return;

        boolean enabled = BackgroundCheckPolicy.isAnyEnabled(app);
        boolean hasPending = existing(app, slot) != null;
        if (!shouldSchedule(enabled, hasPending, force)) {
            // 功能关闭时清掉旧排程；仍有待执行闹钟时保持原样，避免取消 Doze 延迟中的检查
            if (!enabled) cancelSlot(manager, app, slot);
            return;
        }

        long triggerAt = nextTrigger(slot, System.currentTimeMillis(), CheckTimeStore.read(app));
        PendingIntent pending = pending(app, slot);
        if (pending == null) return;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pending);
            } else {
                manager.set(AlarmManager.RTC_WAKEUP, triggerAt, pending);
            }
        } catch (RuntimeException error) {
            ChangeDebug.warn(app, "课表检查闹钟排程失败 slot=" + slot
                    + " " + error.getClass().getSimpleName());
        }
    }

    private static void cancelSlot(AlarmManager manager, Context context, int slot) {
        PendingIntent pending = existing(context, slot);
        if (pending == null) return;
        manager.cancel(pending);
        pending.cancel();
    }

    /** 只查询不创建：判断该时段是否已有待执行闹钟。 */
    private static PendingIntent existing(Context context, int slot) {
        Intent intent = new Intent(context, ScheduleCheckReceiver.class);
        intent.setAction(ScheduleCheckReceiver.ACTION_CHECK);
        intent.putExtra(ScheduleCheckReceiver.EXTRA_SLOT, slot);
        int flags = PendingIntent.FLAG_NO_CREATE;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getBroadcast(context, REQUEST_BASE + slot, intent, flags);
    }

    private static PendingIntent pending(Context context, int slot) {
        Intent intent = new Intent(context, ScheduleCheckReceiver.class);
        intent.setAction(ScheduleCheckReceiver.ACTION_CHECK);
        intent.putExtra(ScheduleCheckReceiver.EXTRA_SLOT, slot);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getBroadcast(context, REQUEST_BASE + slot, intent, flags);
    }

    /** 单测用：已有待执行闹钟时默认跳过，force 才覆盖。 */
    static boolean shouldSchedule(boolean enabled, boolean hasPending, boolean force) {
        return enabled && (force || !hasPending);
    }

    /** 单测用：按给定时段计算下一次触发；早于当前时间则顺延到明天。 */
    static long nextTrigger(int slot, long now, CheckTimes times) {
        int minutes = slot == SLOT_MORNING ? times.morningMinutes : times.noonMinutes;
        Calendar next = Calendar.getInstance();
        next.setTimeInMillis(now);
        next.set(Calendar.HOUR_OF_DAY, minutes / 60);
        next.set(Calendar.MINUTE, minutes % 60);
        next.set(Calendar.SECOND, 0);
        next.set(Calendar.MILLISECOND, 0);
        if (next.getTimeInMillis() <= now) {
            next.add(Calendar.DAY_OF_MONTH, 1);
        }
        return next.getTimeInMillis();
    }
}
