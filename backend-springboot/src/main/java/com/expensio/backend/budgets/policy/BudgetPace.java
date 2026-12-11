package com.expensio.backend.budgets.policy;

import com.expensio.backend.budgets.domain.PaceStatus;

import java.time.DateTimeException;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;

/**
 * Month pace for one budget. Money stays in minor units.
 * "Today" is a calendar date in the user's zone (defaulting to Asia/Kolkata).
 */
public final class BudgetPace {

    public static final ZoneId USER_ZONE = ZoneId.of("Asia/Kolkata");
    public static final int[] THRESHOLDS = {50, 80, 100};

    public record Result(
            long spentMinor,
            long remainingMinor,
            double percentUsed,
            int daysLeft,
            long safeToSpendMinorPerDay,
            long projectedSpendMinor,
            PaceStatus paceStatus
    ) {
    }

    private BudgetPace() {
    }

    public static ZoneId parseZoneId(String rawZoneId) {
        if (rawZoneId == null || rawZoneId.isBlank()) {
            return USER_ZONE;
        }
        try {
            return ZoneId.of(rawZoneId.trim());
        } catch (DateTimeException ex) {
            return USER_ZONE;
        }
    }

    public static LocalDate today(java.time.Clock clock) {
        return today(clock, USER_ZONE);
    }

    public static LocalDate today(java.time.Clock clock, ZoneId userZone) {
        ZoneId zone = userZone != null ? userZone : USER_ZONE;
        return LocalDate.now(clock.withZone(zone));
    }

    public static Result compute(long allocatedMinor, long spentMinor, YearMonth period, LocalDate today) {
        int length = period.lengthOfMonth();
        YearMonth todayMonth = YearMonth.from(today);
        int daysElapsed;
        int daysLeft;
        if (todayMonth.isBefore(period)) {
            daysElapsed = 0;
            daysLeft = length;
        } else if (todayMonth.isAfter(period)) {
            daysElapsed = length;
            daysLeft = 0;
        } else {
            daysElapsed = today.getDayOfMonth();
            daysLeft = Math.max(0, length - daysElapsed + 1);
        }

        long remaining = allocatedMinor - spentMinor;
        long safe = daysLeft <= 0 ? 0L : Math.max(0L, remaining) / daysLeft;
        long projected = daysElapsed <= 0 ? 0L : (spentMinor * (long) length) / daysElapsed;
        double percentUsed = percentUsed(allocatedMinor, spentMinor);

        return new Result(spentMinor, remaining, percentUsed, daysLeft, safe, projected, paceStatus(allocatedMinor, spentMinor));
    }

    public static double percentUsed(long allocatedMinor, long spentMinor) {
        if (allocatedMinor <= 0) {
            return spentMinor > 0 ? 100.0 : 0.0;
        }
        return Math.round((spentMinor * 10000.0) / allocatedMinor) / 100.0;
    }

    public static PaceStatus paceStatus(long allocatedMinor, long spentMinor) {
        if (allocatedMinor <= 0) {
            return spentMinor > 0 ? PaceStatus.EXCEEDED : PaceStatus.ON_TRACK;
        }
        if (spentMinor * 100 >= allocatedMinor * 100L) {
            return PaceStatus.EXCEEDED;
        }
        if (spentMinor * 100 >= allocatedMinor * 80L) {
            return PaceStatus.WARNING;
        }
        return PaceStatus.ON_TRACK;
    }

    public static boolean thresholdCrossed(long allocatedMinor, long spentMinor, int thresholdPercent) {
        if (allocatedMinor <= 0) {
            return spentMinor > 0;
        }
        return spentMinor * 100 >= allocatedMinor * (long) thresholdPercent;
    }
}
