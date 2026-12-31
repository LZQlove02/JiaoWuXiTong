package com.lzqlove.jiaowu.change;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * kbList → 规范化会话。规则必须与 src/api/zf.js 的 mapSchedule / parseWeeks /
 * parseSections / cleanRoom 完全一致，否则课表显示与变更判定会对不上。
 */
public final class ScheduleParser {

    private static final Pattern WEEK_PART = Pattern.compile("[,，、;；\n]+");
    private static final Pattern WEEK_RANGE = Pattern.compile("(\\d+)(?:\\s*[-~至－～—–]\\s*(\\d+))?");
    private static final Pattern SECTION_RANGE = Pattern.compile("(\\d+)\\s*[-~至]\\s*(\\d+)");
    private static final Pattern SECTION_SINGLE = Pattern.compile("(\\d+)");
    private static final Pattern ROOM_COUNT = Pattern.compile("\\(\\d+\\s*人\\)");

    private ScheduleParser() {
    }

    public static List<ScheduleSession> parse(String body) throws JSONException {
        JSONObject root = new JSONObject(body);
        return parse(root);
    }

    public static List<ScheduleSession> parse(JSONObject root) throws JSONException {
        List<ScheduleSession> sessions = new ArrayList<>();
        if (root == null) return sessions;
        JSONArray list = root.optJSONArray("kbList");
        if (list == null) return sessions;

        Map<String, String> names = new HashMap<>();
        Set<String> seen = new HashSet<>();
        for (int i = 0; i < list.length(); i += 1) {
            JSONObject item = list.optJSONObject(i);
            if (item == null) continue;
            String code = text(item, "kch");
            // 课程名可能缺失或只有空白（排课占位、字段缺失）。此时回退课程代码，
            // 而不是整节丢弃：丢一节的表现是「课表少一节课」，比显示课程代码更难发现。
            // 规则与 src/api/zf.js 的 mapSchedule 保持一致，否则两端课表会对不上。
            String name = text(item, "kcmc").replace('\u3000', ' ').trim();
            String courseId = !code.isEmpty() ? code : name;
            if (courseId.isEmpty()) continue;
            String displayName = name.isEmpty() ? code : name;
            if (!names.containsKey(courseId)) names.put(courseId, displayName);

            int weekday = intValue(text(item, "xqj"), 1);
            if (weekday < 1) weekday = 1;
            String sectionText = text(item, "jcs");
            if (sectionText.isEmpty()) sectionText = text(item, "jc");
            int[] sections = parseSections(sectionText);
            int[] weeks = parseWeeks(text(item, "zcd"));
            String room = cleanRoom(text(item, "cdmc"));

            ScheduleSession session = new ScheduleSession(
                    courseId, displayName, weekday, sections[0], sections[1], weeks, room);
            if (!seen.add(session.dedupeKey())) continue;
            sessions.add(session);
        }

        // 与 JS 一致：同一门课的课名取第一次出现的值
        List<ScheduleSession> normalized = new ArrayList<>(sessions.size());
        for (ScheduleSession session : sessions) {
            normalized.add(new ScheduleSession(
                    session.courseId,
                    names.containsKey(session.courseId)
                            ? names.get(session.courseId)
                            : session.courseName,
                    session.weekday,
                    session.startSection,
                    session.endSection,
                    session.weeks,
                    session.room));
        }
        return normalized;
    }

    private static String text(JSONObject json, String key) {
        Object value = json.opt(key);
        if (value == null || value == JSONObject.NULL) return "";
        return String.valueOf(value).trim();
    }

    private static int intValue(String text, int fallback) {
        if (text == null || text.isEmpty()) return fallback;
        try {
            return (int) Double.parseDouble(text);
        } catch (NumberFormatException error) {
            return fallback;
        }
    }

    static int[] parseSections(String text) {
        String value = text == null ? "" : text;
        Matcher range = SECTION_RANGE.matcher(value);
        if (range.find()) {
            return new int[]{Integer.parseInt(range.group(1)), Integer.parseInt(range.group(2))};
        }
        Matcher single = SECTION_SINGLE.matcher(value);
        if (single.find()) {
            int section = Integer.parseInt(single.group(1));
            return new int[]{section, section};
        }
        return new int[]{1, 1};
    }

    static int[] parseWeeks(String text) {
        String value = text == null ? "" : text;
        TreeSet<Integer> weeks = new TreeSet<>();
        // 枚举可共用末尾的「周」，单双周标记只作用于当前片段。
        boolean hasRange = false;
        for (String part : WEEK_PART.split(value)) {
            Matcher range = WEEK_RANGE.matcher(part);
            while (range.find()) {
                int start = intValue(range.group(1), 0);
                int end = range.group(2) == null ? start : intValue(range.group(2), 0);
                if (start < 1 || end < start || end > 99) continue;
                hasRange = true;
                addWeekRange(weeks, start, end, part);
            }
        }
        // 缺少周次时补 1–20 周；明确标注后过滤为空的情况不补。
        if (!hasRange) addWeekRange(weeks, 1, 20, value);
        int[] array = new int[weeks.size()];
        int i = 0;
        for (int week : weeks) array[i++] = week;
        return array;
    }

    private static void addWeekRange(Set<Integer> weeks, int start, int end, String part) {
        boolean odd = part.contains("单");
        boolean even = part.contains("双");
        for (int week = start; week <= end; week += 1) {
            if (odd && !even && week % 2 == 0) continue;
            if (even && !odd && week % 2 == 1) continue;
            weeks.add(week);
        }
    }

    static String cleanRoom(String value) {
        return ROOM_COUNT.matcher(value == null ? "" : value).replaceAll("").trim();
    }
}
