//! 交易时段判断。
//!
//! 时间统一换算成北京时间；美股按夏令时（3–10 月）近似，
//! 边界各差一周左右，只用于「是否自动刷新」的取舍。

use crate::market::Market;
use std::time::{SystemTime, UNIX_EPOCH};

const DAY_MINUTES: u32 = 24 * 60;

/// 以北京时间的「当天分钟数」与「月份」判断是否在交易时段。
#[allow(dead_code)] // P2 自动刷新按交易时段开关
pub fn is_open_at(market: Market, minutes: u32, month: u32) -> bool {
    let minutes = minutes % DAY_MINUTES;
    match market {
        // 含 9:15 集合竞价，与三端 `isCNTradingHours` 一致。
        Market::Cn => (9 * 60 + 15..=11 * 60 + 30).contains(&minutes)
            || (13 * 60..=15 * 60).contains(&minutes),
        Market::Hk => (9 * 60 + 30..=12 * 60).contains(&minutes)
            || (13 * 60..=16 * 60).contains(&minutes),
        Market::Us => {
            let summer = (3..=10).contains(&month);
            let (start, end) = if summer {
                (21 * 60 + 30, 4 * 60)
            } else {
                (22 * 60 + 30, 5 * 60)
            };
            minutes >= start || minutes < end
        }
        // 贵金属近 24 小时报价。
        Market::Pm => true,
    }
}

/// 当前北京时间，返回 (当天分钟数, 月份)。
pub fn beijing_now() -> (u32, u32) {
    let seconds = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let days = seconds / 86_400;
    let minutes = ((seconds % 86_400) / 60 + 8 * 60) as u32 % DAY_MINUTES;
    let (year, month, day) = civil_from_days(days as i64);
    let _ = (year, day);
    (minutes, month)
}

#[allow(dead_code)] // P2 自动刷新按交易时段开关
pub fn is_open_now(market: Market) -> bool {
    let (minutes, month) = beijing_now();
    is_open_at(market, minutes, month)
}

/// UTC ISO-8601 时间戳，导出文件用。
pub fn iso8601_utc() -> String {
    let seconds = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let days = (seconds / 86_400) as i64;
    let rem = seconds % 86_400;
    let (year, month, day) = civil_from_days(days);
    format!(
        "{year:04}-{month:02}-{day:02}T{:02}:{:02}:{:02}Z",
        rem / 3600,
        (rem % 3600) / 60,
        rem % 60
    )
}

/// 当前北京时间 `HH:MM`，用于没有行情时间时的兜底时间戳。
pub fn stamp() -> String {
    let (minutes, _) = beijing_now();
    format!("{:02}:{:02}", minutes / 60, minutes % 60)
}

/// Howard Hinnant 的 days → (year, month, day)，只用来取月份。
fn civil_from_days(days: i64) -> (i32, u32, u32) {
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let m = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
    ((y + if m <= 2 { 1 } else { 0 }) as i32, m, d)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cn_session_boundaries() {
        assert!(!is_open_at(Market::Cn, 9 * 60 + 14, 12));
        assert!(is_open_at(Market::Cn, 9 * 60 + 15, 12));
        assert!(is_open_at(Market::Cn, 11 * 60 + 30, 12));
        assert!(!is_open_at(Market::Cn, 11 * 60 + 31, 12));
        assert!(is_open_at(Market::Cn, 13 * 60, 12));
        assert!(!is_open_at(Market::Cn, 15 * 60 + 1, 12));
        assert!(!is_open_at(Market::Cn, 20 * 60, 12));
    }

    #[test]
    fn hk_session() {
        assert!(!is_open_at(Market::Hk, 9 * 60 + 29, 12));
        assert!(is_open_at(Market::Hk, 9 * 60 + 30, 12));
        assert!(!is_open_at(Market::Hk, 12 * 60 + 1, 12));
        assert!(is_open_at(Market::Hk, 15 * 60 + 59, 12));
        assert!(!is_open_at(Market::Hk, 16 * 60 + 1, 12));
    }

    #[test]
    fn us_session_wraps_midnight() {
        // 夏令时：21:30 开盘，次日 04:00 收盘。
        assert!(!is_open_at(Market::Us, 21 * 60 + 29, 7));
        assert!(is_open_at(Market::Us, 21 * 60 + 30, 7));
        assert!(is_open_at(Market::Us, 23 * 60 + 59, 7));
        assert!(is_open_at(Market::Us, 0, 7));
        assert!(is_open_at(Market::Us, 3 * 60 + 59, 7));
        assert!(!is_open_at(Market::Us, 4 * 60, 7));
        // 冬令时晚一小时。
        assert!(is_open_at(Market::Us, 22 * 60 + 30, 12));
        assert!(is_open_at(Market::Us, 4 * 60 + 30, 12));
        assert!(!is_open_at(Market::Us, 5 * 60, 12));
    }

    #[test]
    fn pm_always_open() {
        for minutes in [0u32, 9 * 60, 15 * 60, 23 * 60] {
            assert!(is_open_at(Market::Pm, minutes, 1));
        }
    }

    #[test]
    fn civil_dates() {
        assert_eq!(civil_from_days(0), (1970, 1, 1));
        // 2026-12-04 是 epoch 之后第 20785 天。
        assert_eq!(civil_from_days(20_791), (2026, 12, 4));
    }

    #[test]
    fn now_is_plausible() {
        let (minutes, month) = beijing_now();
        assert!(minutes < DAY_MINUTES);
        assert!((1..=12).contains(&month));
    }
}
