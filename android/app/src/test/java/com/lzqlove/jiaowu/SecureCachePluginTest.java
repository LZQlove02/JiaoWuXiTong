package com.lzqlove.jiaowu;

import android.content.SharedPreferences;

import org.junit.Test;

import java.lang.reflect.Proxy;
import java.util.HashMap;
import java.util.Map;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

public class SecureCachePluginTest {
    private static final String SNAPSHOT = "jiaowu.zf.snapshot.v1";
    private static final String GRADES = "jiaowu.data.v1.grades";
    private static final String PORTAL = "jiaowu.portal.v1.notices.index";

    @Test
    public void scopedClearKeepsSnapshotAndCommitsBeforeReturning() {
        Map<String, String> disk = seeded();
        SharedPreferences store = preferences(disk, true);
        assertTrue(SecureCachePlugin.clearEntries(store, "jiaowu.data.v1."));
        assertTrue(SecureCachePlugin.clearEntries(store, "jiaowu.portal.v1."));
        assertEquals(1, disk.size());
        assertTrue(disk.containsKey(SNAPSHOT));
        assertTrue(SecureCachePlugin.clearEntries(store, ""));
        assertTrue(disk.isEmpty());
    }

    @Test
    public void failedCommitDoesNotReportSuccess() {
        Map<String, String> disk = seeded();
        assertFalse(SecureCachePlugin.clearEntries(preferences(disk, false), "jiaowu.data.v1."));
        assertTrue(disk.containsKey(GRADES));
    }

    private static Map<String, String> seeded() {
        Map<String, String> disk = new HashMap<>();
        disk.put(SNAPSHOT, "snapshot");
        disk.put(GRADES, "grade");
        disk.put(PORTAL, "notice");
        return disk;
    }

    // JVM 桩仅实现清理所需接口：只有成功 commit 才更新模拟磁盘。
    private static SharedPreferences preferences(Map<String, String> disk, boolean commitOk) {
        ClassLoader loader = SecureCachePluginTest.class.getClassLoader();
        Map<String, String> next = new HashMap<>(disk);
        Object editor = Proxy.newProxyInstance(loader, new Class<?>[]{SharedPreferences.Editor.class},
                (proxy, method, args) -> {
                    switch (method.getName()) {
                        case "clear": next.clear(); return proxy;
                        case "remove": next.remove(args[0]); return proxy;
                        case "commit":
                            if (!commitOk) return false;
                            disk.clear();
                            disk.putAll(next);
                            return true;
                        default: throw new AssertionError(method.getName());
                    }
                });
        return (SharedPreferences) Proxy.newProxyInstance(loader, new Class<?>[]{SharedPreferences.class},
                (proxy, method, args) -> {
                    switch (method.getName()) {
                        case "getAll": return new HashMap<>(disk);
                        case "edit": return editor;
                        default: throw new AssertionError(method.getName());
                    }
                });
    }
}
