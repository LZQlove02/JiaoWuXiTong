package com.lzqlove.jiaowu;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.PowerManager;
import android.provider.Settings;
import android.webkit.CookieManager;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.lzqlove.jiaowu.keepalive.SessionKeepAliveScheduler;
import com.lzqlove.jiaowu.keepalive.SessionKeepAliveService;
import com.lzqlove.jiaowu.keepalive.SessionKeepAliveStore;

import org.json.JSONObject;

import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(name = "SsoLogin")
public class SsoLoginPlugin extends Plugin {

    private static final int DEFAULT_SILENT_TIMEOUT_MS = 12000;
    /** 同一时刻只允许一次补保活，避免快速切前台并发打网络。 */
    private static final AtomicBoolean topUpRunning = new AtomicBoolean(false);
    // 仅本进程刚提交的已验证登录允许在首次打开保活开关时补录 WebView 票据。
    private static long verifiedGeneration = -1;
    /** 统一认证登录页与根域各读一次（CASTGC 常挂 Path=/authserver）。 */
    private static final String AUTH_LOGIN_COOKIE_URL = "https://authserver.lzzy.net/authserver/login";
    private static final String AUTH_ROOT_COOKIE_URL = "https://authserver.lzzy.net";

    @PluginMethod
    public void login(PluginCall call) {
        Intent intent = new Intent(getContext(), SsoLoginActivity.class);
        startActivityForResult(call, intent, "handleLoginResult");
    }

    /** 明确退出登录：清除 CASTGC 会话与挑战 Cookie，保证可切换账号。 */
    @PluginMethod
    public void clearSession(PluginCall call) {
        boolean cleared;
        synchronized (AuthCookieStore.class) {
            AuthCookieStore.invalidate();
            cleared = SsoTicketStore.clear(getContext());
            SessionKeepAliveScheduler.cancel(getContext());
            SessionKeepAliveStore.clear(getContext());
        }
        CookieManager manager = CookieManager.getInstance();
        SsoCookieCleaner.expireSsoSession(manager);
        SsoCookieCleaner.expireZfjw(manager);
        manager.flush();
        if (cleared) call.resolve();
        else call.reject("登录票据未能清除，请重试");
    }

    /** 设置页「保持登录」开关：首次登录说明同意后默认开启，约每 30 分钟后台维持一次会话。 */
    @PluginMethod
    public void setKeepAlive(PluginCall call) {
        Boolean enabled = call.getBoolean("enabled");
        boolean on = enabled != null && enabled;
        synchronized (AuthCookieStore.class) {
            SessionKeepAliveStore.setEnabled(getContext(), on);
            if (on) {
                if (verifiedGeneration == AuthCookieStore.generation()
                        && AuthCookieStore.hasStoredCookie(getContext())) {
                    ensureTicketFromWebView(getContext());
                }
                SessionKeepAliveScheduler.resumeIfEnabled(getContext());
            } else {
                AuthCookieStore.invalidateKeepAlive();
                boolean cleared = SsoTicketStore.clear(getContext());
                SessionKeepAliveScheduler.cancel(getContext());
                if (!cleared) {
                    call.reject("登录票据未能清除，请重试");
                    return;
                }
            }
        }
        call.resolve(keepAliveState());
    }

    /** 仅由学号校验通过后的 setAuthCookies 在会话锁内调用。 */
    static void onVerifiedLogin(Context context) {
        verifiedGeneration = AuthCookieStore.generation();
        if (SessionKeepAliveStore.isEnabled(context)) ensureTicketFromWebView(context);
    }

    private static void ensureTicketFromWebView(Context context) {
        if (!SsoTicketStore.load(context).isEmpty()) return;
        try {
            CookieManager manager = CookieManager.getInstance();
            String raw = manager.getCookie(AUTH_LOGIN_COOKIE_URL);
            if (raw == null || raw.isEmpty()) raw = manager.getCookie(AUTH_ROOT_COOKIE_URL);
            if (raw == null) return;
            for (String part : raw.split(";")) {
                String pair = part.trim();
                int index = pair.indexOf('=');
                if (index <= 0) continue;
                String name = pair.substring(0, index).trim();
                if (!"CASTGC".equals(name) && !"TGC".equals(name)) continue;
                String value = pair.substring(index + 1).trim();
                if (!value.isEmpty()) {
                    SsoTicketStore.save(context, name + "=" + value);
                    return;
                }
            }
        } catch (RuntimeException ignored) {
            // WebView 未就绪：下次登录或再开开关时补
        }
    }

    @PluginMethod
    public void getKeepAliveState(PluginCall call) {
        call.resolve(keepAliveState());
    }

