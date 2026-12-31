package com.lzqlove.jiaowu.change;

import android.content.Context;

import com.lzqlove.jiaowu.widget.WidgetStore;
import com.lzqlove.jiaowu.widget.WidgetUpdater;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 变更业务编排：解析、对账、落盘、通知、闹钟、组件刷新都在这里串起来。
 * 前台（Bridge）与后台（Receiver）走同一条对账路径，保证不重复、不遗漏。
 */
public final class ScheduleChangeService {

    private static final Object LOCK = BackgroundCheckPolicy.LOCK;
    private static final BackgroundCheckPolicy POLICY = BackgroundCheckPolicy.SCHEDULE;

    private ScheduleChangeService() {
    }

    /** 基线决策：与 Android 依赖分离，便于单测。 */
    enum BaselineAction {
        RESET,
        SKIP_EMPTY,
        DIFF
    }

    public static final class Result {
        public final boolean ok;
        public final List<ChangeEntry> newEntries;
        public final int unread;
        public final boolean enabled;

        private Result(boolean ok, List<ChangeEntry> newEntries, int unread, boolean enabled) {
            this.ok = ok;
            this.newEntries = newEntries == null ? new ArrayList<>() : newEntries;
            this.unread = unread;
            this.enabled = enabled;
        }

        static Result failed() {
            return new Result(false, new ArrayList<>(), 0, false);
        }

        static Result success(List<ChangeEntry> entries, int unread, boolean enabled) {
            return new Result(true, entries, unread, enabled);
        }
    }

    static BaselineAction decide(ScheduleChangeStore.Baseline baseline, TermInfo term,
                                 String studentId, int newSessionCount) {
        String owner = studentId == null ? "" : studentId;
        if (baseline == null || baseline.term == null || !baseline.term.sameAs(term)
                || !owner.equals(baseline.studentId)) {
            return BaselineAction.RESET;
        }
        // 接口异常（新课表为空）：保留旧基线，避免误报「全部停课」
        if (newSessionCount == 0 && !baseline.sessions.isEmpty()) {
            return BaselineAction.SKIP_EMPTY;
        }
        return BaselineAction.DIFF;
    }

    static boolean belongsTo(ScheduleChangeStore.Baseline baseline, String studentId) {
        return baseline != null && studentId != null && !studentId.isEmpty()
                && studentId.equals(baseline.studentId);
    }

    /** 前台与后台对账共用，后台调用方在同一把锁下先校验会话及快照。 */
    public static Result apply(Context context, String raw, TermInfo term, String studentId,
                               Map<Integer, String> sectionTimes, String detectedBy) {
        if (context == null || raw == null || raw.trim().isEmpty() || term == null || !term.isValid()) {
            return Result.failed();
        }
        Context app = context.getApplicationContext();
        String owner = studentId == null ? "" : studentId;
        Map<Integer, String> times = sectionTimes == null || sectionTimes.isEmpty()
                ? ScheduleChangeStore.defaultSectionTimes()
                : sectionTimes;
        synchronized (LOCK) {
            try {
                List<ScheduleSession> sessions = ScheduleParser.parse(raw);
                ScheduleChangeStore.Baseline baseline = ScheduleChangeStore.readBaseline(app);

                BaselineAction action = decide(baseline, term, owner, sessions.size());
                if (action == BaselineAction.SKIP_EMPTY) {
                    ChangeDebug.warn(app, "新课表为空，跳过本轮对账");
                    return Result.success(new ArrayList<>(),
                            ScheduleChangeStore.unreadCount(app), ScheduleChangeStore.isEnabled(app));
                }
                if (action == BaselineAction.RESET) {
                    // 换账号时不展示上一个人的变更历史
                    if (!belongsTo(baseline, owner)) {
                        ScheduleChangeNotifier.cancelAll(app);
                        ScheduleChangeStore.writeEntries(app, new ArrayList<>(), Calendar.getInstance());
                        ScheduleChangeStore.clearLastSessionExpiredDate(app);
                        WidgetStore.markChangeBadge(app, false);
                        WidgetUpdater.refreshAll(app);
                    }
                    writeBaseline(app, term, owner, sessions, times);
                    return Result.success(new ArrayList<>(), 0, ScheduleChangeStore.isEnabled(app));
                }

                List<ChangeEntry> detected = ScheduleChangeEngine.diff(
                        baseline.sessions, sessions, term, times,
                        Calendar.getInstance(), detectedBy);

                List<ChangeEntry> log = ScheduleChangeStore.readEntries(app);
                Set<String> existing = new HashSet<>();
                for (ChangeEntry entry : log) existing.add(entry.id);
                List<ChangeEntry> fresh = new ArrayList<>();
                for (ChangeEntry entry : detected) {
                    if (existing.add(entry.id)) fresh.add(entry);
                }
                if (!fresh.isEmpty()) {
                    log.addAll(fresh);
                    ScheduleChangeStore.writeEntries(app, log, Calendar.getInstance());
                }
                writeBaseline(app, term, owner, sessions, times);

                int unread = ScheduleChangeStore.unreadCount(app);
                boolean badgeChanged = WidgetStore.markChangeBadge(app, unread > 0);
                if (!fresh.isEmpty() || badgeChanged) {
                    WidgetUpdater.refreshAll(app);
                }
                return Result.success(fresh, unread, ScheduleChangeStore.isEnabled(app));
            } catch (Exception error) {
                // 解析失败不能影响课表展示，静默跳过本轮；异常类名足够定位，不记录响应内容
                ChangeDebug.warn(app, "课表对账失败: " + error.getClass().getSimpleName());
                return Result.failed();
            }
        }
    }

