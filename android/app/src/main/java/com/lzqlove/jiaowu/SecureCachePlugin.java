package com.lzqlove.jiaowu;

import android.content.Context;
import android.content.SharedPreferences;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * WebView 个人数据缓存的加密落盘层。
 * 课表快照、成绩/消息/通知缓存原本存在 localStorage 里是明文（姓名、班级、成绩都能直接读），
 * 这里改为用 Android Keystore 的 AES-GCM 密钥（LocalCipher）加密后写入应用私有 SharedPreferences。
 *
 * 设计约束：
 * - 只接受字符串键值，单条上限 1 MB、总条数上限 200，避免被当作通用存储滥用；
 * - 加密失败时拒绝写入，绝不降级为明文（LocalCipher.seal 返回 null 即失败）；
 * - 读取失败的条目跳过而不是整批失败，调用方按「无缓存」处理即可。
 */
@CapacitorPlugin(name = "SecureCache")
public class SecureCachePlugin extends Plugin {

    private static final String PREFS = "secure_cache_v1";
    private static final int MAX_KEY_LENGTH = 120;
    private static final int MAX_VALUE_LENGTH = 1024 * 1024;
    private static final int MAX_ENTRIES = 200;

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** 一次性返回全部可解密条目，供 JS 侧建立内存镜像。 */
    @PluginMethod
    public void loadAll(PluginCall call) {
        JSObject entries = new JSObject();
        try {
            Map<String, ?> stored = prefs().getAll();
            for (Map.Entry<String, ?> entry : stored.entrySet()) {
                if (!(entry.getValue() instanceof String)) continue;
                String plain = LocalCipher.open((String) entry.getValue());
                if (plain == null || plain.isEmpty()) continue;
                entries.put(entry.getKey(), plain);
            }
        } catch (RuntimeException error) {
            // 读取失败按空缓存处理：调用方回落到「无离线缓存」，不影响登录
        }
        JSObject result = new JSObject();
        result.put("entries", entries);
        call.resolve(result);
    }

    @PluginMethod
    public void put(PluginCall call) {
        String key = call.getString("key");
        String value = call.getString("value");
        if (key == null || key.isEmpty() || value == null) {
            call.reject("key/value 不能为空");
            return;
        }
        if (key.length() > MAX_KEY_LENGTH) {
            call.reject("缓存键过长");
            return;
        }
        if (value.length() > MAX_VALUE_LENGTH) {
            call.reject("单条缓存过大");
            return;
        }
        try {
            if (prefs().getAll().size() >= MAX_ENTRIES && !prefs().contains(key)) {
                call.reject("缓存条数已达上限");
                return;
            }
        } catch (RuntimeException error) {
            call.reject("缓存存储不可用");
            return;
        }
        String sealed = LocalCipher.seal(value);
        if (sealed == null) {
            // Keystore 不可用时宁可放弃本次写入，也不能退回明文落盘
            call.reject("加密失败，未写入");
            return;
        }
        try {
            if (!prefs().edit().putString(key, sealed).commit()) {
                call.reject("缓存未写入磁盘");
                return;
            }
        } catch (RuntimeException error) {
            call.reject("缓存存储不可用");
            return;
        }
        call.resolve();
    }

    @PluginMethod
    public void remove(PluginCall call) {
        String key = call.getString("key");
        if (key == null || key.isEmpty()) {
            call.reject("key 不能为空");
            return;
        }
        try {
            if (!prefs().edit().remove(key).commit()) {
                call.reject("缓存删除未写入磁盘");
                return;
            }
        } catch (RuntimeException error) {
            call.reject("缓存存储不可用");
            return;
        }
        call.resolve();
    }

    /** 按前缀清理；prefix 为空时清空全部（退出登录场景）。 */
    @PluginMethod
    public void clear(PluginCall call) {
        String prefix = call.getString("prefix", "");
        try {
            if (!clearEntries(prefs(), prefix)) {
                call.reject("缓存清理未写入磁盘");
                return;
            }
        } catch (RuntimeException error) {
            call.reject("缓存存储不可用");
            return;
        }
        call.resolve();
    }

    /** apply() 仅排队写盘；清理操作必须把实际持久化结果交还调用方。 */
    static boolean clearEntries(SharedPreferences store, String prefix) {
        SharedPreferences.Editor editor = store.edit();
        if (prefix == null || prefix.isEmpty()) {
            editor.clear();
        } else {
            for (String key : store.getAll().keySet()) {
                if (key.startsWith(prefix)) editor.remove(key);
            }
        }
        return editor.commit();
    }

    /** 仅返回键名，供 JS 侧做保留期清理（不返回内容，避免批量解密开销）。 */
    @PluginMethod
    public void keys(PluginCall call) {
        String prefix = call.getString("prefix", "");
        List<String> matched = new ArrayList<>();
        try {
            for (String key : prefs().getAll().keySet()) {
                if (prefix == null || prefix.isEmpty() || key.startsWith(prefix)) matched.add(key);
            }
        } catch (RuntimeException error) {
            call.reject("缓存存储不可用");
            return;
        }
        JSObject result = new JSObject();
        result.put("keys", matched);
        call.resolve(result);
    }
}
