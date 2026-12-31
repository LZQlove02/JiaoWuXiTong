package com.lzqlove.jiaowu.change;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/**
 * 基线决策的纯逻辑测试：Service 里最容易出错的分支在这里覆盖，
 * 不需要 Android Context。
 */
public class ScheduleChangeServiceTest {

    private static ScheduleChangeStore.Baseline baseline(String term, String owner, int sessions) {
        ScheduleChangeStore.Baseline value = new ScheduleChangeStore.Baseline();
        value.term = new TermInfo("2026", term, "2026-08-31");
        value.studentId = owner;
        for (int i = 0; i < sessions; i += 1) {
            value.sessions.add(new ScheduleSession(
                    "C" + i, "课程" + i, 1, 1, 2, new int[]{1, 2, 3}, "A101"));
        }
        value.sectionTimes = ScheduleChangeStore.defaultSectionTimes();
        return value;
    }

    @Test
    public void onlyMatchingOwnerCanReadHistory() {
        ScheduleChangeStore.Baseline current = baseline("3", "A", 1);
        assertTrue(ScheduleChangeService.belongsTo(current, "A"));
        assertFalse(ScheduleChangeService.belongsTo(current, "B"));
        assertFalse(ScheduleChangeService.belongsTo(null, "A"));
        assertFalse(ScheduleChangeService.belongsTo(current, null));
        assertFalse(ScheduleChangeService.belongsTo(baseline("3", "", 1), ""));
    }

    @Test
    public void requestCannotCommitAfterLogoutSwitchOrDisable() {
        ScheduleChangeStore.Baseline start = baseline("3", "A", 1);
        start.savedAt = "old";
        BackgroundCheckPolicy.Check check = new BackgroundCheckPolicy.Check(start, 7, 2);
        assertTrue(check.matches(start, 7, 2, true, true));
        assertFalse(check.matches(null, 7, 2, true, true));
        assertFalse(check.matches(start, 8, 2, true, false));
        assertFalse(check.matches(start, 7, 2, false, false));
        assertFalse(check.matches(start, 7, 3, true, false));
        assertFalse(check.matches(baseline("3", "B", 1), 7, 2, true, false));
        assertFalse(check.matches(baseline("12", "A", 1), 7, 2, true, false));
        ScheduleChangeStore.Baseline newer = baseline("3", "A", 1);
        newer.savedAt = "new";
        assertFalse(check.matches(newer, 7, 2, true, true));
        // 同一轮课表检查也会刷新 savedAt；不能因此丢弃并行的成绩或门户检查。
        assertTrue(check.matches(newer, 7, 2, true, false));
    }

    @Test
    public void firstSwitchRearmsButDozeAlarmIsOtherwisePreserved() {
        assertTrue(ScheduleCheckScheduler.shouldSchedule(true, true,
                BackgroundCheckPolicy.forceRearm(false, true)));
        assertFalse(ScheduleCheckScheduler.shouldSchedule(true, true,
                BackgroundCheckPolicy.forceRearm(true, true)));
        assertFalse(BackgroundCheckPolicy.forceRearm(true, false));
    }

    @Test
    public void noBaselineResets() {
        assertEquals(ScheduleChangeService.BaselineAction.RESET,
                ScheduleChangeService.decide(null, new TermInfo("2026", "3", "2026-08-31"),
                        "test-student-1", 10));
    }

    @Test
    public void termChangeResets() {
        assertEquals(ScheduleChangeService.BaselineAction.RESET,
                ScheduleChangeService.decide(baseline("3", "test-student-1", 10),
                        new TermInfo("2026", "12", "2027-02-23"), "test-student-1", 10));
    }

    @Test
    public void ownerChangeResets() {
        assertEquals(ScheduleChangeService.BaselineAction.RESET,
                ScheduleChangeService.decide(baseline("3", "test-student-1", 10),
                        new TermInfo("2026", "3", "2026-08-31"), "20256039999", 10));
    }

    @Test
    public void emptyNewScheduleKeepsBaseline() {
        assertEquals(ScheduleChangeService.BaselineAction.SKIP_EMPTY,
                ScheduleChangeService.decide(baseline("3", "test-student-1", 10),
                        new TermInfo("2026", "3", "2026-08-31"), "test-student-1", 0));
    }

    @Test
    public void firstEmptyBaselineStillWrites() {
        assertEquals(ScheduleChangeService.BaselineAction.DIFF,
                ScheduleChangeService.decide(baseline("3", "test-student-1", 0),
                        new TermInfo("2026", "3", "2026-08-31"), "test-student-1", 0));
    }

    @Test
    public void normalTermDiffs() {
        assertEquals(ScheduleChangeService.BaselineAction.DIFF,
                ScheduleChangeService.decide(baseline("3", "test-student-1", 10),
                        new TermInfo("2026", "3", "2026-08-31"), "test-student-1", 10));
    }

    @Test
    public void defaultSectionTimesCoverTwelveSections() {
        assertEquals(12, ScheduleChangeStore.defaultSectionTimes().size());
        assertEquals("08:20-09:00", ScheduleChangeStore.defaultSectionTimes().get(1));
        assertEquals("21:00-21:40", ScheduleChangeStore.defaultSectionTimes().get(12));
    }
}
