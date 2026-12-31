package com.lzqlove.jiaowu.change;

import android.content.Context;

import java.util.Calendar;
import java.util.List;
import java.util.Map;

/**
 * 成绩提醒编排：用课表基线里的学期与学号抓成绩，首次静默建基线，
 * 之后只对「新变为不合格」的课程发通知。
 */
public final class GradeAlertService {

    private static final BackgroundCheckPolicy POLICY = BackgroundCheckPolicy.GRADE;

    private GradeAlertService() {
    }

    public static void checkNow(Context context) {
        Context app = context.getApplicationContext();
        if (!GradeAlertStore.isEnabled(app)) return;

        BackgroundCheckPolicy.Check check = POLICY.begin(app);
        if (check == null) return;
        ScheduleChangeStore.Baseline schedule = check.schedule;

        GradeFetcher.Result fetched = GradeFetcher.fetch(app, schedule.term);
        if (!fetched.ok) return;

        synchronized (BackgroundCheckPolicy.LOCK) {
            if (!POLICY.current(app, check, GradeAlertStore.isEnabled(app))) return;
            GradeAlertStore.Baseline baseline = GradeAlertStore.readBaseline(app);
            Map<String, String> current = GradeAlertEngine.statusMap(fetched.records);
            boolean sameOwner = baseline != null
                    && baseline.term != null
                    && baseline.term.sameAs(schedule.term)
                    && baseline.studentId.equals(schedule.studentId);

            // 首次启用、换学期或换账号：只建立基线，不补发历史不及格
            if (!sameOwner) {
                writeBaseline(app, schedule.term, schedule.studentId, current);
                return;
            }

            List<GradeRecord> failures = GradeAlertEngine.newFailures(baseline.courses, fetched.records);
            writeBaseline(app, schedule.term, schedule.studentId, current);

            if (failures.isEmpty()) return;
            // 前台不弹系统通知，避免打断当前操作；基线已更新，不会在下次检查重复提醒
            if (AppVisibility.isForeground()) return;
            GradeAlertNotifier.notifyFailures(app, failures);
        }
    }

    public static boolean setEnabled(Context context, boolean enabled) {
        Context app = context.getApplicationContext();
        synchronized (BackgroundCheckPolicy.LOCK) {
            boolean wasEnabled = BackgroundCheckPolicy.isAnyEnabled(app);
            if (!GradeAlertStore.setEnabled(app, enabled)) return false;
            if (enabled) {
                // 开启只关注之后的新成绩，不补发旧不及格。
                GradeAlertStore.clearBaseline(app);
            } else {
                GradeAlertNotifier.cancelAll(app);
            }
            POLICY.onSwitchChanged(app, wasEnabled);
            return true;
        }
    }

    /** 调用方持有会话锁；先取消通知，再清基线。 */
    static boolean clearForLogout(Context app) {
        POLICY.invalidate();
        GradeAlertNotifier.cancelAll(app);
        return GradeAlertStore.clearAccount(app);
    }

    private static void writeBaseline(Context context, TermInfo term, String studentId,
                                      Map<String, String> courses) {
        GradeAlertStore.writeBaseline(context, term, studentId, courses,
                DateUtils.isoNow(Calendar.getInstance()));
    }
}
