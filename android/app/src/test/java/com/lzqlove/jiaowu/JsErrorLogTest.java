package com.lzqlove.jiaowu;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/** 前端错误摘要的脱敏与截断规则。 */
public class JsErrorLogTest {

    @Test
    public void stripsUrlQueryAndFragment() {
        String text = JsErrorLog.sanitize(
                "Error at https://example.com/path?token=secret#frag\nnext line");
        assertTrue(text.contains("https://example.com/path"));
        assertFalse(text.contains("token=secret"));
        assertFalse(text.contains("#frag"));
        assertTrue(text.contains("next line"));
    }

    @Test
    public void removesControlCharacters() {
        assertEquals("ab", JsErrorLog.sanitize("a\u0000b\u0007"));
        assertEquals("", JsErrorLog.sanitize(null));
    }

    @Test
    public void summaryIsTruncated() {
        StringBuilder raw = new StringBuilder();
        for (int index = 0; index < JsErrorLog.MAX_SUMMARY_CHARS + 100; index += 1) {
            raw.append('x');
        }
        String summary = JsErrorLog.summarize(raw.toString());
        assertTrue(summary.length() <= JsErrorLog.MAX_SUMMARY_CHARS + 2);
        assertTrue(summary.endsWith("…"));
    }
}
