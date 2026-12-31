package com.lzqlove.jiaowu.change;

import android.content.Context;

import org.json.JSONException;

import java.util.List;
import java.util.Set;

/**
 * 新通知/新消息编排：首次检查静默建基线，之后只对基线里没有的 ID 发摘要通知。
 */
public final class PortalAlertService {

    private static final String NOTICE_URL =
            "https://zfjw.lzzy.net/xtgl/xwck_cxMoreXwList.html?doType=query";
    private static final String MESSAGE_URL =
            "https://zfjw.lzzy.net/xtgl/index_cxDbsy.html?doType=query";
    private static final String NOTICE_BODY =
            "queryModel.showCount=20&queryModel.currentPage=1";
    private static final String MESSAGE_BODY =
            "flag=1&sfyy=1&queryModel.showCount=20&queryModel.currentPage=1";

    private static final BackgroundCheckPolicy POLICY = BackgroundCheckPolicy.PORTAL;

    private PortalAlertService() {
    }

    public static void checkNow(Context context) {
        Context app = context.getApplicationContext();
        BackgroundCheckPolicy.Check check = POLICY.begin(app);
        if (check == null) return;
        boolean notices = PortalAlertStore.isNoticesEnabled(app);
        boolean messages = PortalAlertStore.isMessagesEnabled(app);
        if (!notices && !messages) return;

        List<String> noticeIds = notices ? fetchIds(app, true) : null;
        List<String> messageIds = messages ? fetchIds(app, false) : null;
        if (noticeIds == null && messageIds == null) return;
        synchronized (BackgroundCheckPolicy.LOCK) {
            if (!POLICY.current(app, check, PortalAlertStore.isAnyEnabled(app))) return;
            String studentId = check.schedule.studentId;
            if (!studentId.equals(PortalAlertStore.readStudentId(app))) {
                PortalAlertStore.clearBaselines(app);
                PortalAlertStore.writeStudentId(app, studentId);
            }
            int newNotices = update(app, true, noticeIds);
            int newMessages = update(app, false, messageIds);
            if (newNotices == 0 && newMessages == 0) return;
            if (AppVisibility.isForeground()) return;
            PortalAlertNotifier.notifyUpdates(app, newNotices, newMessages);
        }
    }

    private static List<String> fetchIds(Context context, boolean notices) {
        String raw = PortalFetcher.fetch(
                context,
                notices ? NOTICE_URL : MESSAGE_URL,
                notices ? NOTICE_BODY : MESSAGE_BODY);
        if (raw == null) return null;
        try {
            return notices ? PortalParser.parseNoticeIds(raw) : PortalParser.parseMessageIds(raw);
        } catch (JSONException error) {
            ChangeDebug.warn(context, "门户提醒解析失败: " + error.getClass().getSimpleName());
            return null;
        }
    }

    private static int update(Context context, boolean notices, List<String> ids) {
        if (ids == null) return 0;
        if (!PortalAlertStore.isReady(context, notices)) {
            PortalAlertStore.writeRecentIds(context, notices, ids);
            PortalAlertStore.setReady(context, notices, true);
            return 0;
        }

        Set<String> previous = PortalAlertStore.readIds(context, notices);
        List<String> fresh = PortalAlertEngine.newIds(previous, ids);
        PortalAlertStore.writeRecentIds(context, notices, ids);
        return fresh.size();
    }

    public static boolean setEnabled(Context context, boolean notices, boolean enabled) {
        Context app = context.getApplicationContext();
        synchronized (BackgroundCheckPolicy.LOCK) {
            boolean wasEnabled = BackgroundCheckPolicy.isAnyEnabled(app);
            boolean saved = notices ? PortalAlertStore.setNoticesEnabled(app, enabled)
                    : PortalAlertStore.setMessagesEnabled(app, enabled);
            if (!saved) return false;
            if (enabled) {
                PortalAlertStore.resetType(app, notices);
            } else {
                PortalAlertNotifier.cancel(app);
            }
            POLICY.onSwitchChanged(app, wasEnabled);
            return true;
        }
    }

    /** 调用方持有会话锁。 */
    static boolean clearForLogout(Context app) {
        POLICY.invalidate();
        PortalAlertNotifier.cancel(app);
        return PortalAlertStore.clearAccount(app);
    }
}