    private static void writeBaseline(Context app, TermInfo term, String studentId,
                                      List<ScheduleSession> sessions,
                                      Map<Integer, String> times) {
        ScheduleChangeStore.Baseline baseline = new ScheduleChangeStore.Baseline();
        baseline.term = term;
        baseline.studentId = studentId;
        baseline.sessions = sessions;
        baseline.sectionTimes = times;
        // 带毫秒，保证同一秒内前后两次对账也能区分新旧
        baseline.savedAt = DateUtils.isoNow(Calendar.getInstance())
                + "." + (System.currentTimeMillis() % 1000);
        ScheduleChangeStore.writeBaseline(app, baseline);
    }

    /** 后台闹钟入口：课表、成绩、门户提醒共用同一组时段，任一开启就执行。 */
    public static void checkNow(Context context) {
        Context app = context.getApplicationContext();
        boolean scheduleEnabled = ScheduleChangeStore.isEnabled(app);
        final boolean gradeEnabled = GradeAlertStore.isEnabled(app);
        boolean portalEnabled = PortalAlertStore.isAnyEnabled(app);
        if (!scheduleEnabled && !gradeEnabled && !portalEnabled) return;

        // 成绩、门户抓取与课表对账各自并行，避免多段请求叠加超出广播窗口
        Thread gradeThread = null;
        if (gradeEnabled) {
            gradeThread = new Thread(new Runnable() {
                @Override
                public void run() {
                    try {
                        GradeAlertService.checkNow(app);
                    } catch (RuntimeException error) {
                        ChangeDebug.warn(app, "成绩后台检查失败: "
                                + error.getClass().getSimpleName());
                    }
                }
            }, "grade-check");
            gradeThread.start();
        }

        Thread portalThread = null;
        if (portalEnabled) {
            portalThread = new Thread(new Runnable() {
                @Override
                public void run() {
                    try {
                        PortalAlertService.checkNow(app);
                    } catch (RuntimeException error) {
                        ChangeDebug.warn(app, "门户提醒检查失败: "
                                + error.getClass().getSimpleName());
                    }
                }
            }, "portal-check");
            portalThread.start();
        }

        try {
            if (scheduleEnabled) checkSchedule(app);
        } finally {
            joinQuietly(gradeThread);
            joinQuietly(portalThread);
        }
    }

    private static void joinQuietly(Thread thread) {
        if (thread == null) return;
        try {
            thread.join(9000);
        } catch (InterruptedException error) {
            Thread.currentThread().interrupt();
        }
    }

