package com.github.stockmarket.data

import com.github.stockmarket.model.MarketType
import com.github.stockmarket.model.StockQuote
import java.time.Instant
import kotlin.math.round

object SinaQuoteParser {
    fun parse(response: String, symbol: String, market: MarketType): StockQuote? {
        val payload = Regex("=\\\"([^\\\"]*)\\\"").find(response)?.groupValues?.get(1)?.trim().orEmpty()
        if (payload.isEmpty()) return null
        val p = payload.split(',')
        return runCatching {
            when (market) {
                MarketType.CN -> parseCn(p, symbol)
                MarketType.HK -> parseHk(p, symbol)
                MarketType.US -> parseUs(p, symbol)
                MarketType.PM -> if (symbol.equals("AU9999", true)) parseAu9999(p, symbol) else parsePm(p, symbol)
            }
        }.getOrNull()
    }

    private fun parseCn(p: List<String>, symbol: String): StockQuote? {
        if (p.size < 9) return null
        val price = p.number(3)
        if (price <= 0) return null
        val previous = p.number(2, price)
        val high = p.number(4, price)
        val low = p.number(5, price)
        val change = price - previous
        return quote(symbol, p[0], price, change, percent(change, previous), p.number(1, price), high, low,
            previous, p.number(8), if (previous > 0) percent(high - low, previous) else null)
    }

    private fun parseHk(p: List<String>, symbol: String): StockQuote? {
        if (p.size < 9) return null
        val price = p.number(6)
        if (price <= 0) return null
        val previous = p.number(3, price)
        val high = p.number(4, price)
        val low = p.number(5, price)
        val change = p.number(7, price - previous)
        return quote(symbol, p.getOrElse(1) { p[0] }, price, change, p.number(8, percent(change, previous)),
            p.number(2, price), high, low, previous, p.number(12, p.number(11)),
            if (previous > 0) percent(high - low, previous) else null)
    }

    private fun parseUs(p: List<String>, symbol: String): StockQuote? {
        if (p.size < 11) return null
        val price = p.number(1)
        if (price <= 0) return null
        val previous = p.number(8, price)
        val change = price - previous
        return quote(symbol, p[0], price, change, p.number(2, percent(change, previous)),
            p.number(26, price), p.number(5, price), p.number(6, price), previous, p.number(10))
    }

    private fun parsePm(p: List<String>, symbol: String): StockQuote? {
        if (p.size < 6) return null
        val price = p.number(0)
        if (price <= 0) return null
        val previous = p.number(1, price)
        val name = p.asReversed().firstOrNull { it.isNotBlank() && it.toDoubleOrNull() == null && !it.matches(Regex("\\d{2}:\\d{2}:\\d{2}|\\d{4}-\\d{2}-\\d{2}")) } ?: symbol
        val change = price - previous
        return quote(symbol, name, price, change, percent(change, previous), p.number(2, price),
            p.number(4, price), p.number(5, price), previous, 0.0, unit = "美元/盎司")
    }

    /** 上海黄金交易所 AU9999（gds_）数据格式：
     * current,unknown,open,current,high,low,time,previousClose,...,volume,...,date,name
     */
    private fun parseAu9999(p: List<String>, symbol: String): StockQuote? {
        if (p.size < 14) return null
        val price = p.number(0)
        if (price <= 0) return null
        val previous = p.number(7, price)
        val change = price - previous
        return quote(
            symbol, p[13].ifBlank { "沪金99" }, price, change, percent(change, previous),
            p.number(2, price), p.number(4, price), p.number(5, price), previous, p.number(9), unit = "元/克"
        )
    }

    private fun quote(symbol: String, name: String, price: Double, change: Double, changePercent: Double,
                      open: Double, high: Double, low: Double, previous: Double, volume: Double,
                      amplitude: Double? = null, unit: String? = null) = StockQuote(
        symbol.uppercase(), name.trim().ifBlank { symbol }, price, round2(change), round2(changePercent),
        open, high, low, previous, volume, amplitude = amplitude?.let(::round2), unit = unit, updatedAt = Instant.now()
    )

    private fun List<String>.number(index: Int, fallback: Double = 0.0): Double =
        getOrNull(index)?.trim()?.toDoubleOrNull()?.takeIf { it.isFinite() } ?: fallback
    private fun percent(value: Double, base: Double): Double = if (base == 0.0) 0.0 else value / base * 100
    private fun round2(value: Double): Double = round(value * 100) / 100
}
