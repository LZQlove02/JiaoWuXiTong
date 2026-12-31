package com.lzqlove.jiaowu.change;

import android.content.Context;

import com.lzqlove.jiaowu.AuthCookieStore;

/**
 * 后台检查是否还需要保留闹钟：课表变更、成绩提醒、通知/消息提醒任一开启即可。
 * 各功能在这里合并开关，避免互相取消闹钟。
 */
public final class BackgroundCheckPolicy {

    // 开关、会话版本、写入与发通知共用锁；网络请求必须留在锁外。
    static final Object LOCK = AuthCookieStore.class;
    static final BackgroundCheckPolicy SCHEDULE = new BackgroundCheckPolicy();
    static final BackgroundCheckPolicy GRADE = new BackgroundCheckPolicy();
    static final BackgroundCheckPolicy PORTAL = new BackgroundCheckPolicy();
    private long revision;

    private BackgroundCheckPolicy() {
    }

    static final class Check {
        final ScheduleChangeStore.Baseline schedule;
        final long generation;
        final long revision;

        Check(ScheduleChangeStore.Baseline schedule, long generation, long revision) {
            this.schedule = schedule;
            this.generation = generation;
            this.revision = revision;
        }

        boolean matches(ScheduleChangeStore.Baseline current, long generation, long revision,
                        boolean enabled, boolean requireSameSnapshot) {
            return enabled && this.generation == generation && this.revision == revision
                    && ScheduleChangeService.belongsTo(current, schedule.studentId)
                    && schedule.term.sameAs(current.term)
                    && (!requireSameSnapshot || schedule.savedAt.equals(current.savedAt));
        }
    }

    Check begin(Context app) {
        synchronized (LOCK) {
            ScheduleChangeStore.Baseline schedule = ScheduleChangeStore.readBaseline(app);
            if (schedule == null || schedule.studentId.isEmpty()
                    || !AuthCookieStore.hasStoredCookie(app)) return null;
            return new Check(schedule, AuthCookieStore.generation(), revision);
        }
    }

    // 调用方在 LOCK 内校验，直至完成写入及通知后再释放。
    boolean current(Context app, Check check, boolean enabled) {
        return check.matches(ScheduleChangeStore.readBaseline(app), AuthCookieStore.generation(),
                revision, enabled, this == SCHEDULE);
    }

    void invalidate() {
        revision++;
    }

    static boolean forceRearm(boolean wasEnabled, boolean enabled) {
        return !wasEnabled && enabled;
    }

    void onSwitchChanged(Context app, boolean wasEnabled) {
        invalidate();
        boolean enabled = isAnyEnabled(app);
        ScheduleCheckScheduler.scheduleAll(app, forceRearm(wasEnabled, enabled));
    }

    public static boolean isAnyEnabled(Context context) {
        return ScheduleChangeStore.isEnabled(context)
                || GradeAlertStore.isEnabled(context)
                || PortalAlertStore.isAnyEnabled(context);
    }
}
