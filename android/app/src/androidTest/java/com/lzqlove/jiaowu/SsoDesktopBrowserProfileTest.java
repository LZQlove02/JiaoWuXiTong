package com.lzqlove.jiaowu;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import android.content.Context;
import android.content.Intent;
import android.graphics.drawable.Drawable;
import android.view.ViewGroup;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.test.core.app.ActivityScenario;
import androidx.test.core.app.ApplicationProvider;
import androidx.test.ext.junit.runners.AndroidJUnit4;

import org.json.JSONObject;
import org.json.JSONTokener;
import org.junit.Test;
import org.junit.runner.RunWith;

import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

/**
 * PC 标准浏览器模式：用真实 WebView 套用登录页的配置，
 * 验证桌面 UA、桌面布局视口、JavaScript 执行与前进后退导航。
 */
@RunWith(AndroidJUnit4.class)
public class SsoDesktopBrowserProfileTest {

    private static final String PAGE_A =
            "<!doctype html><html><body><p>first</p></body></html>";
    private static final String PAGE_B =
            "<!doctype html><html><body><p>second</p></body></html>";

    /**
     * 静默换票窗口必须保持透明：它一铺不透明底色，换票的 1~2 秒就会整屏白屏，
     * 表现为「打开课表/下拉刷新时闪一下白屏」。
     */
    @Test
    public void silentWindowKeepsTransparentRootBackground() {
        Context context = ApplicationProvider.getApplicationContext();
        Intent intent = new Intent(context, SsoLoginActivity.class);
        intent.putExtra(SsoLoginActivity.EXTRA_SILENT, true);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try (ActivityScenario<SsoLoginActivity> scenario = ActivityScenario.launch(intent)) {
            AtomicReference<Drawable> background = new AtomicReference<>();
            scenario.onActivity(activity -> {
                ViewGroup content = activity.findViewById(android.R.id.content);
                background.set(content.getChildAt(0).getBackground());
            });
            assertNull("静默窗口不能有不透明底色", background.get());
        }
    }

    /** 改造后的配置必须去掉移动端适配，同时保留加载 / 渲染 / 脚本能力。 */
    @Test
    public void desktopProfileKeepsCoreCapabilitiesAndDropsMobileAdaptations() {
        try (ActivityScenario<MainActivity> scenario = ActivityScenario.launch(MainActivity.class)) {
            AtomicReference<Boolean> builtInZoom = new AtomicReference<>();
            AtomicReference<Boolean> wideViewport = new AtomicReference<>();
            AtomicReference<Boolean> overview = new AtomicReference<>();
            AtomicReference<Boolean> jsEnabled = new AtomicReference<>();
            AtomicReference<Boolean> domStorage = new AtomicReference<>();
            AtomicInteger textZoom = new AtomicInteger();
            AtomicReference<String> userAgent = new AtomicReference<>();

            scenario.onActivity(activity -> {
                WebView view = new WebView(activity);
                SsoLoginActivity.applyDesktopBrowserProfile(view.getSettings());
                WebSettings settings = view.getSettings();
                builtInZoom.set(settings.getBuiltInZoomControls());
                wideViewport.set(settings.getUseWideViewPort());
                overview.set(settings.getLoadWithOverviewMode());
                jsEnabled.set(settings.getJavaScriptEnabled());
                domStorage.set(settings.getDomStorageEnabled());
                textZoom.set(settings.getTextZoom());
                userAgent.set(settings.getUserAgentString());
                view.destroy();
            });

            assertFalse("移动端捏合缩放应关闭", builtInZoom.get());
            assertTrue("桌面布局视口应开启", wideViewport.get());
            assertTrue("应按桌面宽度缩放", overview.get());
            assertTrue("JavaScript 执行能力必须保留", jsEnabled.get());
            assertTrue("DOM Storage 能力必须保留", domStorage.get());
            assertEquals("不再跟随系统字号缩放页面", 100, textZoom.get());
            assertTrue(userAgent.get(), userAgent.get().contains("Windows NT 10.0"));
            assertFalse(userAgent.get(), userAgent.get().contains("Android"));
            assertFalse(userAgent.get(), userAgent.get().contains("Mobile"));
        }
    }

