package com.lzqlove.jiaowu;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.util.Log;

import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * 使用 Android Keystore 中的 AES-GCM 密钥加密保存登录 Cookie。
 * 不保存密码，不保存明文 Cookie。
 *
 * 进程内缓存一份解密后的值，前台请求插件与后台保活共用，
 * 避免后台更新 Cookie 后前台仍在使用旧的会话标识。
 */
public final class AuthCookieStore {

    private static final String PREFS = "auth_session";
    private static final String KEY = "cookie";
    private static final String BINDING = "snapshot_binding";
    private static final String ALIAS = "jwxt_auth_cookie_key";
    private static final int IV_LENGTH = 12;
    private static final String TAG = "AuthCookieStore";

    private static String cached;
    private static boolean loaded;

    // 清理、登录提交与异步写回共用类锁。正常的 Set-Cookie 轮换不改变账号版本。
    private static long generation;
    private static long keepAliveGeneration;
    private static String pendingVerification;

    // 仅暂存课表校验链最终的 Cookie。JS 校验学号后才能提交，跨登录/登出即作废。
    static synchronized boolean stageVerification(long expected, String value) {
        if (expected != generation || value == null || value.isEmpty()) return false;
        pendingVerification = value;
        return true;
    }

    static synchronized boolean acceptsVerification(String value) {
        return pendingVerification != null && pendingVerification.equals(value);
    }

    public static synchronized long generation() {
        return generation;
    }

    public static synchronized long keepAliveGeneration() {
        return keepAliveGeneration;
    }

    static synchronized void invalidate() {
        DownloadWriter.ATTACHMENTS.invalidate();
        pendingVerification = null;
        generation++;
        invalidateKeepAlive();
    }

    static synchronized void invalidateKeepAlive() {
        keepAliveGeneration++;
    }

    private AuthCookieStore() {
    }