    /**
     * 回前台补一次保活：距上次检查超过 25 分钟才真正发起，避免每次切前台都打网络。
     * 原生先轻量检查、明确失效再用票据换票；返回 result=ALIVE/EXPIRED/FAILED/SKIPPED。
     */
    @PluginMethod
    public void checkKeepAliveNow(PluginCall call) {
        Context context = getContext();
        long epoch = AuthCookieStore.keepAliveGeneration();
        if (!SessionKeepAliveStore.isEnabled(context) || !AuthCookieStore.hasStoredCookie(context)) {
            call.resolve(keepAliveTopUpState("SKIPPED", "inactive"));
            return;
        }
        long lastCheckAt = SessionKeepAliveStore.getLastCheckAt(context);
        boolean backoff = SessionKeepAliveStore.isBackoff(context);
        if (!SessionKeepAliveService.shouldTopUp(System.currentTimeMillis(), lastCheckAt, backoff,
                SessionKeepAliveService.TOP_UP_MIN_INTERVAL_MS)) {
            call.resolve(keepAliveTopUpState("SKIPPED", backoff ? "backoff" : "fresh"));
            return;
        }
        if (!topUpRunning.compareAndSet(false, true)) {
            call.resolve(keepAliveTopUpState("SKIPPED", "running"));
            return;
        }
        final PluginCall pending = call;
        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    SessionKeepAliveService.Result result =
                            SessionKeepAliveService.checkNowAndReschedule(getContext(), epoch);
                    // 只记录结果，不记录 Cookie 或响应内容
                    DebugLog.i("JiaowuKeepAlive", "前台补保活 " + result);
                    pending.resolve(keepAliveTopUpState(result.name(), null));
                } catch (RuntimeException error) {
                    pending.resolve(keepAliveTopUpState("FAILED", null));
                } finally {
                    topUpRunning.set(false);
                }
            }
        }, "keepalive-topup").start();
    }

    private JSObject keepAliveTopUpState(String result, String reason) {
        JSObject state = keepAliveState();
        state.put("result", result);
        if (reason != null) state.put("reason", reason);
        return state;
    }

    /**
     * 会话失效时用统一认证票据静默换票：不展示界面、不弹对话框。
     * 没有 CASTGC 时直接返回 no-ticket，不拉起 WebView。
     */
    @PluginMethod
    public void silentRelogin(PluginCall call) {
        long epoch;
        synchronized (AuthCookieStore.class) {
            epoch = AuthCookieStore.keepAliveGeneration();
            // 后续 WebView 可能换票，只有这次校验成功才能再次补录。
            verifiedGeneration = -1;
        }
        CookieManager manager = CookieManager.getInstance();
        // WebView 在进程重启后可能已丢失会话票据；只要还有加密副本就继续尝试，
        // 由 SsoLoginActivity 在加载前把副本写回 CookieManager。
        if (!SsoCookieCleaner.hasCastgc(manager) && SsoTicketStore.load(getContext()).isEmpty()) {
            resolveSilent(call, false, "no-ticket", null, null, 0);
            return;
        }
        Integer requested = call.getInt("timeoutMs");
        int timeout = requested == null ? DEFAULT_SILENT_TIMEOUT_MS : requested;
        Intent intent = new Intent();
        intent.setClassName(getContext(), getContext().getPackageName() + ".SilentSsoLoginActivity");
        intent.putExtra(SsoLoginActivity.EXTRA_SILENT, true);
        intent.putExtra(SsoLoginActivity.EXTRA_EPOCH, epoch);
        intent.putExtra(SsoLoginActivity.EXTRA_TIMEOUT_MS, timeout);
        startActivityForResult(call, intent, "handleSilentResult");
    }

    /** 只读探测是否还持有 CASTGC，不返回票据值。 */
    @PluginMethod
    public void hasSsoTicket(PluginCall call) {
        JSObject result = new JSObject();
        result.put(
                "hasTicket",
                SsoCookieCleaner.hasCastgc(CookieManager.getInstance())
                        || !SsoTicketStore.load(getContext()).isEmpty());
        call.resolve(result);
    }

    private void resolveSilent(PluginCall call, boolean ok, String reason,
                               String cookieHeader, String finalUrl, long elapsedMs) {
        JSObject result = new JSObject();
        result.put("ok", ok);
        result.put("reason", reason);
        if (cookieHeader != null && !cookieHeader.isEmpty()) {
            result.put("cookieHeader", cookieHeader);
        }
        if (finalUrl != null && !finalUrl.isEmpty()) result.put("finalUrl", finalUrl);
        result.put("elapsedMs", elapsedMs);
        call.resolve(result);
    }

    /** 查询系统是否已把本应用列入电池优化白名单（部分 ROM 深睡时会冻结闹钟）。 */
    @PluginMethod
    public void getBatteryOptimizationState(PluginCall call) {
        JSObject result = new JSObject();
        result.put("ignoring", isIgnoringBatteryOptimizations());
        call.resolve(result);
    }

    /**
     * 打开系统的「电池优化」列表页，由用户自己选中本应用并设为不优化。
     * 不申请 REQUEST_IGNORE_BATTERY_OPTIMIZATIONS：该权限在 Google Play 属受限权限，
     * 未声明豁免用途会被拒审；ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS 无需任何权限，
     * 只是少了一步直达弹窗，用户需在列表里手动选择本应用。
     */
    @PluginMethod
    public void requestBatteryOptimizationExemption(PluginCall call) {
        if (isIgnoringBatteryOptimizations()) {
            call.resolve(batteryState(true));
            return;
        }
        Activity activity = getActivity();
        if (activity == null) {
            call.reject("当前没有可用的界面");
            return;
        }
        JSObject result = batteryState(false);
        // 告诉前端这次是「列表页」，提示文案要改成让用户在列表里选中本应用
        result.put("manual", true);
        try {
            activity.startActivity(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS));
            call.resolve(result);
        } catch (RuntimeException error) {
            try {
                // 部分 ROM 没有该列表页：退回应用详情页，用户再从「电池」入口进入
                Intent detail = new Intent(
                        Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                        Uri.parse("package:" + getContext().getPackageName()));
                activity.startActivity(detail);
                call.resolve(result);
            } catch (RuntimeException fallbackError) {
                call.reject("系统不支持该设置页，请在系统设置中手动允许后台运行");
            }
        }
    }

    private JSObject batteryState(boolean ignoring) {
        JSObject result = new JSObject();
        result.put("ignoring", ignoring);
        return result;
    }

    private boolean isIgnoringBatteryOptimizations() {
        PowerManager power = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
        if (power == null) return false;
        return power.isIgnoringBatteryOptimizations(getContext().getPackageName());
    }

    private JSObject keepAliveState() {
        JSObject result = new JSObject();
        boolean enabled = SessionKeepAliveStore.isEnabled(getContext());
        String cookie = AuthCookieStore.load(getContext());
        result.put("enabled", enabled);
        result.put("active", enabled && cookie != null && !cookie.isEmpty());
        result.put("intervalMinutes", 30);
        // 可观测字段显式放 JSONObject.NULL 保证键存在：前端不需要区分「字段缺失」和「从未保活」
        long lastCheckAt = SessionKeepAliveStore.getLastCheckAt(getContext());
        String lastResult = SessionKeepAliveStore.getLastResult(getContext());
        long nextCheckAt = SessionKeepAliveStore.getNextCheckAt(getContext());
        result.put("lastCheckAt", lastCheckAt > 0L ? Long.valueOf(lastCheckAt) : JSONObject.NULL);
        result.put("lastResult", lastResult == null ? JSONObject.NULL : lastResult);
        result.put("nextCheckAt", nextCheckAt > 0L ? Long.valueOf(nextCheckAt) : JSONObject.NULL);
        return result;
    }

    @ActivityCallback
    private void handleLoginResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() == Activity.RESULT_OK && result.getData() != null) {
            Bundle data = result.getData().getExtras();
            if (data == null || data.getString("cookieHeader", "").isEmpty()) {
                call.reject("未获取到登录会话");
                return;
            }
            JSObject ret = new JSObject();
            ret.put("cookieHeader", data.getString("cookieHeader", ""));
            ret.put("finalUrl", data.getString("finalUrl", ""));
            call.resolve(ret);
        } else {
            call.reject("登录已取消");
        }
    }

    @ActivityCallback
    private void handleSilentResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Bundle data = result.getData() == null ? null : result.getData().getExtras();
        if (result.getResultCode() == Activity.RESULT_OK && data != null) {
            String cookieHeader = data.getString("cookieHeader", "");
            if (cookieHeader.isEmpty()) {
                resolveSilent(call, false, "no-cookie", null, null, 0);
                return;
            }
            resolveSilent(call, true, "ok", cookieHeader,
                    data.getString("finalUrl", ""), 0);
            return;
        }
        String reason = data == null ? null : data.getString(SsoLoginActivity.EXTRA_REASON);
        resolveSilent(call, false, reason == null || reason.isEmpty() ? "canceled" : reason,
                null, null, 0);
    }
}
