package com.lzqlove.jiaowu;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.net.http.SslCertificate;
import android.net.http.SslError;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.InputType;
import android.text.TextUtils;
import android.util.Log;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.PointerIcon;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JsResult;
import android.webkit.JsPromptResult;
import android.webkit.SslErrorHandler;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.lzqlove.jiaowu.keepalive.SessionKeepAliveStore;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.security.cert.CertificateFactory;
import java.security.cert.X509Certificate;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLException;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;

import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;

/**
 * 仅用于学校统一认证登录：加载 authserver / zfjw 登录链路，
 * 登录成功后回传 Cookie 并立即销毁 WebView。
 */
public class SsoLoginActivity extends Activity {

    static final String EXTRA_SILENT = "silent";
    static final String EXTRA_TIMEOUT_MS = "timeoutMs";
    static final String EXTRA_REASON = "reason";
    // 冷启动时 TLS 预检、CAS 跳转与教务首页加载都可能较慢；
    // 超时从真正加载页面开始计，6 秒很容易把可恢复的会话误判为失败
    private static final int DEFAULT_SILENT_TIMEOUT_MS = 12000;
    private static final int MIN_SILENT_TIMEOUT_MS = 1500;
    private static final int MAX_SILENT_TIMEOUT_MS = 20000;

    /** PC 标准浏览器模式：平台段固定为 Windows 桌面，仅保留 WebView 自身的内核版本。 */
    private static final String DESKTOP_UA_PREFIX =
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) ";
    private static final String FALLBACK_CHROME_VERSION = "Chrome/120.0.0.0";
    private static final Pattern CHROME_VERSION = Pattern.compile("Chrome/[\\d.]+");

    /** 浏览器工具栏配色：与 App 的浅色 / 深色主题保持同一档。 */
    private static final int LIGHT_PAGE_BG = 0xFFFFFFFF;
    private static final int LIGHT_BAR_BG = 0xFFF5F6F8;
    private static final int LIGHT_FIELD_BG = 0xFFFFFFFF;
    private static final int LIGHT_TEXT = 0xFF23272E;
    private static final int LIGHT_TEXT_WEAK = 0xFF6A7382;
    private static final int DARK_PAGE_BG = 0xFF0F1216;
    private static final int DARK_BAR_BG = 0xFF171B21;
    private static final int DARK_FIELD_BG = 0xFF22272E;
    private static final int DARK_TEXT = 0xFFE6E8EB;
    private static final int DARK_TEXT_WEAK = 0xFF9AA4B2;
    private static final int FIELD_BORDER = 0x1F000000;

    /** 快捷键动作名：抽成常量便于单元测试断言，不依赖真实按键事件。 */
    static final String SHORTCUT_RELOAD = "reload";
    static final String SHORTCUT_BACK = "back";
    static final String SHORTCUT_FORWARD = "forward";
    static final String SHORTCUT_ZOOM_IN = "zoom-in";
    static final String SHORTCUT_ZOOM_OUT = "zoom-out";
    static final String SHORTCUT_CLOSE = "close";

    private static final String AUTH_SERVER_HOST = "authserver.lzzy.net";
    /**
     * 桌面 UA 下登录页按 PC 宽度排版，手机竖屏初始横向位置可能偏向二维码一侧。
     * 页面加载完成后把学号 / 密码框滚到视口中央，避免用户先横向滑动才能输入。
     * 只由 App 主动执行，不向页面暴露 JS 接口；找不到表单时静默 no-op。
     */
    static final String FOCUS_LOGIN_FORM_JS =
            "(function(){try{"
                    + "var list=document.querySelectorAll('input[name=\"yhm\"],input[type=\"password\"]');"
                    + "for(var i=0;i<list.length;i++){"
                    + "var el=list[i];"
                    // 隐藏域或 display:none 的输入框没有布局盒，滚动它不会带来任何变化
                    + "if(!el.getClientRects().length)continue;"
                    + "el.scrollIntoView({block:'center',inline:'center'});"
                    + "return '1';"
                    + "}"
                    + "return '0';"
                    + "}catch(e){return '0'}})()";
    private static final int FOCUS_LOGIN_FORM_MAX_ATTEMPTS = 3;
    private static final long FOCUS_LOGIN_FORM_DELAY_MS = 300;
    private static final String SSO_PREFS = "jiaowu_sso";
    private static final String KEY_COOKIE_RESET = "cookie_cleanup_v3";
    private static final String LOGIN_URL =
            "https://authserver.lzzy.net/authserver/login"
                    + "?service=http%3A%2F%2Fzfjw.lzzy.net%2Fsso%2Fjziotlogin";
    private static final String AUTH_COOKIE_URL = "https://authserver.lzzy.net";
    /**
     * 统一认证服务器固定证书指纹见 SsoPin（唯一来源）。
     * 与 res/xml/network_security_config.xml 的 SPKI pin 对应；证书轮换时必须同步更新两者。
     * 只有指纹完全一致且证书在有效期内才放行，不一致直接阻止登录并提示更新 App，不再使用首次信任（TOFU）。
     */

    /**
     * 加载 WebView 前的 TLS 预检：只接受内置指纹命中的证书，
     * 不依赖系统 CA（Android 6 的系统信任库不包含 Let's Encrypt 根证书）。
     * WebView 自身的证书固定只在系统校验失败时触发，无法覆盖被系统信任的中间人证书。
     */
    private static final OkHttpClient PREFLIGHT_CLIENT = buildPreflightClient();

    private static OkHttpClient buildPreflightClient() {
        try {
            PinnedTrustManager trustManager = new PinnedTrustManager();
            SSLContext sslContext = SSLContext.getInstance("TLS");
            sslContext.init(null, new TrustManager[]{trustManager}, null);
            return new OkHttpClient.Builder()
                    .sslSocketFactory(sslContext.getSocketFactory(), trustManager)
                    .connectTimeout(5, TimeUnit.SECONDS)
                    .readTimeout(5, TimeUnit.SECONDS)
                    .callTimeout(8, TimeUnit.SECONDS)
                    .followRedirects(false)
                    .followSslRedirects(false)
                    .build();
        } catch (Exception error) {
            // 初始化失败时返回 null，预检按失败关闭处理
            return null;
        }
    }

    /** 只放行与内置 SHA-256 指纹完全一致的服务端证书，链式校验交由指纹代替。 */
    private static final class PinnedTrustManager implements X509TrustManager {
        @Override
        public void checkClientTrusted(X509Certificate[] chain, String authType)
                throws java.security.cert.CertificateException {
            throw new java.security.cert.CertificateException("仅校验服务端证书");
        }

        @Override
        public void checkServerTrusted(X509Certificate[] chain, String authType)
                throws java.security.cert.CertificateException {
            if (chain == null || chain.length == 0) {
                throw new java.security.cert.CertificateException("证书链为空");
            }
            if (!SsoPin.matches(chain[0])) {
                throw new java.security.cert.CertificateException("证书指纹不一致");
            }
            // 指纹命中仍要求证书未过期：过期证书即使指纹一致也按更新提示处理
            chain[0].checkValidity();
        }

        @Override
        public X509Certificate[] getAcceptedIssuers() {
            return new X509Certificate[0];
        }
    }

    private WebView webView;
    private TextView status;
    /** PC 浏览器外壳：仅非静默模式创建，静默换票保持完全无界面。 */
    private TextView backButton;
    private TextView forwardButton;
    private TextView addressBar;
    private ProgressBar progressBar;
    private boolean finished;
    private boolean sslDialogShown;
    private boolean preflightRunning;
    private boolean silent;
    private int silentTimeoutMs;
    private String silentReason = "canceled";
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable silentTimeout = new Runnable() {
        @Override
        public void run() {
            finishSilent("timeout");
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        silent = getIntent().getBooleanExtra(EXTRA_SILENT, false);
        silentTimeoutMs = Math.min(Math.max(
                getIntent().getIntExtra(EXTRA_TIMEOUT_MS, DEFAULT_SILENT_TIMEOUT_MS),
                MIN_SILENT_TIMEOUT_MS), MAX_SILENT_TIMEOUT_MS);
        super.onCreate(savedInstanceState);
        if (silent) applySilentWindow();

        boolean night = isNightMode();
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        // 静默换票必须保持窗口透明：这里一旦铺不透明底色，换票的 1~2 秒会整屏白屏
        if (!silent) {
            root.setBackgroundColor(night ? DARK_PAGE_BG : LIGHT_PAGE_BG);
        }

        if (!silent) {
            // PC 浏览器外壳：前进 / 后退 / 刷新 / 地址栏 + 加载进度 + 页标题。
            // 静默换票不创建任何界面，保持原来的透明隐形窗口。
            root.addView(buildToolbar(night), new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, dp(48)));
            progressBar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
            progressBar.setMax(100);
            progressBar.setVisibility(View.GONE);
            root.addView(progressBar, new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, Math.max(2, dp(2))));
            status = new TextView(this);
            status.setTextSize(11);
            status.setSingleLine(true);
            status.setEllipsize(TextUtils.TruncateAt.END);
            status.setTextColor(night ? DARK_TEXT_WEAK : LIGHT_TEXT_WEAK);
            status.setPadding(dp(14), dp(3), dp(14), dp(3));
            status.setVisibility(View.GONE);
            root.addView(status);
        }

        webView = new WebView(this);
        if (silent) {
            // 静默模式不显示任何界面：透明主题 + 近似全透明的 WebView，
            // 仅用于让 WebView 完成 CAS 跳转并读取 Cookie。
            webView.setAlpha(0.01f);
            webView.setBackgroundColor(Color.TRANSPARENT);
            webView.setFocusable(false);
            webView.setClickable(false);
        } else {
            webView.setBackgroundColor(night ? DARK_PAGE_BG : LIGHT_PAGE_BG);
        }
        root.addView(webView, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        setContentView(root);
        if (!silent) {
            applySystemBarInsets(root);
            applyStatusBarIcons(night);
        }

        WebSettings settings = webView.getSettings();
        applyDesktopBrowserProfile(settings);
        if (silent) {
            // 隐形窗口不允许页面自行开新窗口，也不弹脚本对话框
            settings.setSupportMultipleWindows(false);
            settings.setJavaScriptCanOpenWindowsAutomatically(false);
        } else {
            webView.setWebChromeClient(new BrowserChromeClient());
            installDesktopPointer();
        }

        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        cookieManager.setAcceptThirdPartyCookies(webView, false);

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return handleUrl(view, request.getUrl());
            }

            @Override
            @SuppressWarnings("deprecation")
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return handleUrl(view, Uri.parse(url));
            }

            @Override
            public void onReceivedSslError(WebView view, SslErrorHandler handler, SslError error) {
                handleSslError(handler, error);
            }

            @Override
            public void onPageStarted(WebView view, String url, Bitmap favicon) {
                if (!silent) {
                    updateAddress(url);
                    updateNavButtons();
                }
            }

            @Override
            public void doUpdateVisitedHistory(WebView view, String url, boolean isReload) {
                super.doUpdateVisitedHistory(view, url, isReload);
                if (!silent) {
                    updateAddress(url);
                    updateNavButtons();
                }
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request,
                                        WebResourceError error) {
                super.onReceivedError(view, request, error);
                // 子资源失败不打扰用户；主文档失败才提示，和桌面浏览器的错误提示一致
                if (!silent && request != null && request.isForMainFrame()) {
                    setStatusText("页面加载失败：" + error.getDescription());
                }
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                if (!silent) {
                    updateAddress(url);
                    updateNavButtons();
                }
                if (finished) return;
                Uri uri = Uri.parse(url);
                String host = uri.getHost();
                String path = uri.getPath() == null ? "" : uri.getPath();
                if ("zfjw.lzzy.net".equals(host)) {
                    if (path.startsWith("/xtgl/") && !path.contains("login_slogin")) {
                        finishWithCookies();
                    }
                    return;
                }
                // 静默模式停在统一认证登录表单，说明 CASTGC 已不可用，
                // 立即按 login-form 失败，不把表单或验证码页展示给用户。
                if (AUTH_SERVER_HOST.equals(host)) {
                    if (silent) detectSilentLoginForm(view);
                    else focusLoginForm(view);
                }
            }
        });

        // 升级后首次打开登录页清理一次一次性安全挑战 Cookie（challenge_cookie/_shmas 等），
        // 保留 `_shmat` 设备信任与 CASTGC（有效期由学校控制，应用不重写）。
        if (!getSharedPreferences(SSO_PREFS, MODE_PRIVATE)
                .getBoolean(KEY_COOKIE_RESET, false)) {
            SsoCookieCleaner.expireTransient(cookieManager);
            SsoCookieCleaner.expireZfjw(cookieManager);
            cookieManager.flush();
            getSharedPreferences(SSO_PREFS, MODE_PRIVATE)
                    .edit()
                    .putBoolean(KEY_COOKIE_RESET, true)
                    .apply();
        }
        startSso();
    }

    /**
     * 把登录 WebView 配置成 PC 端标准浏览器：加载、渲染、JavaScript 与 DOM Storage 能力保持不变，
     * 只把移动端专属的适配（移动 UA、跟随系统字号、窄布局视口、捏合缩放）换成桌面浏览器行为。
     */
    static void applyDesktopBrowserProfile(WebSettings settings) {
        // 核心能力：加载、渲染、脚本与本地存储保持原样
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setSupportMultipleWindows(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setDefaultTextEncodingName("utf-8");

        // 移动端标识：换成 Windows 桌面 Chrome，页面不再走移动版分支
        settings.setUserAgentString(desktopUserAgent(settings.getUserAgentString()));
        // 桌面布局视口：没有 viewport meta 的页面按桌面宽度排版，而不是压成手机窄列
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        // 关闭内置捏合缩放与悬浮缩放按钮（移动端专属手势），缩放改由 Ctrl +/- 与 Ctrl+滚轮驱动
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        // 程序化缩放（zoomIn / zoomOut）仍需要 supportZoom 打开
        settings.setSupportZoom(true);
        // 不再跟随系统字号放大页面文字，保持桌面排版稳定
        settings.setTextZoom(100);
    }

    /**
     * 用 WebView 自带的内核版本拼出 Windows 桌面 Chrome 的 UA，
     * 去掉 Android 与 Mobile 标识；取不到内核版本时回退到固定版本。
     */
    static String desktopUserAgent(String defaultUserAgent) {
        String chromium = FALLBACK_CHROME_VERSION;
        if (defaultUserAgent != null) {
            Matcher matcher = CHROME_VERSION.matcher(defaultUserAgent);
            if (matcher.find()) chromium = matcher.group();
        }
        return DESKTOP_UA_PREFIX + chromium + " Safari/537.36";
    }

    /**
     * targetSdk 35 在 Android 15+ 强制边到边，状态栏会压住工具栏。
     * 这里按系统栏实际高度给根布局补内边距，工具栏与底部导航栏都不再被遮挡。
     */
    private void applySystemBarInsets(View root) {
        ViewCompat.setOnApplyWindowInsetsListener(root, (view, insets) -> {
            Insets bars = insets.getInsets(WindowInsetsCompat.Type.systemBars());
            view.setPadding(0, bars.top, 0, bars.bottom);
            return insets;
        });
    }

    /** 浅色工具栏配深色状态栏图标，深色模式下保持浅色图标。 */
    private void applyStatusBarIcons(boolean night) {
        WindowInsetsControllerCompat controller =
                WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        if (controller != null) controller.setAppearanceLightStatusBars(!night);
    }

    /** PC 浏览器工具栏：后退 / 前进 / 刷新 + 只读地址栏。 */
    private View buildToolbar(boolean night) {
        LinearLayout bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setPadding(dp(6), dp(6), dp(10), dp(6));
        bar.setBackgroundColor(night ? DARK_BAR_BG : LIGHT_BAR_BG);

        int textColor = night ? DARK_TEXT : LIGHT_TEXT;
        backButton = toolbarButton("\u2190", "后退", textColor,
                () -> {
                    if (webView != null && webView.canGoBack()) webView.goBack();
                });
        forwardButton = toolbarButton("\u2192", "前进", textColor,
                () -> {
                    if (webView != null && webView.canGoForward()) webView.goForward();
                });
        TextView reload = toolbarButton("\u21BB", "刷新", textColor,
                () -> {
                    if (webView != null) webView.reload();
                });
        bar.addView(backButton, toolbarButtonParams());
        bar.addView(forwardButton, toolbarButtonParams());
        bar.addView(reload, toolbarButtonParams());

        addressBar = new TextView(this);
        addressBar.setTextSize(12);
        addressBar.setSingleLine(true);
        addressBar.setEllipsize(TextUtils.TruncateAt.MIDDLE);
        addressBar.setTextColor(night ? DARK_TEXT_WEAK : LIGHT_TEXT_WEAK);
        addressBar.setGravity(Gravity.CENTER_VERTICAL);
        addressBar.setPadding(dp(10), 0, dp(10), 0);
        addressBar.setText("about:blank");
        addressBar.setBackground(fieldBackground(night));
        LinearLayout.LayoutParams fieldParams = new LinearLayout.LayoutParams(0, dp(30), 1f);
        fieldParams.leftMargin = dp(8);
        bar.addView(addressBar, fieldParams);
        return bar;
    }

    private TextView toolbarButton(String glyph, String label, int color, Runnable action) {
        TextView button = new TextView(this);
        button.setText(glyph);
        button.setTextSize(17);
        button.setTextColor(color);
        button.setGravity(Gravity.CENTER);
        button.setContentDescription(label);
        button.setClickable(true);
        button.setFocusable(true);
        button.setOnClickListener(view -> action.run());
        return button;
    }

    private LinearLayout.LayoutParams toolbarButtonParams() {
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(dp(32), dp(32));
        params.rightMargin = dp(2);
        return params;
    }

    private GradientDrawable fieldBackground(boolean night) {
        GradientDrawable drawable = new GradientDrawable();
        drawable.setColor(night ? DARK_FIELD_BG : LIGHT_FIELD_BG);
        drawable.setCornerRadius(dp(9));
        drawable.setStroke(Math.max(1, dp(1)), night ? 0x33FFFFFF : FIELD_BORDER);
        return drawable;
    }

    private void updateAddress(String url) {
        if (addressBar == null || TextUtils.isEmpty(url)) return;
        addressBar.setText(url);
    }

    private void updateNavButtons() {
        if (webView == null) return;
        applyNavState(backButton, webView.canGoBack());
        applyNavState(forwardButton, webView.canGoForward());
    }

    private static void applyNavState(TextView button, boolean enabled) {
        if (button == null) return;
        button.setEnabled(enabled);
        button.setAlpha(enabled ? 1f : 0.28f);
    }

    private void setStatusText(String text) {
        if (status == null) return;
        status.setText(text == null ? "" : text);
        status.setVisibility(TextUtils.isEmpty(text) ? View.GONE : View.VISIBLE);
    }

    /**
     * 接鼠标 / 触控板时使用标准箭头指针，贴近桌面浏览器。
     * 只设置指针图标，hover 事件继续交给 WebView 处理，不拦截页面交互。
     */
    private void installDesktopPointer() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return;
        webView.setOnHoverListener((view, event) -> {
            view.setPointerIcon(PointerIcon.getSystemIcon(this, PointerIcon.TYPE_ARROW));
            return false;
        });
    }

    private int dp(int value) {
        return Math.round(TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP, value, getResources().getDisplayMetrics()));
    }

    private boolean isNightMode() {
        return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
                == Configuration.UI_MODE_NIGHT_YES;
    }

    /**
     * 桌面浏览器快捷键映射。抽成纯函数：不依赖 View 与真实按键事件，便于单元测试。
     * 只覆盖 PC 上最常用的导航 / 刷新 / 缩放 / 关闭，其余按键（含输入框复制粘贴）原样交给 WebView。
     */
    static String shortcutFor(int keyCode, boolean ctrl, boolean alt) {
        if (keyCode == KeyEvent.KEYCODE_F5 || (ctrl && keyCode == KeyEvent.KEYCODE_R)) {
            return SHORTCUT_RELOAD;
        }
        if (alt && keyCode == KeyEvent.KEYCODE_DPAD_LEFT) return SHORTCUT_BACK;
        if (alt && keyCode == KeyEvent.KEYCODE_DPAD_RIGHT) return SHORTCUT_FORWARD;
        if (ctrl && (keyCode == KeyEvent.KEYCODE_PLUS
                || keyCode == KeyEvent.KEYCODE_EQUALS
                || keyCode == KeyEvent.KEYCODE_NUMPAD_ADD)) {
            return SHORTCUT_ZOOM_IN;
        }
        if (ctrl && (keyCode == KeyEvent.KEYCODE_MINUS
                || keyCode == KeyEvent.KEYCODE_NUMPAD_SUBTRACT)) {
            return SHORTCUT_ZOOM_OUT;
        }
        if (keyCode == KeyEvent.KEYCODE_ESCAPE) return SHORTCUT_CLOSE;
        return null;
    }

    private void performShortcut(String shortcut) {
        if (webView == null) return;
        switch (shortcut) {
            case SHORTCUT_RELOAD:
                DebugLog.i("SsoBrowser", "shortcut reload");
                webView.reload();
                break;
            case SHORTCUT_BACK:
                DebugLog.i("SsoBrowser", "shortcut back");
                if (webView.canGoBack()) webView.goBack();
                break;
            case SHORTCUT_FORWARD:
                DebugLog.i("SsoBrowser", "shortcut forward");
                if (webView.canGoForward()) webView.goForward();
                break;
            case SHORTCUT_ZOOM_IN:
                DebugLog.i("SsoBrowser", "shortcut zoom in");
                webView.zoomIn();
                break;
            case SHORTCUT_ZOOM_OUT:
                DebugLog.i("SsoBrowser", "shortcut zoom out");
                webView.zoomOut();
                break;
            case SHORTCUT_CLOSE:
                DebugLog.i("SsoBrowser", "shortcut close");
                cancel();
                break;
            default:
                break;
        }
    }

    /**
     * 桌面浏览器所需的 chrome 能力：加载进度、页面标题与脚本对话框。
     * 不设置 WebChromeClient 时 alert / confirm / prompt 会被静默丢弃，
     * 登录页的“请输入用户名”“验证码错误”等提示会完全看不到。
     */
    private final class BrowserChromeClient extends WebChromeClient {
        @Override
        public void onProgressChanged(WebView view, int newProgress) {
            if (silent || progressBar == null) return;
            if (newProgress >= 100) {
                progressBar.setVisibility(View.GONE);
                return;
            }
            progressBar.setProgress(newProgress);
            progressBar.setVisibility(View.VISIBLE);
        }

        @Override
        public void onReceivedTitle(WebView view, String title) {
            if (silent || TextUtils.isEmpty(title)) return;
            setStatusText(title);
        }

        @Override
        public boolean onJsAlert(WebView view, String url, String message, JsResult result) {
            // 静默换票不能弹出任何窗口，脚本提示一律按“已确认”丢弃
            if (silent) {
                result.confirm();
                return true;
            }
            new AlertDialog.Builder(SsoLoginActivity.this)
                    .setTitle(view.getTitle())
                    .setMessage(message)
                    .setPositiveButton("确定", (dialog, which) -> result.confirm())
                    .setOnCancelListener(dialog -> result.confirm())
                    .setCancelable(false)
                    .show();
            return true;
        }

        @Override
        public boolean onJsConfirm(WebView view, String url, String message, JsResult result) {
            if (silent) {
                result.cancel();
                return true;
            }
            new AlertDialog.Builder(SsoLoginActivity.this)
                    .setTitle(view.getTitle())
                    .setMessage(message)
                    .setPositiveButton("确定", (dialog, which) -> result.confirm())
                    .setNegativeButton("取消", (dialog, which) -> result.cancel())
                    .setOnCancelListener(dialog -> result.cancel())
                    .setCancelable(false)
                    .show();
            return true;
        }

        @Override
        public boolean onJsPrompt(WebView view, String url, String message,
                                  String defaultValue, JsPromptResult result) {
            if (silent) {
                result.cancel();
                return true;
            }
            EditText input = new EditText(SsoLoginActivity.this);
            input.setInputType(InputType.TYPE_CLASS_TEXT);
            input.setText(defaultValue == null ? "" : defaultValue);
            input.setSelection(input.getText().length());
            new AlertDialog.Builder(SsoLoginActivity.this)
                    .setTitle(view.getTitle())
                    .setMessage(message)
                    .setView(input)
                    .setPositiveButton("确定",
                            (dialog, which) -> result.confirm(input.getText().toString()))
                    .setNegativeButton("取消", (dialog, which) -> result.cancel())
                    .setOnCancelListener(dialog -> result.cancel())
                    .setCancelable(false)
                    .show();
            return true;
        }
    }

    /**
     * PC 环境下的浏览器快捷键。只拦截 F5/Ctrl+R、Alt+左右、Ctrl+加减与 Esc，
     * 其余按键（包括输入框里的复制粘贴）照常交给 WebView 处理。
     */
    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        if (silent || event.getAction() != KeyEvent.ACTION_DOWN || webView == null) {
            return super.dispatchKeyEvent(event);
        }
        String shortcut = shortcutFor(event.getKeyCode(), event.isCtrlPressed(), event.isAltPressed());
        if (shortcut == null) return super.dispatchKeyEvent(event);
        performShortcut(shortcut);
        return true;
    }

    /** Ctrl + 滚轮缩放：桌面浏览器的标准手势，移动端捏合缩放已在配置里关闭。 */
    @Override
    public boolean dispatchGenericMotionEvent(MotionEvent event) {
        if (!silent && webView != null
                && (event.getMetaState() & KeyEvent.META_CTRL_ON) != 0
                && event.getActionMasked() == MotionEvent.ACTION_SCROLL) {
            float delta = event.getAxisValue(MotionEvent.AXIS_VSCROLL);
            if (delta > 0f) {
                DebugLog.i("SsoBrowser", "wheel zoom in");
                webView.zoomIn();
                return true;
            }
            if (delta < 0f) {
                DebugLog.i("SsoBrowser", "wheel zoom out");
                webView.zoomOut();
                return true;
            }
        }
        return super.dispatchGenericMotionEvent(event);
    }

    /**
     * 静默换票期间用户不应看到任何变化：系统栏保持透明并沿用主界面的浅色图标，
     * 窗口同时不接收焦点与触摸，保证换票的几秒里主界面看起来和用起来都正常。
     */
    private void applySilentWindow() {
        Window window = getWindow();
        window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS
                | WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                | WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE);
        window.setStatusBarColor(Color.TRANSPARENT);
        window.setNavigationBarColor(Color.TRANSPARENT);
        // 透明系统栏背后是窗口底色，跟随系统夜间模式：深色底用浅色图标，浅色底用深色图标
        int nightMode = getResources().getConfiguration().uiMode
                & Configuration.UI_MODE_NIGHT_MASK;
        window.getDecorView().setSystemUiVisibility(
                nightMode == Configuration.UI_MODE_NIGHT_YES
                        ? 0
                        : View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR
                                | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
    }

    /**
     * 静默模式用 DOM 查询判断是否停在登录表单（存在密码框或工号/学号输入框）。
     * 只由 App 主动执行，不向页面暴露任何 JS 接口。
     */
    private void detectSilentLoginForm(WebView view) {
        view.evaluateJavascript(
                "(function(){try{return document.querySelector("
                        + "'input[type=\"password\"],input[name=\"yhm\"]')?'1':'0'"
                        + "}catch(e){return '0'}})()",
                value -> {
                    if (!finished && "\"1\"".equals(value)) finishSilent("login-form");
                });
    }

    /**
     * 登录页完成布局后再滚动，避免 onPageFinished 时样式/脚本尚未把表单放到最终位置。
     * 只调整视口，不修改页面内容，也不影响静默换票。
     */
    private void focusLoginForm(WebView view) {
        focusLoginForm(view, 1);
    }

    /**
     * 页面脚本可能在 onPageFinished 之后才渲染表单：最多重试 3 次，
     * 命中可见输入框即停止，避免无限轮询。
     */
    private void focusLoginForm(WebView view, int attempt) {
        if (silent || finished) return;
        view.postDelayed(() -> {
            if (webView == null || finished || isFinishing()) return;
            webView.evaluateJavascript(FOCUS_LOGIN_FORM_JS, value -> {
                if ("\"1\"".equals(value)) return;
                if (attempt < FOCUS_LOGIN_FORM_MAX_ATTEMPTS) {
                    focusLoginForm(webView, attempt + 1);
                }
            });
        }, FOCUS_LOGIN_FORM_DELAY_MS);
    }

    /**
     * 静默换票前把加密副本写回 WebView：进程重启后 WebView 的 CASTGC 可能已丢失，
     * 但 SsoTicketStore 仍有副本；不注入会让隐藏 WebView 停在登录表单。
     */
    private void seedStoredTicket() {
        CookieManager manager = CookieManager.getInstance();
        if (SsoCookieCleaner.hasCastgc(manager)) return;
        String stored = SsoTicketStore.load(this);
        if (stored.isEmpty()) return;
        String cookie = stored.contains("=") ? stored : "CASTGC=" + stored;
        manager.setCookie(AUTH_COOKIE_URL, cookie + "; Path=/authserver; Secure");
        manager.flush();
    }

    /**
     * 先做一次只认内置指纹的 TLS 预检，再加载 WebView。
     * WebViewClient 的 onReceivedSslError 只在系统校验失败时触发，
     * 无法覆盖被系统信任的中间人证书；预检失败直接终止登录，
     * 避免账号密码提交到未固定的连接。
     */
    private void startSso() {
        if (preflightRunning) return;
        preflightRunning = true;
        setStatusText("正在校验统一认证服务器证书…");
        Thread thread = new Thread(new Runnable() {
            @Override
            public void run() {
                final PreflightResult result = preflight();
                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        preflightRunning = false;
                        if (webView == null || isFinishing() || finished) return;
                        if (result.ok) {
                            setStatusText("正在加载统一认证登录页…");
                            webView.postDelayed(new Runnable() {
                                @Override
                                public void run() {
                                    // 用户可能在这 300ms 内退出登录页，WebView 已在 onDestroy 置空
                                    if (webView == null || finished) return;
                                    // 静默超时从真正加载页面开始计，不把 TLS 预检耗时算进预算
                                    if (silent) {
                                        seedStoredTicket();
                                        handler.postDelayed(silentTimeout, silentTimeoutMs);
                                    }
                                    webView.loadUrl(LOGIN_URL);
                                }
                            }, 300);
                            return;
                        }
                        if (silent) {
                            // 静默模式不弹任何对话框，把失败原因回传给 JS 统一降级
                            finishSilent(result.certError ? "cert" : "network");
                            return;
                        }
                        if (result.certError) {
                            showCertErrorDialog();
                        } else {
                            showNetworkErrorDialog();
                        }
                    }
                });
            }
        }, "sso-preflight");
        thread.setDaemon(true);
        thread.start();
    }

    /**
     * 预检：返回是否通过，以及失败来自证书固定/系统校验还是网络不可达，
     * 用于区分「可能被劫持」与「网络没通」两种提示。
     */
    private PreflightResult preflight() {
        if (PREFLIGHT_CLIENT == null) return PreflightResult.certError();
        Request request = new Request.Builder().url(LOGIN_URL).head().build();
        try (Response response = PREFLIGHT_CLIENT.newCall(request).execute()) {
            return PreflightResult.ok();
        } catch (SSLException error) {
            return PreflightResult.certError();
        } catch (IOException error) {
            return PreflightResult.networkError();
        }
    }

    private static final class PreflightResult {
        final boolean ok;
        final boolean certError;

        private PreflightResult(boolean ok, boolean certError) {
            this.ok = ok;
            this.certError = certError;
        }

        static PreflightResult ok() {
            return new PreflightResult(true, false);
        }

        static PreflightResult certError() {
            return new PreflightResult(false, true);
        }

        static PreflightResult networkError() {
            return new PreflightResult(false, false);
        }
    }

    private void showCertErrorDialog() {
        new AlertDialog.Builder(this)
                .setTitle("证书校验失败")
                .setMessage("无法通过内置证书校验连接统一认证服务器。\n\n"
                        + "可能是网络被劫持、服务器证书已轮换，或系统时间异常。已停止登录，"
                        + "请确认网络环境或更新 App 后重试。")
                .setPositiveButton("知道了", (dialog, which) -> cancel())
                .setCancelable(false)
                .show();
    }

    private void showNetworkErrorDialog() {
        new AlertDialog.Builder(this)
                .setTitle("无法连接统一认证")
                .setMessage("暂时无法连接统一认证服务器，请检查网络后重试。")
                .setPositiveButton("重试", (dialog, which) -> startSso())
                .setNegativeButton("取消", (dialog, which) -> cancel())
                .setCancelable(false)
                .show();
    }

    private boolean isAllowed(Uri uri) {
        String host = uri.getHost();
        return AUTH_SERVER_HOST.equals(host) || "zfjw.lzzy.net".equals(host);
    }

    /**
     * 只允许白名单主机；CAS 的 HTTP 回调在 WebView 内自动升级为 HTTPS，
     * 避免明文加载，同时保留 ticket 参数。
     */
    private boolean handleUrl(WebView view, Uri uri) {
        if (!isAllowed(uri)) {
            if (silent) finishSilent("blocked");
            return true;
        }
        if ("http".equals(uri.getScheme())) {
            view.loadUrl(uri.buildUpon().scheme("https").build().toString());
            return true;
        }
        return false;
    }

    private void handleSslError(SslErrorHandler handler, SslError error) {
        if (silent) {
            // 静默模式失败关闭：不展示任何证书/网络对话框
            handler.cancel();
            finishSilent("cert");
            return;
        }
        Uri uri = Uri.parse(error.getUrl());
        if (!AUTH_SERVER_HOST.equals(uri.getHost())) {
            blockSsl(handler, "证书校验失败", "zfjw.lzzy.net 的证书无法通过系统校验，已停止登录。");
            return;
        }

        CertInfo info = certInfoFrom(error.getCertificate());
        if (info == null) {
            blockSsl(handler, "无法读取证书指纹", "已停止登录，请检查网络环境后重试。");
            return;
        }
        int primary = error.getPrimaryError();
        if (primary == SslError.SSL_EXPIRED || primary == SslError.SSL_NOTYETVALID) {
            // 指纹命中也不能放过有效期问题：预检会拒绝过期证书，WebView 这条路径保持一致
            blockSsl(handler, "证书已过期", "统一认证服务器证书不在有效期内，已停止登录。请检查系统时间后重试。");
            return;
        }
        if (SsoPin.isPinnedHash(info.sha256) || SsoPin.isLegacyCertHash(info.certSha256)) {
            handler.proceed();
            return;
        }
        blockSsl(handler, "证书指纹不一致",
                info.describe() + "\n\n内置指纹：\n" + SsoPin.SPKI_SHA256
                        + "\n\n证书可能已变更或被篡改，已阻止登录。请更新 App 后再试。");
    }

    /**
     * 证书异常一律失败关闭：不再提供「仍然继续」选项，避免首次信任被中间人利用。
     */
    private void blockSsl(SslErrorHandler handler, String title, String message) {
        handler.cancel();
        if (sslDialogShown) return;
        sslDialogShown = true;
        new AlertDialog.Builder(this)
                .setTitle(title)
                .setMessage(message)
                .setPositiveButton("知道了", (dialog, which) -> cancel())
                .setCancelable(false)
                .show();
    }

    /**
     * 直接从 WebView 的 SSL 错误中解析证书 DER，
     * 无需额外的网络探测，避免探测超时导致无法固定指纹。
     */
    private CertInfo certInfoFrom(SslCertificate certificate) {
        if (certificate == null) return null;
        try {
            Bundle state = SslCertificate.saveState(certificate);
            byte[] der = state == null ? null : state.getByteArray("x509-certificate");
            if (der == null || der.length == 0) return null;
            X509Certificate parsed = (X509Certificate) CertificateFactory
                    .getInstance("X.509")
                    .generateCertificate(new ByteArrayInputStream(der));
            return new CertInfo(
                    parsed.getSubjectX500Principal().getName(),
                    parsed.getIssuerX500Principal().getName(),
                    parsed.getNotBefore().toString(),
                    parsed.getNotAfter().toString(),
                    SsoPin.spkiSha256(parsed),
                    SsoPin.certSha256(parsed));
        } catch (Exception error) {
            return null;
        }
    }

    private static final class CertInfo {
        final String subject;
        final String issuer;
        final String notBefore;
        final String notAfter;
        final String sha256;
        final String certSha256;

        CertInfo(String subject, String issuer, String notBefore, String notAfter,
                 String sha256, String certSha256) {
            this.subject = subject;
            this.issuer = issuer;
            this.notBefore = notBefore;
            this.notAfter = notAfter;
            this.sha256 = sha256;
            this.certSha256 = certSha256;
        }

        String describe() {
            return "主题：" + subject
                    + "\n颁发者：" + issuer
                    + "\n有效期：" + notBefore + " - " + notAfter
                    + "\n公钥指纹（SPKI SHA-256）：" + sha256;
        }
    }

    private void finishWithCookies() {
        if (finished) return;

        // 只回传教务系统自身的会话 Cookie；统一认证侧的票据 Cookie 不得跨域发送。
        Map<String, String> cookies = new LinkedHashMap<>();
        collectCookies(cookies, "https://zfjw.lzzy.net");

        StringBuilder header = new StringBuilder();
        for (Map.Entry<String, String> entry : cookies.entrySet()) {
            if (header.length() > 0) header.append("; ");
            header.append(entry.getKey()).append('=').append(entry.getValue());
        }

        if (header.length() == 0) {
            finishSilent("no-cookie");
            return;
        }

        finished = true;
        handler.removeCallbacks(silentTimeout);
        // 只有已开启「保持登录」才留 CASTGC 加密副本：后台闹钟被唤醒时拿它换票，不必启动 WebView。
        // 首次登录时同意说明还在登录后弹出，此时开关尚未写入；随后 App 打开开关时会从 WebView 补录。
        if (SessionKeepAliveStore.isEnabled(this)) {
            SsoTicketStore.save(this, readCastgc());
        }
        if (silent) Log.i("SsoSilent", "finish ok, cookies=" + cookies.size());
        final Intent data = new Intent();
        data.putExtra("cookieHeader", header.toString());
        data.putExtra("finalUrl", webView.getUrl());
        clearSessionData(new Runnable() {
            @Override
            public void run() {
                setResult(RESULT_OK, data);
                finish();
            }
        });
    }

    /** 静默失败统一出口：回传 reason，由前端决定是否降级到手动登录。 */
    private void finishSilent(String reason) {
        if (finished) return;
        finished = true;
        silentReason = reason == null ? "canceled" : reason;
        Log.i("SsoSilent", "finish failed, reason=" + silentReason);
        handler.removeCallbacks(silentTimeout);
        clearSessionData(new Runnable() {
            @Override
            public void run() {
                Intent data = new Intent();
                data.putExtra(EXTRA_REASON, silentReason);
                setResult(RESULT_CANCELED, data);
                finish();
            }
        });
    }

    /**
     * 登录流程结束后清除一次性安全挑战与教务会话，保留 CASTGC 与 `_shmat` 设备信任。
     * 不再整体 removeAllCookies / 重写设备 Cookie，
     * 避免同名重复或过期挑战值导致“设备请求校验失败”。
     * 不清 WebStorage，否则会连带清掉应用自身的 localStorage（主题、导入数据、课表快照）。
     */
    private void clearSessionData(Runnable onDone) {
        CookieManager cookieManager = CookieManager.getInstance();
        SsoCookieCleaner.expireTransient(cookieManager);
        SsoCookieCleaner.expireZfjw(cookieManager);
        cookieManager.flush();
        if (webView != null) {
            webView.clearCache(true);
            webView.clearHistory();
            webView.clearFormData();
            webView.loadUrl("about:blank");
        }
        if (onDone != null) onDone.run();
    }

    /** 只读探测统一认证票据：先查登录地址，再退到根域；取不到返回空串。 */
    private String readCastgc() {
        try {
            CookieManager manager = CookieManager.getInstance();
            String[] urls = {
                    "https://authserver.lzzy.net/authserver/login",
                    "https://authserver.lzzy.net"
            };
            for (String url : urls) {
                String raw = manager.getCookie(url);
                if (raw == null) continue;
                // 只打印名称，确认学校 CAS 的票据 Cookie 叫什么（不打印值）
                StringBuilder names = new StringBuilder();
                for (String part : raw.split(";")) {
                    String pair = part.trim();
                    int index = pair.indexOf('=');
                    if (index <= 0) continue;
                    if (names.length() > 0) names.append(',');
                    names.append(pair.substring(0, index).trim());
                }
                DebugLog.i("SsoSilent", "auth cookies " + url + " -> " + names);
                for (String part : raw.split(";")) {
                    String pair = part.trim();
                    int index = pair.indexOf('=');
                    if (index <= 0) continue;
                    String name = pair.substring(0, index);
                    if (!"CASTGC".equals(name) && !"TGC".equals(name)) continue;
                    String value = pair.substring(index + 1);
                    if (!value.isEmpty()) return name + "=" + value;
                }
            }
        } catch (RuntimeException ignored) {
            // CookieManager 未初始化等场景：拿不到就不存副本
        }
        return "";
    }

    private void collectCookies(Map<String, String> target, String url) {
        String cookie = CookieManager.getInstance().getCookie(url);
        if (cookie == null) return;
        for (String part : cookie.split(";")) {
            String pair = part.trim();
            if (pair.isEmpty()) continue;
            int index = pair.indexOf('=');
            if (index <= 0) continue;
            target.put(pair.substring(0, index), pair.substring(index + 1));
        }
    }

    private void cancel() {
        if (finished) return;
        if (silent) {
            finishSilent("canceled");
            return;
        }
        finished = true;
        handler.removeCallbacks(silentTimeout);
        clearSessionData(new Runnable() {
            @Override
            public void run() {
                setResult(RESULT_CANCELED);
                finish();
            }
        });
    }

    @Override
    public void onBackPressed() {
        // 桌面浏览器语义：先回退历史，没有历史可退时才关闭窗口
        if (!silent && webView != null && webView.canGoBack()) {
            webView.goBack();
            return;
        }
        cancel();
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacks(silentTimeout);
        if (webView != null) {
            webView.loadUrl("about:blank");
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
