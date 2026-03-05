//! 分时与 K 线数据：解析东方财富 `push2his` 的 JSON。
//!
//! 分时（`trends2`）返回 `时间,开,收,高,低,量,额,均价`；
//! K 线（`kline`）返回 `日期,开,收,高,低,量,额,振幅`。

use serde_json::Value;

pub struct MinuteChart {
    pub name: String,
    pub pre_close: f64,
    pub points: Vec<(String, f64)>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Candle {
    pub date: String,
    pub open: f64,
    pub close: f64,
    pub high: f64,
    pub low: f64,
}

pub struct CandleChart {
    pub name: String,
    pub candles: Vec<Candle>,
}

fn number(value: Option<&Value>) -> f64 {
    value.and_then(Value::as_f64).filter(|value| value.is_finite()).unwrap_or(0.0)
}

/// 解析分时序列；`data` 为空（代码不存在）时返回 `None`。
pub fn parse_trends(json: &str) -> Option<MinuteChart> {
    let root: Value = serde_json::from_str(json).ok()?;
    let data = root.get("data")?;
    if data.is_null() {
        return None;
    }
    let name = data
        .get("name")
        .and_then(Value::as_str)
        .unwrap_or_default()
        .to_string();
    let pre_close = number(data.get("preClose"));
    let trends = data.get("trends")?.as_array()?;
    let mut points = Vec::with_capacity(trends.len());
    for row in trends {
        let Some(text) = row.as_str() else { continue };
        let mut parts = text.split(',');
        let Some(stamp) = parts.next() else { continue };
        let _open = parts.next();
        let Some(close) = parts.next().and_then(|value| value.parse::<f64>().ok()) else {
            continue;
        };
        let time = stamp
            .split_whitespace()
            .last()
            .unwrap_or(stamp)
            .to_string();
        if close <= 0.0 {
            continue;
        }
        points.push((time, close));
    }
    if points.is_empty() {
        return None;
    }
    Some(MinuteChart { name, pre_close, points })
}

/// 解析 K 线序列。
pub fn parse_kline(json: &str) -> Option<CandleChart> {
    let root: Value = serde_json::from_str(json).ok()?;
    let data = root.get("data")?;
    if data.is_null() {
        return None;
    }
    let name = data
        .get("name")
        .and_then(Value::as_str)
        .unwrap_or_default()
        .to_string();
    let klines = data.get("klines")?.as_array()?;
    let mut candles = Vec::with_capacity(klines.len());
    for row in klines {
        let Some(text) = row.as_str() else { continue };
        let fields: Vec<&str> = text.split(',').collect();
        if fields.len() < 5 {
            continue;
        }
        let value = |index: usize| fields[index].trim().parse::<f64>().ok().unwrap_or(0.0);
        let (open, close, high, low) = (value(1), value(2), value(3), value(4));
        if close <= 0.0 || high <= 0.0 || low <= 0.0 {
            continue;
        }
        candles.push(Candle {
            date: fields[0].to_string(),
            open,
            close,
            high,
            low,
        });
    }
    if candles.is_empty() {
        return None;
    }
    Some(CandleChart { name, candles })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_minute_trends() {
        let chart = parse_trends(include_str!("../tests/fixtures/trends.json")).expect("trends");
        assert_eq!(chart.name, "贵州茅台");
        assert!((chart.pre_close - 1485.0).abs() < 0.001);
        assert!(chart.points.len() > 100, "分时点太少：{}", chart.points.len());
        assert_eq!(chart.points[0].0, "09:30");
        assert!((chart.points[0].1 - 1489.88).abs() < 0.001);
        assert_eq!(chart.points.last().unwrap().0, "13:56");
        assert!((chart.points.last().unwrap().1 - 1511.70).abs() < 0.001);
    }

    #[test]
    fn parses_daily_candles() {
        let chart = parse_kline(include_str!("../tests/fixtures/kline-day.json")).expect("kline");
        assert_eq!(chart.name, "贵州茅台");
        assert_eq!(chart.candles.len(), 60);
        let last = chart.candles.last().unwrap();
        assert_eq!(last.date, "2026-12-04");
        assert!((last.open - 1489.88).abs() < 0.001);
        assert!((last.close - 1511.70).abs() < 0.001);
        assert!((last.high - 1515.00).abs() < 0.001);
        assert!((last.low - 1472.80).abs() < 0.001);
    }

    #[test]
    fn empty_data_is_none() {
        assert!(parse_trends(r#"{"rc":0,"data":null}"#).is_none());
        assert!(parse_kline(r#"{"rc":0,"data":null}"#).is_none());
        assert!(parse_trends("not json").is_none());
    }
}
