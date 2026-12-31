package com.lzqlove.jiaowu;

import android.content.Context;
import android.content.pm.ApplicationInfo;
import android.util.Log;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.lzqlove.jiaowu.keepalive.SessionKeepAliveScheduler;

import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import okhttp3.HttpUrl;
import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;

@CapacitorPlugin(name = "JwxtHttp")
public class JwxtHttpPlugin extends Plugin {

    private static final String USER_AGENT =
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                    + "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

    private static final int MAX_REDIRECTS = 5;
    // OkHttp 的同步 execute 不受异步 Dispatcher 并发上限约束。
    private static final ExecutorService DOWNLOADS = Executors.newFixedThreadPool(3);
    private static final Set<String> ATTACHMENT_EXTENSIONS = new HashSet<>(Arrays.asList(
            "pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx",
            "zip", "rar", "7z", "txt", "jpg", "jpeg", "png"));

    private static final String DEBUG_TAG = "JwxtHttp";
    /** 本机会话存在但 Keystore 暂时无法解密时返回给 JS 的错误码，前端按临时故障处理。 */
    private static final String SESSION_STORE_UNAVAILABLE = "SESSION_STORE_UNAVAILABLE";
    /** debug 日志只保留能定位接口的参数值，其余查询值一律脱敏。 */
    private static final Set<String> SAFE_QUERY_KEYS = new HashSet<>(Arrays.asList(
            "gnmkdm", "doType", "xnm", "xqm", "type", "pageNum", "pageSize"));