    /**
     * 加密保存登录 Cookie。
     * 返回 false 表示加密或落盘失败（多为 Keystore 不可用）：调用方必须把失败上报给界面，
     * 否则前端会以为登录成功，下次冷启动却直接掉回登录页，用户完全无从判断。
     */
    private static synchronized boolean save(Context context, String value, String binding) {
        if (value == null) return false;
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, getKey());
            byte[] iv = cipher.getIV();
            byte[] encrypted = cipher.doFinal(value.getBytes(StandardCharsets.UTF_8));
            byte[] combined = new byte[iv.length + encrypted.length];
            System.arraycopy(iv, 0, combined, 0, iv.length);
            System.arraycopy(encrypted, 0, combined, iv.length, encrypted.length);
            SharedPreferences.Editor editor = prefs(context).edit()
                    .putString(KEY, Base64.encodeToString(combined, Base64.NO_WRAP));
            if (binding != null) editor.putString(BINDING, binding);
            if (!editor.commit()) {
                // commit 失败也可能更新了 SharedPreferences 的内存值，不能再读出未提交的凭据。
                loaded = true;
                return false;
            }
            cached = value;
            loaded = true;
            Log.i(TAG, "save ok, length=" + value.length());
            return true;
        } catch (Exception error) {
            Log.e(TAG, "save failed: " + error.getClass().getSimpleName()
                    + " " + error.getMessage());
            return false;
        }
    }

    // 新登录与绑定标记一次提交；服务端常规轮换只更新凭据，不改标记。
    static synchronized String saveVerified(Context context, String value) {
        String binding = UUID.randomUUID().toString();
        return save(context, value, binding) ? binding : null;
    }

    static synchronized String snapshotBinding(Context context) {
        SharedPreferences storage = prefs(context);
        if (!storage.contains(KEY)) return "";
        String binding = storage.getString(BINDING, "");
        if (binding != null && !binding.isEmpty()) return binding;
        // 旧版本只给凭据分配新标记；旧快照必须联网校验学号后才能得到同一标记。
        String migrated = UUID.randomUUID().toString();
        return storage.edit().putString(BINDING, migrated).commit() ? migrated : "";
    }

    public static synchronized String load(Context context) {
        if (loaded) return cached;
        try {
            String stored = prefs(context).getString(KEY, null);
            if (stored == null) {
                Log.i(TAG, "load: no stored cookie");
                cached = null;
                loaded = true;
                return null;
            }
            byte[] combined = Base64.decode(stored, Base64.NO_WRAP);
            if (combined.length <= IV_LENGTH) {
                Log.w(TAG, "load: stored cookie too short (" + combined.length + " bytes)");
                cached = null;
                loaded = true;
                return null;
            }
            // 小米等 ROM 在闹钟唤醒进程时 Keystore 服务可能尚未就绪，
            // 首次解密偶发失败时短暂等待后重试一次，避免把临时故障当成无会话。
            String decrypted = decryptWithRetry(combined);
            if (decrypted == null) {
                // 仍失败：不写入缓存，下一次调用重试；调用方需用 hasStoredCookie 判断是否真无会话
                return null;
            }
            cached = decrypted;
            loaded = true;
            Log.i(TAG, "load ok, length=" + decrypted.length());
            return cached;
        } catch (Exception error) {
            Log.e(TAG, "load failed: " + error.getClass().getSimpleName()
                    + " " + error.getMessage());
            return null;
        }
    }

    private static String decryptWithRetry(byte[] combined) {
        for (int attempt = 0; attempt < 2; attempt += 1) {
            try {
                byte[] iv = new byte[IV_LENGTH];
                System.arraycopy(combined, 0, iv, 0, IV_LENGTH);
                byte[] encrypted = new byte[combined.length - IV_LENGTH];
                System.arraycopy(combined, IV_LENGTH, encrypted, 0, encrypted.length);
                Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                cipher.init(Cipher.DECRYPT_MODE, getKey(), new GCMParameterSpec(128, iv));
                return new String(cipher.doFinal(encrypted), StandardCharsets.UTF_8);
            } catch (Exception error) {
                Log.w(TAG, "decrypt attempt " + (attempt + 1) + " failed: "
                        + error.getClass().getSimpleName() + " " + error.getMessage());
                if (attempt == 0) {
                    try {
                        Thread.sleep(300);
                    } catch (InterruptedException interrupted) {
                        Thread.currentThread().interrupt();
                        return null;
                    }
                }
            }
        }
        Log.e(TAG, "decrypt failed after 2 attempts");
        return null;
    }

    /**
     * 不解密，只判断是否存过 Cookie。用于区分「本机确实没有会话」和
     * 「Keystore 临时不可用导致解密失败」两种 null，避免后者误取消后台保活闹钟。
     */
    public static synchronized boolean hasStoredCookie(Context context) {
        return prefs(context).contains(KEY);
    }

    static synchronized boolean clear(Context context) {
        invalidate();
        cached = null;
        loaded = true;
        // 两项清理都要执行，任一未落盘都必须报告失败，以便首次启动时重试。
        boolean ticketCleared = SsoTicketStore.clear(context);
        try {
            boolean cookieCleared = prefs(context).edit().remove(KEY).remove(BINDING).commit();
            return cookieCleared && ticketCleared;
        } catch (RuntimeException error) {
            return false;
        }
    }

    /**
     * 把响应的 Set-Cookie 合并进本地会话：只保留 name=value，值为空视为删除。
     * 前后台共用同一份缓存，服务端轮换会话标识后不会继续使用旧值。
     */
    public static synchronized boolean mergeSetCookies(Context context, long expected, List<String> setCookies) {
        if (generation != expected || setCookies == null || setCookies.isEmpty()) return false;
        String current = load(context);
        // 已清理或暂时不能解密的会话都不能仅凭响应头重建。
        if (current == null || current.isEmpty()) return false;
        String merged = merge(current, setCookies);
        return current.equals(merged) || save(context, merged, null);
    }

    static String merge(String current, List<String> setCookies) {
        Map<String, String> jar = new LinkedHashMap<>();
        putCookiePairs(jar, current);
        boolean changed = false;
        for (String header : setCookies) {
            String pair = header.split(";", 2)[0].trim();
            int index = pair.indexOf('=');
            if (index <= 0) continue;
            String name = pair.substring(0, index).trim();
            String value = pair.substring(index + 1).trim();
            if (name.isEmpty()) continue;
            if (value.isEmpty()) {
                if (jar.remove(name) != null) changed = true;
            } else if (!value.equals(jar.put(name, value))) {
                changed = true;
            }
        }
        if (!changed) return current;
        StringBuilder builder = new StringBuilder();
        for (Map.Entry<String, String> entry : jar.entrySet()) {
            if (builder.length() > 0) builder.append("; ");
            builder.append(entry.getKey()).append('=').append(entry.getValue());
        }
        return builder.toString();
    }

    private static void putCookiePairs(Map<String, String> target, String header) {
        if (header == null || header.isEmpty()) return;
        for (String part : header.split(";")) {
            String pair = part.trim();
            int index = pair.indexOf('=');
            if (index <= 0) continue;
            target.put(pair.substring(0, index).trim(), pair.substring(index + 1).trim());
        }
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static SecretKey getKey() throws Exception {
        KeyStore keyStore = KeyStore.getInstance("AndroidKeyStore");
        keyStore.load(null);
        if (keyStore.containsAlias(ALIAS)) {
            SecretKey key = (SecretKey) keyStore.getKey(ALIAS, null);
            if (key == null) Log.w(TAG, "getKey: alias exists but key is null");
            return key;
        }
        Log.i(TAG, "getKey: generating new key");
        KeyGenerator generator = KeyGenerator.getInstance(
                KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(
                ALIAS,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .build());
        SecretKey key = generator.generateKey();
        Log.i(TAG, "getKey: new key generated");
        return key;
    }
}
