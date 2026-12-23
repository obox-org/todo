//! Zero-dependency civil date & recurrence engine (Howard Hinnant algorithm).

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub struct CivilDate {
    pub year: i32,
    pub month: u32, // 1..=12
    pub day: u32,   // 1..=31
}

impl CivilDate {
    pub fn parse(s: &str) -> Option<Self> {
        let trimmed = s.trim();
        let mut parts = trimmed.split('-');
        let y: i32 = parts.next()?.parse().ok()?;
        let m: u32 = parts.next()?.parse().ok()?;
        let d: u32 = parts.next()?.parse().ok()?;
        if parts.next().is_some() || !(1..=12).contains(&m) {
            return None;
        }
        let max_d = days_in_month(y, m);
        if d < 1 || d > max_d {
            return None;
        }
        Some(Self { year: y, month: m, day: d })
    }

    pub fn format(self) -> String {
        format!("{:04}-{:02}-{:02}", self.year, self.month, self.day)
    }

    /// Days since 1970-01-01 (can be negative).
    pub fn to_epoch_days(self) -> i64 {
        let y = self.year as i64 - if self.month <= 2 { 1 } else { 0 };
        let era = if y >= 0 { y } else { y - 399 } / 400;
        let yoe = (y - era * 400) as u64;
        let m = self.month as u64;
        let d = self.day as u64;
        let doy = (153 * (if m > 2 { m - 3 } else { m + 9 }) + 2) / 5 + d - 1;
        let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
        era * 146097 + doe as i64 - 719468
    }

    pub fn from_epoch_days(z: i64) -> Self {
        let z = z + 719468;
        let era = if z >= 0 { z } else { z - 146096 } / 146097;
        let doe = (z - era * 146097) as u64;
        let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
        let y = yoe as i64 + era * 400;
        let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
        let mp = (5 * doy + 2) / 153;
        let d = doy - (153 * mp + 2) / 5 + 1;
        let m = if mp < 10 { mp + 3 } else { mp - 9 };
        let year = (y + if m <= 2 { 1 } else { 0 }) as i32;
        Self {
            year,
            month: m as u32,
            day: d as u32,
        }
    }

    /// ISO weekday: 1 = Monday, ..., 7 = Sunday.
    pub fn iso_weekday(self) -> u32 {
        // 1970-01-01 was Thursday (ISO 4)
        let days = self.to_epoch_days();
        let w = (days + 3).rem_euclid(7);
        (w as u32) + 1
    }

    pub fn add_days(self, delta: i64) -> Self {
        Self::from_epoch_days(self.to_epoch_days() + delta)
    }

    /// Monday of the ISO week containing this date.
    pub fn week_start_monday(self) -> Self {
        let offset = (self.iso_weekday() as i64) - 1;
        self.add_days(-offset)
    }
}

pub fn is_leap_year(year: i32) -> bool {
    (year % 4 == 0 && year % 100 != 0) || (year % 400 == 0)
}

pub fn days_in_month(year: i32, month: u32) -> u32 {
    match month {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 => {
            if is_leap_year(year) {
                29
            } else {
                28
            }
        }
        _ => 30,
    }
}

pub fn parse_weekdays(raw: &str) -> Vec<u32> {
    let mut out: Vec<u32> = raw
        .split(',')
        .filter_map(|s| s.trim().parse::<u32>().ok())
        .filter(|d| (1..=7).contains(d))
        .collect();
    out.sort_unstable();
    out.dedup();
    out
}

