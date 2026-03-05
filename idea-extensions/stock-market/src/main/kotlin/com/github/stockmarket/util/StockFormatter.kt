package com.github.stockmarket.util

import com.github.stockmarket.model.StockQuote
import com.github.stockmarket.model.WatchlistItem
import com.intellij.ui.JBColor
import java.awt.Color
import java.time.ZoneId
import java.time.format.DateTimeFormatter

object StockFormatter {
    private val time = DateTimeFormatter.ofPattern("HH:mm:ss").withZone(ZoneId.systemDefault())
    private val upColor = JBColor(Color(0xC62828), Color(0xFF6B6B))
    private val downColor = JBColor(Color(0x168A3E), Color(0x62C46C))

    fun price(value: Double, unit: String? = null): String = when {
        unit == "元/克" -> "%.3f".format(value)
        value >= 1000 -> "%.2f".format(value)
        else -> "%.3f".format(value)
    }
    fun change(value: Double): String = "%+.2f".format(value)
    fun percent(value: Double): String = "%+.2f%%".format(value)
    fun volume(value: Double): String = when {
        value >= 1_000_000_000 -> "%.2fB".format(value / 1_000_000_000)
        value >= 1_000_000 -> "%.2fM".format(value / 1_000_000)
        value >= 1_000 -> "%.2fK".format(value / 1_000)
        else -> "%.0f".format(value)
    }
    fun time(quote: StockQuote): String = time.format(quote.updatedAt)
    fun label(item: WatchlistItem): String = item.label?.takeIf { it.isNotBlank() } ?: item.name.take(2)
    fun trendColor(changePercent: Double): Color? = when {
        changePercent > 0.0 -> upColor
        changePercent < 0.0 -> downColor
        else -> null
    }
    fun tooltip(item: WatchlistItem, quote: StockQuote?): String = if (quote == null) {
        "<html><b>${escape(item.name)} (${escape(item.symbol)})</b><br>暂无行情数据，请刷新后重试</html>"
    } else {
        buildString {
            append("<html><b>${escape(item.name)} (${escape(item.symbol)})</b>")
            append("<br>市场：${escape(item.marketType.displayName)}")
            append("<br>现价：${price(quote.price, quote.unit)} ${escape(quote.unit.orEmpty())}")
            append("<br>涨跌：${change(quote.change)}（${percent(quote.changePercent)}）")
            append("<br>最高：${price(quote.high)}　最低：${price(quote.low)}")
            append("<br>今开：${price(quote.open)}　昨收：${price(quote.previousClose)}")
            append("<br>成交量：${volume(quote.volume)}")
            if (item.showTemperature) quote.amplitude?.let { append("<br>振幅：${"%.2f".format(it)}%") }
            append("<br>更新时间：${time(quote)}</html>")
        }
    }

    fun watchlistTooltip(items: List<WatchlistItem>, quote: (WatchlistItem) -> StockQuote?): String {
        if (items.isEmpty()) return "<html>暂无自选股</html>"
        return buildString {
            append("<html><b>全部自选股行情</b><table cellspacing='4' cellpadding='0'>")
            append("<tr><td><b>名称</b></td><td><b>现价</b></td><td><b>涨跌幅</b></td></tr>")
            items.forEach { item ->
                val data = quote(item)
                append("<tr><td>${escape(label(item))}</td><td>")
                append(data?.let { colored(price(it.price, it.unit), it.changePercent) } ?: "--")
                append("</td><td>")
                append(data?.let { colored(percent(it.changePercent), it.changePercent) } ?: "--")
                if (item.showTemperature && data?.amplitude != null) append(" 🌡${"%.2f".format(data.amplitude)}%")
                append("</td></tr>")
            }
            append("</table></html>")
        }
    }

    private fun escape(value: String): String = value
        .replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    private fun colored(value: String, changePercent: Double): String {
        val color = trendColor(changePercent) ?: return value
        val hex = "%06X".format(color.rgb and 0xFFFFFF)
        return "<font color='#$hex'>$value</font>"
    }
    fun status(item: WatchlistItem, quote: StockQuote?, showChangePercent: Boolean = true): String = if (quote == null) {
        "${label(item)}: --"
    } else {
        buildString {
            append("${label(item)}:${price(quote.price, quote.unit)}")
            if (showChangePercent) append(" ${percent(quote.changePercent)}") else append(" ${change(quote.change)}")
            if (item.showTemperature && quote.amplitude != null) append(" 🌡${"%.2f".format(quote.amplitude)}%")
        }
    }
}