    /** 后台课表对账，与成绩/门户检查并行执行。 */
    private static void checkSchedule(Context app) {
        BackgroundCheckPolicy.Check check = POLICY.begin(app);
        if (check == null || !ScheduleChangeStore.isEnabled(app)) return;
        ScheduleChangeStore.Baseline baseline = check.schedule;
        ScheduleFetcher.Result fetched = ScheduleFetcher.fetch(app, baseline.term);
        synchronized (LOCK) {
            // 缺失基线也视为已失效，绝不能因 RESET 把登出前的课表写回。
            if (!POLICY.current(app, check, ScheduleChangeStore.isEnabled(app))) return;
            if (fetched.sessionExpired) {
                ScheduleChangeNotifier.notifySessionExpired(app);
                return;
            }
            if (!fetched.ok) return;
            Result applied = apply(app, fetched.body, baseline.term, baseline.studentId,
                    baseline.sectionTimes, "background");
            if (!applied.ok || applied.newEntries.isEmpty()) return;
            if (AppVisibility.isForeground()) {
                ScheduleChangeBridge.emitChanged();
            } else {
                ScheduleChangeNotifier.notifyChanges(app, applied.newEntries);
            }
            WidgetUpdater.refreshAll(app);
        }
    }

    public static void markAllRead(Context context, String studentId) {
        Context app = context.getApplicationContext();
        synchronized (LOCK) {
            if (!belongsTo(ScheduleChangeStore.readBaseline(app), studentId)) return;
            ScheduleChangeStore.markAllRead(app);
            WidgetStore.markChangeBadge(app, false);
            ScheduleChangeNotifier.cancelAll(app);
            WidgetUpdater.refreshAll(app);
        }
    }

    public static boolean setEnabled(Context context, boolean enabled) {
        Context app = context.getApplicationContext();
        synchronized (LOCK) {
            boolean wasEnabled = BackgroundCheckPolicy.isAnyEnabled(app);
            if (!ScheduleChangeStore.setEnabled(app, enabled)) return false;
            POLICY.onSwitchChanged(app, wasEnabled);
            if (!enabled) {
                ScheduleChangeNotifier.cancelAll(app);
                WidgetStore.markChangeBadge(app, false);
            }
            WidgetUpdater.refreshAll(app);
            return true;
        }
    }

    /** 退出登录：清空基线与历史，避免下一个账号看到上一个人的课表信息。 */
    public static boolean clearForLogout(Context context) {
        Context app = context.getApplicationContext();
        synchronized (LOCK) {
            // 先按现有条目取消通知，再清日志，否则通知栏会留下旧提醒
            ScheduleChangeNotifier.cancelAll(app);
            POLICY.invalidate();
            boolean cleared = GradeAlertService.clearForLogout(app);
            cleared &= PortalAlertService.clearForLogout(app);
            cleared &= ScheduleChangeStore.clearAccount(app);
            ScheduleCheckScheduler.cancelAll(app);
            WidgetStore.markChangeBadge(app, false);
            WidgetUpdater.refreshAll(app);
            return cleared;
        }
    }

    /** 给 JS 的状态快照：条目、未读数、开关、通知权限。 */
    public static JSONObject state(Context context, String studentId) {
        Context app = context.getApplicationContext();
        JSONObject state = new JSONObject();
        try {
            state.put("notificationsEnabled", ScheduleChangeNotifier.notificationsEnabled(app));
            JSONArray entries = new JSONArray();
            synchronized (LOCK) {
                boolean visible = belongsTo(ScheduleChangeStore.readBaseline(app), studentId);
                state.put("enabled", ScheduleChangeStore.isEnabled(app));
                state.put("unread", visible ? ScheduleChangeStore.unreadCount(app) : 0);
                if (visible) {
                    for (ChangeEntry entry : ScheduleChangeStore.readEntries(app)) {
                        entries.put(entry.toJson());
                    }
                }
            }
            state.put("entries", entries);
        } catch (JSONException error) {
            ChangeDebug.warn(app, "状态序列化失败");
        }
        return state;
    }
}
