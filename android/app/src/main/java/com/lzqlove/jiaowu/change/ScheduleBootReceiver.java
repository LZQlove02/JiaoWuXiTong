package com.lzqlove.jiaowu.change;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

import com.lzqlove.jiaowu.keepalive.SessionKeepAliveScheduler;

/** 开机 / 覆盖安装后补排后台闹钟（提醒与保持登录）。 */
public class ScheduleBootReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent == null ? null : intent.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(action)
                || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)
                || Intent.ACTION_TIME_CHANGED.equals(action)
                || Intent.ACTION_TIMEZONE_CHANGED.equals(action)) {
            Context app = context.getApplicationContext();
            // 默认关闭时不再无意义地唤醒后台；开机/换时区后按新的本地时间强制重排
            if (BackgroundCheckPolicy.isAnyEnabled(app)) {
                ScheduleCheckScheduler.scheduleAll(app, true);
            }
            // 启动/换时区不清失效退避：只有重新登录或换票成功才清
            SessionKeepAliveScheduler.resumeOnLaunch(app);
        }
    }
}