    private boolean isDebugBuild() {
        return (getContext().getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
    }

    private static String debugUrl(HttpUrl url) {
        HttpUrl.Builder builder = url.newBuilder();
        for (int i = 0; i < url.querySize(); i++) {
            String name = url.queryParameterName(i);
            if (!SAFE_QUERY_KEYS.contains(name)) {
                builder.setQueryParameter(name, "***");
            }
        }
        return builder.build().toString();
    }

    /**
     * 公开内容客户端：关闭自动重定向，改为逐跳校验，避免被重定向到
     * 非白名单主机或明文 HTTP。
     */
    private final OkHttpClient publicClient = new OkHttpClient.Builder()
            .connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(20, TimeUnit.SECONDS)
            .followRedirects(false)
            .followSslRedirects(false)
            .build();

    /** 登录后的教务业务请求：仅允许 zfjw HTTPS，Cookie 只在内存中维护并加密持久化。 */
    private final OkHttpClient authClient = new OkHttpClient.Builder()
            .connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(20, TimeUnit.SECONDS)
            .followRedirects(false)
            .followSslRedirects(false)
            .build();

    @PluginMethod
    public void get(PluginCall call) {
        String url = call.getString("url");
        if (url == null || url.isEmpty()) {
            call.reject("url is required");
            return;
        }

        Request.Builder builder;
        try {
            builder = new Request.Builder()
                    .url(url)
                    .header("User-Agent", USER_AGENT)
                    .header("Accept", "text/html,application/json;q=0.9,*/*;q=0.8");
        } catch (IllegalArgumentException e) {
            call.reject("url 无效");
            return;
        }

        JSObject headers = call.getObject("headers");
        if (headers != null) {
            Iterator<String> keys = headers.keys();
            while (keys.hasNext()) {
                String key = keys.next();
                String value = headers.getString(key);
                if (value != null) builder.header(key, value);
            }
        }

        final Request request = builder.get().build();

        try {
            HttpPolicy.PUBLIC.check(request.url());
        } catch (IOException e) {
            call.reject(e.getMessage());
            return;
        }

        publicClient.dispatcher().executorService().execute(new Runnable() {
            @Override
            public void run() {
                try (Response response = execute(publicClient, request, HttpPolicy.PUBLIC, null)) {
                    String body = response.body() == null ? "" : response.body().string();
                    JSObject result = new JSObject();
                    result.put("status", response.code());
                    result.put("url", response.request().url().toString());
                    result.put("body", body);
                    call.resolve(result);
                } catch (IOException e) {
                    if (isDebugBuild()) {
                        Log.d(DEBUG_TAG, "失败 GET " + debugUrl(request.url()) + ": " + e.getMessage());
                    }
                    call.reject(e.getMessage() == null ? "network error" : e.getMessage(), e);
                }
            }
        });
    }

    @PluginMethod
    public void download(PluginCall call) {
        String url = call.getString("url");
        String filename = call.getString("filename");
        if (url == null || url.isEmpty() || filename == null
                || !filename.matches("[A-Za-z0-9._-]+")) {
            call.reject("url and a safe filename are required");
            return;
        }

        final Request request;
        try {
            request = new Request.Builder()
                    .url(url)
                    .header("User-Agent", USER_AGENT)
                    .build();
        } catch (IllegalArgumentException e) {
            call.reject("url 无效");
            return;
        }

        try {
            HttpPolicy.PUBLIC.check(request.url());
        } catch (IOException e) {
            call.reject(e.getMessage());
            return;
        }

        final String targetName = filename;
        final long batch = DownloadWriter.PUBLIC.generation();
        DOWNLOADS.execute(new Runnable() {
            @Override
            public void run() {
                try {
                    DownloadWriter.PUBLIC.check(batch);
                    try (Response response = execute(publicClient, request, HttpPolicy.PUBLIC, null)) {
                        if (!response.isSuccessful() || response.body() == null) {
                            call.reject("download failed: " + response.code());
                            return;
                        }
                        File target = new File(getContext().getFilesDir(), targetName);
                        long written = DownloadWriter.PUBLIC.write(batch, target, response.body().byteStream(),
                                response.body().contentLength());
                        JSObject result = new JSObject();
                        result.put("path", target.getAbsolutePath());
                        result.put("bytes", written);
                        call.resolve(result);
                    }
                } catch (IOException e) {
                    if (isDebugBuild()) {
                        Log.d(DEBUG_TAG, "失败 DOWNLOAD " + debugUrl(request.url()) + ": " + e.getMessage());
                    }
                    call.reject(e.getMessage() == null ? "download failed" : e.getMessage(), e);
                }
            }
        });
    }

    /**
     * 带登录态下载通知附件/正文图片。只允许 zfjw HTTPS，文件存到私有 cache，
     * 限制 20 MB 与扩展名白名单，避免把任意 URL 变成文件写入接口。
     */
    @PluginMethod
    public void authDownload(PluginCall call) {
        String url = call.getString("url");
        String rawName = call.getString("filename");
        String filename = safeFileName(rawName);
        if (url == null || url.isEmpty() || !isAllowedAttachment(filename)) {
            call.reject("附件地址或文件名不合法");
            return;
        }

        final long batch = DownloadWriter.ATTACHMENTS.generation();
        final long epoch = AuthCookieStore.generation();
        final String cookie = AuthCookieStore.load(getContext());
        if (cookie == null || cookie.isEmpty()) {
            call.reject(AuthCookieStore.hasStoredCookie(getContext()) ? SESSION_STORE_UNAVAILABLE : "尚未登录");
            return;
        }
        final Request request;
        try {
            Request.Builder builder = new Request.Builder()
                    .url(url)
                    .header("User-Agent", USER_AGENT)
                    .header("Accept", "*/*")
                    .header("Cookie", cookie);
            request = builder.get().build();
        } catch (IllegalArgumentException e) {
            call.reject("url 无效");
            return;
        }

        try {
            HttpPolicy.AUTH.check(request.url());
        } catch (IOException e) {
            call.reject(e.getMessage());
            return;
        }

        final String targetName = filename;
        final HttpExecutor.CookieHandler cookies = cookieHandler(getContext(), epoch, null);
        DOWNLOADS.execute(new Runnable() {
            @Override
            public void run() {
                try {
                    DownloadWriter.ATTACHMENTS.check(batch);
                    try (Response response = execute(authClient, request, HttpPolicy.AUTH, cookies)) {
                        if (!response.isSuccessful() || response.body() == null) {
                            call.reject("下载失败：" + response.code());
                            return;
                        }
                        String contentType = response.header("Content-Type");
                        if (contentType != null
                                && contentType.toLowerCase(Locale.US).contains("text/html")) {
                            call.reject("返回的是登录页或错误页，不是文件");
                            return;
                        }
                        File dir = new File(getContext().getCacheDir(), "attachments");
                        File target = new File(dir, hashOf(request.url().toString()) + "_" + targetName);
                        long written = DownloadWriter.ATTACHMENTS.write(batch, target,
                                response.body().byteStream(), response.body().contentLength());
                        JSObject result = new JSObject();
                        result.put("path", target.getAbsolutePath());
                        result.put("name", targetName);
                        result.put("bytes", written);
                        call.resolve(result);
                    }
                } catch (IOException e) {
                    call.reject(e.getMessage() == null ? "下载失败" : e.getMessage(), e);
                }
            }
        });
    }

    /** 清除通知附件缓存；不影响登录态与其它数据。 */
    @PluginMethod
    public void clearAuthDownloads(PluginCall call) {
        File dir = new File(getContext().getCacheDir(), "attachments");
        if (DownloadWriter.ATTACHMENTS.clear(dir)) call.resolve();
        else call.reject("附件缓存清理失败");
    }

    /** 清除校历与办事指南图片缓存（公开下载统一落在 files 目录）。 */
    @PluginMethod
    public void clearPublicDownloads(PluginCall call) {
        if (DownloadWriter.PUBLIC.clear(getContext().getFilesDir())) call.resolve();
        else call.reject("公开下载缓存清理失败");
    }

    private static String safeFileName(String input) {
        String name = input == null ? "" : input.trim();
        name = name.replaceAll("[\\\\/:*?\"<>|\\r\\n]", "_");
        name = name.replaceAll("[^\\p{L}\\p{N}._-]", "_");
        name = name.replaceAll("_+", "_");
        if (name.length() > 80) {
            int dot = name.lastIndexOf('.');
            String ext = dot >= 0 && name.length() - dot <= 8 ? name.substring(dot) : "";
            String base = dot >= 0 ? name.substring(0, dot) : name;
            name = base.substring(0, Math.min(base.length(), 80 - ext.length())) + ext;
        }
        return name.isEmpty() ? "attachment" : name;
    }

    private static boolean isAllowedAttachment(String filename) {
        int dot = filename.lastIndexOf('.');
        if (dot < 0) return false;
        String ext = filename.substring(dot + 1).toLowerCase(Locale.US);
        return ATTACHMENT_EXTENSIONS.contains(ext);
    }

    private static String hashOf(String value) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] bytes = digest.digest(value.getBytes(StandardCharsets.UTF_8));
            StringBuilder builder = new StringBuilder();
            for (int i = 0; i < 8; i += 1) builder.append(String.format(Locale.US, "%02x", bytes[i]));
            return builder.toString();
        } catch (NoSuchAlgorithmException error) {
            return String.valueOf(value.hashCode());
        }
    }

    @PluginMethod
    public void fileExists(PluginCall call) {
        String path = call.getString("path");
        if (path == null || path.isEmpty()) {
            call.reject("path is required");
            return;
        }
        final File file;
        try {
            file = new File(path).getCanonicalFile();
        } catch (IOException e) {
            call.reject("path 无效");
            return;
        }
        // 只允许查询应用私有 files / cache 目录，避免被当作任意路径探测接口
        if (!isInsidePrivateDir(file)) {
            call.reject("path 超出应用私有目录");
            return;
        }
        JSObject result = new JSObject();
        result.put("exists", file.isFile() && file.length() > 0);
        call.resolve(result);
    }

    private boolean isInsidePrivateDir(File file) {
        try {
            File files = getContext().getFilesDir().getCanonicalFile();
            File cache = getContext().getCacheDir().getCanonicalFile();
            String path = file.getCanonicalPath();
            return path.startsWith(files.getPath() + File.separator)
                    || path.startsWith(cache.getPath() + File.separator);
        } catch (IOException error) {
            return false;
        }
    }

    /** 供前端判断是否 debug 构建，仅在 debug 包中开启接口探测。 */
    @PluginMethod
    public void isDebugBuild(PluginCall call) {
        JSObject result = new JSObject();
        result.put("debug", isDebugBuild());
        call.resolve(result);
    }

    @PluginMethod
    public void setAuthCookies(PluginCall call) {
        String cookie = call.getString("cookie");
        String value = cookie == null ? "" : cookie;
        JSObject result = new JSObject();
        if (!value.isEmpty()) {
            synchronized (AuthCookieStore.class) {
                if (!AuthCookieStore.acceptsVerification(value)) {
                    call.reject("登录校验已失效，请重试");
                    return;
                }
                AuthCookieStore.invalidate();
                // 在写入新凭据前确认旧票据已删除，避免进程中断后错配。
                if (!SsoTicketStore.clear(getContext())) {
                    call.reject("旧登录票据清除失败，请重试");
                    return;
                }
                String binding = AuthCookieStore.saveVerified(getContext(), value);
                if (binding == null) {
                    // 不能假装成功：会话没落盘时，前端会认为已登录，冷启动却又掉回登录页
                    call.reject("登录会话加密或保存失败，请重试");
                    return;
                }
                result.put("binding", binding);
                SsoLoginPlugin.onVerifiedLogin(getContext());
                SessionKeepAliveScheduler.resumeIfEnabled(getContext());
            }
        } else {
            call.reject("登录凭据为空");
            return;
        }
        call.resolve(result);
    }

    @PluginMethod
    public void loadAuthCookies(PluginCall call) {
        JSObject result = new JSObject();
        synchronized (AuthCookieStore.class) {
            String cookie = AuthCookieStore.load(getContext());
            boolean restored = cookie != null && !cookie.isEmpty();
            // 有持久化会话但解密暂不可用：先区分 pending，再按相同标记判断能否展示快照。
            result.put("restored", restored);
            result.put("pending", !restored && AuthCookieStore.hasStoredCookie(getContext()));
            result.put("binding", AuthCookieStore.snapshotBinding(getContext()));
        }
        call.resolve(result);
    }

    @PluginMethod
    public void clearAuthCookies(PluginCall call) {
        boolean cleared;
        synchronized (AuthCookieStore.class) {
            cleared = AuthCookieStore.clear(getContext());
            SessionKeepAliveScheduler.cancel(getContext());
        }
        if (cleared) call.resolve();
        else call.reject("登录凭据未能完全清除，请重试");
    }

    /**
     * 登录后的业务请求。只允许 zfjw HTTPS，Cookie 使用本地加密存储中的最新会话。
     */
    @PluginMethod
    public void authGet(PluginCall call) {
        String url = call.getString("url");
        if (url == null || url.isEmpty()) {
            call.reject("url is required");
            return;
        }
        final long epoch = AuthCookieStore.generation();
        final String verification = call.getString("verificationCookie");
        String cookie = verification != null ? verification : AuthCookieStore.load(getContext());
        if (verification != null && verification.trim().isEmpty()) {
            call.reject("校验凭据为空");
            return;
        }
        // 本机存有会话但解密失败（Keystore 尚未就绪）时不能发无 Cookie 请求：
        // 服务端会跳转登录页，前端将误判会话失效并永久清空本地 Cookie。
        if ((cookie == null || cookie.isEmpty()) && AuthCookieStore.hasStoredCookie(getContext())) {
            call.reject(SESSION_STORE_UNAVAILABLE);
            return;
        }

        final Request request;
        try {
            Request.Builder builder = new Request.Builder()
                    .url(url)
                    .header("User-Agent", USER_AGENT)
                    .header("Accept", "application/json,text/html;q=0.9,*/*;q=0.8");
            if (cookie != null && !cookie.isEmpty()) {
                builder.header("Cookie", cookie);
            }
            request = builder.get().build();
        } catch (IllegalArgumentException e) {
            call.reject("url 无效");
            return;
        }

        try {
            HttpPolicy.AUTH.check(request.url());
            if (verification != null && !"/kbcx/xskbcx_cxXsKb.html".equals(request.url().encodedPath())) {
                throw new IOException("临时凭据仅可用于校验学号");
            }
        } catch (IOException e) {
            call.reject(e.getMessage());
            return;
        }

        final HttpExecutor.CookieHandler cookies = cookieHandler(getContext(), epoch, verification);
        authClient.dispatcher().executorService().execute(new Runnable() {
            @Override
            public void run() {
                try (Response response = execute(authClient, request, HttpPolicy.AUTH, cookies)) {
                    String body = response.body() == null ? "" : response.body().string();
                    JSObject result = new JSObject();
                    result.put("status", response.code());
                    result.put("url", response.request().url().toString());
                    result.put("body", body);
                    requireCurrent(epoch);
                    if (verification != null) {
                        String candidate = cookies.header();
                        if (response.code() == 200 && !AuthCookieStore.stageVerification(epoch, candidate)) {
                            throw new IOException("登录校验已失效");
                        }
                        result.put("verificationCookie", candidate);
                    }
                    call.resolve(result);
                } catch (IOException e) {
                    if (isDebugBuild()) {
                        Log.d(DEBUG_TAG, "失败 GET " + debugUrl(request.url()) + ": " + e.getMessage());
                    }
                    call.reject(e.getMessage() == null ? "network error" : e.getMessage(), e);
                }
            }
        });
    }

    @PluginMethod
    public void authPost(PluginCall call) {
        String url = call.getString("url");
        String body = call.getString("body");
        if (url == null || url.isEmpty()) {
            call.reject("url is required");
            return;
        }

        RequestBody requestBody = RequestBody.create(
                body == null ? "" : body,
                MediaType.parse("application/x-www-form-urlencoded; charset=UTF-8"));
        final long epoch = AuthCookieStore.generation();
        String cookie = AuthCookieStore.load(getContext());
        // 同 authGet：解密失败时不能发无 Cookie 请求，避免误判会话失效
        if ((cookie == null || cookie.isEmpty()) && AuthCookieStore.hasStoredCookie(getContext())) {
            call.reject(SESSION_STORE_UNAVAILABLE);
            return;
        }
        final Request request;
        try {
            Request.Builder builder = new Request.Builder()
                    .url(url)
                    .post(requestBody)
                    .header("User-Agent", USER_AGENT)
                    .header("Accept", "application/json,text/html;q=0.9,*/*;q=0.8")
                    .header("X-Requested-With", "XMLHttpRequest");
            if (cookie != null && !cookie.isEmpty()) {
                builder.header("Cookie", cookie);
            }
            request = builder.build();
        } catch (IllegalArgumentException e) {
            call.reject("url 无效");
            return;
        }

        try {
            HttpPolicy.AUTH.check(request.url());
        } catch (IOException e) {
            call.reject(e.getMessage());
            return;
        }

        final HttpExecutor.CookieHandler cookies = cookieHandler(getContext(), epoch, null);
        authClient.dispatcher().executorService().execute(new Runnable() {
            @Override
            public void run() {
                try (Response response = execute(authClient, request, HttpPolicy.AUTH, cookies)) {
                    String responseBody = response.body() == null ? "" : response.body().string();
                    JSObject result = new JSObject();
                    result.put("status", response.code());
                    result.put("url", response.request().url().toString());
                    result.put("body", responseBody);
                    requireCurrent(epoch);
                    call.resolve(result);
                } catch (IOException e) {
                    if (isDebugBuild()) {
                        Log.d(DEBUG_TAG, "失败 POST " + debugUrl(request.url()) + ": " + e.getMessage());
                    }
                    call.reject(e.getMessage() == null ? "network error" : e.getMessage(), e);
                }
            }
        });
    }

    /**
     * 手动跟随重定向：每一跳都校验协议、端口与允许主机，超过上限直接失败，
     * 不把请求转发到非白名单目标。公开请求不使用 CookieHandler。
     * 具体循环在 {@link HttpExecutor} 中，与更新检查共用。
     */
    private Response execute(OkHttpClient client, Request request, HttpPolicy policy,
                             HttpExecutor.CookieHandler cookies) throws IOException {
        if (cookies != null) cookies.header(); // 队列中的请求也可能已跨过登出。
        return HttpExecutor.execute(client, request, policy, MAX_REDIRECTS,
                cookies, observer(), cookies != null);
    }

    private static void requireCurrent(long epoch) throws IOException {
        if (epoch != AuthCookieStore.generation()) throw new IOException("登录会话已切换");
    }

    static HttpExecutor.CookieHandler cookieHandler(Context context, long epoch, String verification) {
        return new HttpExecutor.CookieHandler() {
            // 验证请求的 Set-Cookie 只沿本次重定向链传递，不接触持久会话。
            private String temporary = verification;

            @Override
            public String header() throws IOException {
                synchronized (AuthCookieStore.class) {
                    requireCurrent(epoch);
                    if (temporary != null && temporary.isEmpty()) throw new IOException("校验凭据已失效");
                    return temporary != null ? temporary : AuthCookieStore.load(context);
                }
            }

            @Override
            public void onResponseHeaders(List<String> setCookies) {
                if (temporary != null) temporary = AuthCookieStore.merge(temporary, setCookies);
                else AuthCookieStore.mergeSetCookies(context, epoch, setCookies);
            }
        };
    }

    /** debug 包才打的请求日志，查询值按白名单脱敏。 */
    private HttpExecutor.Observer observer() {
        if (!isDebugBuild()) return null;
        return new HttpExecutor.Observer() {
            @Override
            public void onRequest(Request request) {
                Log.d(DEBUG_TAG, "请求 " + request.method() + " " + debugUrl(request.url()));
            }

            @Override
            public void onResponse(Response response) {
                Log.d(DEBUG_TAG, "响应 " + response.code() + " " + response.request().method() + " "
                        + debugUrl(response.request().url())
                        + " [" + response.header("Content-Type") + "]");
            }

            @Override
            public void onRedirect(int code, HttpUrl next) {
                Log.d(DEBUG_TAG, "重定向 " + code + " -> " + debugUrl(next));
            }
        };
    }
}
