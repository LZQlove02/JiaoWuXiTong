package com.lzqlove.jiaowu.widget;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import android.content.SharedPreferences;

import org.junit.Test;

import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

public class WidgetStoreTest {
    // 用接口替身模拟 Keystore 不可用和磁盘提交失败，无需连接设备。
    private static SharedPreferences prefs(List<String> edits, boolean putOk, boolean removeOk) {
        ClassLoader loader = WidgetStoreTest.class.getClassLoader();
        SharedPreferences.Editor editor = (SharedPreferences.Editor) Proxy.newProxyInstance(
            loader, new Class<?>[] { SharedPreferences.Editor.class }, (proxy, method, args) -> {
                if ("commit".equals(method.getName())) {
                    return "remove".equals(edits.get(edits.size() - 1)) ? removeOk : putOk;
                }
                assertEquals("payload", args[0]);
                edits.add(method.getName());
                return proxy;
            });
        return (SharedPreferences) Proxy.newProxyInstance(loader,
            new Class<?>[] { SharedPreferences.class }, (proxy, method, args) -> editor);
    }

    @Test
    public void clearRemovesOldPayloadWhenEncryptionOrCommitFails() {
        List<String> edits = new ArrayList<>();
        assertTrue(WidgetStore.saveLoggedOut(prefs(edits, true, true), null));
        assertEquals(Arrays.asList("remove"), edits);
        edits.clear();
        assertTrue(WidgetStore.saveLoggedOut(prefs(edits, false, true), "sealed"));
        assertEquals(Arrays.asList("putString", "remove"), edits);
        edits.clear();
        assertFalse(WidgetStore.saveLoggedOut(prefs(edits, false, false), "sealed"));
        assertEquals(Arrays.asList("putString", "remove"), edits);
    }
}
