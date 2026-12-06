package com.lzqlove.jiaowu.change;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;

/**
 * 成绩状态判定：与 JS 端 tests/gradeStatus.test.js 共用同一份 fixture。
 * 后台提醒按 Java 的判定推送，界面按 JS 的判定标红，规则漂移会直接表现为
 * 「页面显示及格却收到挂科提醒」，因此这里做跨端对拍。
 */
public class GradeStatusParityTest {

    private static JSONArray fixture() throws Exception {
        InputStream input = GradeStatusParityTest.class.getResourceAsStream("/grade-status.json");
        assertNotNull("缺少共享 fixture：tests/fixtures/grade-status.json", input);
        StringBuilder builder = new StringBuilder();
        try (BufferedReader reader = new BufferedReader(
                new InputStreamReader(input, StandardCharsets.UTF_8))) {
            String line;
            while ((line = reader.readLine()) != null) builder.append(line);
        }
        return new JSONObject(builder.toString()).getJSONArray("cases");
    }

    @Test
    public void matchesSharedFixture() throws Exception {
        JSONArray cases = fixture();
        for (int index = 0; index < cases.length(); index += 1) {
            JSONObject item = cases.getJSONObject(index);
            assertEquals(
                    "score=" + item.getString("score"),
                    item.getString("status"),
                    GradeParser.classify(item.getString("score")));
        }
    }
}