/// Checks whether a todo starting on `start` with recurrence rule occurs on `target`.
pub fn matches_recurrence(
    start: CivilDate,
    target: CivilDate,
    recurrence_type: &str,
    interval: i64,
    weekdays: &[u32],
    end_date: Option<CivilDate>,
) -> bool {
    if target < start {
        return false;
    }
    if let Some(end) = end_date {
        if target > end {
            return false;
        }
    }
    let step = interval.max(1);
    match recurrence_type {
        "" | "none" => target == start,
        "daily" => {
            let diff = target.to_epoch_days() - start.to_epoch_days();
            diff >= 0 && diff % step == 0
        }
        "weekly" => {
            let start_week = start.week_start_monday().to_epoch_days();
            let target_week = target.week_start_monday().to_epoch_days();
            let weeks_diff = (target_week - start_week) / 7;
            if weeks_diff < 0 || weeks_diff % step != 0 {
                return false;
            }
            let target_wd = target.iso_weekday();
            if weekdays.is_empty() {
                target_wd == start.iso_weekday()
            } else {
                weekdays.contains(&target_wd)
            }
        }
        "monthly" => {
            let months_diff =
                ((target.year - start.year) as i64) * 12 + (target.month as i64 - start.month as i64);
            if months_diff < 0 || months_diff % step != 0 {
                return false;
            }
            let max_d = days_in_month(target.year, target.month);
            let expected_day = start.day.min(max_d);
            target.day == expected_day
        }
        _ => target == start,
    }
}

/// Projects all occurrence dates for a todo within `[range_start, range_end]`.
pub fn project_occurrences(
    start: CivilDate,
    range_start: CivilDate,
    range_end: CivilDate,
    recurrence_type: &str,
    interval: i64,
    weekdays: &[u32],
    end_date: Option<CivilDate>,
) -> Vec<CivilDate> {
    if range_end < range_start || range_end < start {
        return Vec::new();
    }
    let effective_start = if range_start > start { range_start } else { start };
    let effective_end = match end_date {
        Some(end) if end < range_end => end,
        _ => range_end,
    };
    if effective_end < effective_start {
        return Vec::new();
    }

    if recurrence_type.is_empty() || recurrence_type == "none" {
        return if start >= effective_start && start <= effective_end {
            vec![start]
        } else {
            Vec::new()
        };
    }

    let mut results = Vec::new();
    let max_days = 400; // Guard against unbounded accidental ranges
    let mut cur = effective_start.to_epoch_days();
    let end_day = effective_end.to_epoch_days().min(cur + max_days);
    while cur <= end_day {
        let d = CivilDate::from_epoch_days(cur);
        if matches_recurrence(start, d, recurrence_type, interval, weekdays, end_date) {
            results.push(d);
        }
        cur += 1;
    }
    results
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_roundtrip_and_weekday() {
        let d = CivilDate::parse("2026-03-02").unwrap();
        assert_eq!(d.format(), "2026-03-02");
        assert_eq!(CivilDate::from_epoch_days(d.to_epoch_days()), d);
        assert_eq!(d.iso_weekday(), 1); // Monday
    }

    #[test]
    fn test_daily_interval() {
        let start = CivilDate::parse("2026-01-01").unwrap();
        let r_start = CivilDate::parse("2026-01-01").unwrap();
        let r_end = CivilDate::parse("2026-01-10").unwrap();
        let dates = project_occurrences(start, r_start, r_end, "daily", 3, &[], None);
        let formatted: Vec<String> = dates.into_iter().map(|d| d.format()).collect();
        assert_eq!(formatted, vec!["2026-01-01", "2026-01-04", "2026-01-07", "2026-01-10"]);
    }

    #[test]
    fn test_weekly_multiple_weekdays() {
        let start = CivilDate::parse("2026-03-02").unwrap(); // Monday
        let r_start = CivilDate::parse("2026-03-01").unwrap();
        let r_end = CivilDate::parse("2026-03-22").unwrap();
        // Every 2 weeks on Mon(1) and Wed(3)
        let dates = project_occurrences(start, r_start, r_end, "weekly", 2, &[1, 3], None);
        let formatted: Vec<String> = dates.into_iter().map(|d| d.format()).collect();
        assert_eq!(formatted, vec!["2026-03-02", "2026-03-04", "2026-03-16", "2026-03-18"]);
    }

    #[test]
    fn test_monthly_end_of_month_clamping() {
        let start = CivilDate::parse("2026-01-31").unwrap();
        let r_start = CivilDate::parse("2026-01-01").unwrap();
        let r_end = CivilDate::parse("2026-04-30").unwrap();
        let dates = project_occurrences(start, r_start, r_end, "monthly", 1, &[], None);
        let formatted: Vec<String> = dates.into_iter().map(|d| d.format()).collect();
        assert_eq!(formatted, vec!["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30"]);
    }
}