    @Test
    public void loadsPagesWithDesktopProfileAndRunsJavaScript() throws Exception {
        try (ActivityScenario<MainActivity> scenario = ActivityScenario.launch(MainActivity.class)) {
            AtomicReference<WebView> webView = new AtomicReference<>();
            AtomicReference<String> probe = new AtomicReference<>();
            CountDownLatch firstLoaded = new CountDownLatch(1);
            CountDownLatch secondLoaded = new CountDownLatch(1);
            CountDownLatch probed = new CountDownLatch(1);

            scenario.onActivity(activity -> {
                WebView view = new WebView(activity);
                webView.set(view);
                activity.addContentView(view, new ViewGroup.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
                SsoLoginActivity.applyDesktopBrowserProfile(view.getSettings());
                view.setWebViewClient(new WebViewClient() {
                    @Override
                    public void onPageFinished(WebView target, String url) {
                        if (url.endsWith("/b")) {
                            secondLoaded.countDown();
                            return;
                        }
                        firstLoaded.countDown();
                        target.evaluateJavascript(
                                "(function(){return JSON.stringify({ua:navigator.userAgent,"
                                        + "width:window.innerWidth,value:1+1})})()",
                                value -> {
                                    probe.set(value);
                                    probed.countDown();
                                });
                    }
                });
                view.loadDataWithBaseURL(
                        "https://probe.test/", PAGE_A, "text/html", "utf-8",
                        "https://probe.test/a");
            });

            assertTrue("第一个页面未加载完成", firstLoaded.await(20, TimeUnit.SECONDS));
            assertTrue("页面 JavaScript 未执行", probed.await(20, TimeUnit.SECONDS));
            JSONObject report = new JSONObject(
                    new JSONTokener(probe.get()).nextValue().toString());
            String userAgent = report.getString("ua");
            assertTrue(userAgent, userAgent.contains("Windows NT 10.0"));
            assertFalse(userAgent, userAgent.contains("Android"));
            assertFalse(userAgent, userAgent.contains("Mobile"));
            assertTrue("桌面布局视口宽度应为桌面尺寸，实际 " + report.getInt("width"),
                    report.getInt("width") >= 800);
            assertEquals(2, report.getInt("value"));

            scenario.onActivity(activity -> webView.get().loadDataWithBaseURL(
                    "https://probe.test/b", PAGE_B, "text/html", "utf-8",
                    "https://probe.test/b"));
            assertTrue("第二个页面未加载完成", secondLoaded.await(20, TimeUnit.SECONDS));

            AtomicReference<Boolean> canGoBack = new AtomicReference<>(false);
            AtomicReference<String> secondUrl = new AtomicReference<>("");
            scenario.onActivity(activity -> {
                canGoBack.set(webView.get().canGoBack());
                secondUrl.set(webView.get().getUrl());
            });
            assertTrue("二次加载后应可后退，当前 URL=" + secondUrl.get(), canGoBack.get());
            assertTrue(secondUrl.get().endsWith("/b"));

            scenario.onActivity(activity -> webView.get().goBack());
            String backUrl = secondUrl.get();
            for (int attempt = 0; attempt < 25 && !backUrl.endsWith("/a"); attempt += 1) {
                Thread.sleep(200);
                AtomicReference<String> current = new AtomicReference<>("");
                scenario.onActivity(activity -> current.set(webView.get().getUrl()));
                backUrl = current.get();
            }
            assertTrue("后退后应回到第一个页面，实际 " + backUrl, backUrl.endsWith("/a"));
        }
    }

    @Test
    public void loginFormFocusScriptBringsWideFormIntoView() throws Exception {
        String wideForm =
                "<!doctype html><html><body style='margin:0'>"
                        + "<div style='width:1800px;height:1200px;position:relative'>"
                        // 隐藏的同名输入框必须被跳过，否则 scrollIntoView 会滚到不可见元素
                        + "<input type='hidden' name='yhm' value='x'>"
                        + "<input name='yhm' style='position:absolute;left:1400px;top:120px;"
                        + "width:160px;height:32px'>"
                        + "</div></body></html>";
        try (ActivityScenario<MainActivity> scenario = ActivityScenario.launch(MainActivity.class)) {
            AtomicReference<String> report = new AtomicReference<>();
            CountDownLatch done = new CountDownLatch(1);

            scenario.onActivity(activity -> {
                WebView view = new WebView(activity);
                activity.addContentView(view, new ViewGroup.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
                SsoLoginActivity.applyDesktopBrowserProfile(view.getSettings());
                view.setWebViewClient(new WebViewClient() {
                    @Override
                    public void onPageFinished(WebView target, String url) {
                        target.evaluateJavascript(SsoLoginActivity.FOCUS_LOGIN_FORM_JS, ignored ->
                                target.evaluateJavascript(
                                        "(function(){var e=document.querySelector("
                                                + "'input[name=\"yhm\"]:not([type=\"hidden\"])');"
                                                + "if(!e)return '{}';"
                                                + "var r=e.getBoundingClientRect();"
                                                + "return JSON.stringify({left:r.left,right:r.right,"
                                                + "width:window.innerWidth});})()",
                                        value -> {
                                            report.set(value);
                                            done.countDown();
                                        }));
                    }
                });
                view.loadDataWithBaseURL(
                        "https://probe.test/", wideForm, "text/html", "utf-8", null);
            });

            assertTrue("宽表单页面未完成加载", done.await(20, TimeUnit.SECONDS));
            JSONObject result = new JSONObject(
                    new JSONTokener(report.get()).nextValue().toString());
            assertTrue("登录框左侧应在视口内，实际 " + result.getDouble("left"),
                    result.getDouble("left") >= -0.5);
            assertTrue("登录框右侧不应超出视口，实际 " + result.getDouble("right"),
                    result.getDouble("right") <= result.getDouble("width") + 0.5);
        }
    }
}
