package com.github.stockmarket.data

import com.github.stockmarket.model.MarketType
import com.github.stockmarket.model.WatchlistItem
import com.google.gson.GsonBuilder
import com.google.gson.JsonElement
import com.google.gson.JsonObject
import com.google.gson.JsonParser
import java.time.Instant

data class WatchlistImportResult(
    val watchlist: List<WatchlistItem>,
    val invalidCount: Int,
    val duplicateCount: Int,
    val truncatedCount: Int,
)

object WatchlistTransfer {
    const val FORMAT = "stock-market-watchlist"
    const val VERSION = 1
    const val MAX_ITEMS = 500
    const val MAX_FILE_SIZE = 1024 * 1024L

    private val gson = GsonBuilder().setPrettyPrinting().disableHtmlEscaping().create()
    private val symbolPattern = Regex("^[A-Z0-9.\\-]{1,20}$")

    fun parse(text: String): WatchlistImportResult {
        val root = runCatching { JsonParser.parseString(text) }
            .getOrElse { throw IllegalArgumentException("不是有效的 JSON 文件") }
        val values = when {
            root.isJsonArray -> root.asJsonArray
            root.isJsonObject -> readWatchlist(root.asJsonObject)
            else -> throw IllegalArgumentException("JSON 格式无效，需包含 watchlist 数组")
        }

        val watchlist = mutableListOf<WatchlistItem>()
        val seen = mutableSetOf<String>()
        var invalidCount = 0
        var duplicateCount = 0
        var truncatedCount = 0
        values.forEach { value ->
            val item = normalize(value)
            if (item == null) {
                invalidCount++
            } else if (!seen.add(item.id)) {
                duplicateCount++
            } else if (watchlist.size >= MAX_ITEMS) {
                truncatedCount++
            } else {
                watchlist.add(item)
            }
        }
        if (watchlist.isEmpty()) throw IllegalArgumentException("未找到有效的自选股数据")
        return WatchlistImportResult(watchlist, invalidCount, duplicateCount, truncatedCount)
    }

    fun stringify(watchlist: List<WatchlistItem>, exportedAt: Instant = Instant.now()): String {
        val items = watchlist.mapNotNull(::toExportItem).distinctBy { "${it.marketType}-${it.symbol}" }
        val payload = ExportFile(FORMAT, VERSION, exportedAt.toString(), items)
        return gson.toJson(payload) + "\n"
    }

    private fun readWatchlist(root: JsonObject) = root.run {
        get("format")?.takeUnless(JsonElement::isJsonNull)?.asString?.let {
            if (it != FORMAT) throw IllegalArgumentException("不是受支持的自选股文件")
        }
        if (get("format")?.asString == FORMAT && get("version")?.asInt != VERSION) {
            throw IllegalArgumentException("暂不支持该文件版本：${get("version")}")
        }
        getAsJsonArray("watchlist")
            ?: throw IllegalArgumentException("JSON 格式无效，需包含 watchlist 数组")
    }

    private fun normalize(value: JsonElement): WatchlistItem? {
        if (!value.isJsonObject) return null
        val source = value.asJsonObject
        return normalizeCanonical(source) ?: normalizeLegacy(source)
    }

    private fun normalizeCanonical(source: JsonObject): WatchlistItem? {
        val market = source.string("marketType")?.uppercase()?.let { runCatching { MarketType.valueOf(it) }.getOrNull() }
            ?: return null
        val symbol = normalizeSymbol(market, source.string("symbol") ?: return null) ?: return null
        val name = source.string("name")?.trim()?.takeIf { it.isNotEmpty() && it.length <= 100 } ?: return null
        val label = source.string("label")?.trim()?.takeIf(String::isNotEmpty)?.take(32)
        val showAmplitude = source.boolean("showAmplitude") || source.boolean("showTemperature")
        return WatchlistItem(
            symbol = symbol,
            name = name,
            label = label,
            marketType = market,
            showTemperature = showAmplitude,
        ).normalized()
    }

    private fun normalizeLegacy(source: JsonObject): WatchlistItem? {
        val code = source.string("code")?.trim()?.lowercase() ?: return null
        val (market, symbol) = when {
            code.matches(Regex("^(sh|sz)\\d{6}$")) -> MarketType.CN to code.drop(2)
            code.matches(Regex("^hk\\d{1,5}$")) -> MarketType.HK to code.drop(2)
            code.matches(Regex("^gb_[a-z0-9.\\-]+$")) -> MarketType.US to code.drop(3)
            code.matches(Regex("^(hf_|gds_)[a-z0-9.\\-]+$")) -> MarketType.PM to code.replace(Regex("^(hf_|gds_)"), "")
            else -> return null
        }
        val canonical = source.deepCopy().apply {
            addProperty("marketType", market.name)
            addProperty("symbol", symbol)
        }
        return normalizeCanonical(canonical)
    }

    private fun normalizeSymbol(market: MarketType, value: String): String? {
        var symbol = value.trim().uppercase()
        symbol = when (market) {
            MarketType.CN -> symbol.replace(Regex("^(SH|SZ)"), "")
            MarketType.HK -> symbol.replace(Regex("^HK"), "")
            MarketType.US -> symbol.replace(Regex("^GB_"), "")
            MarketType.PM -> symbol.replace(Regex("^(HF_|GDS_)"), "")
        }
        return when (market) {
            MarketType.CN -> symbol.takeIf { it.matches(Regex("^\\d{6}$")) }
            MarketType.HK -> symbol.takeIf { it.matches(Regex("^\\d{1,5}$")) }?.padStart(5, '0')
            MarketType.US, MarketType.PM -> symbol.takeIf(symbolPattern::matches)
        }
    }

    private fun toExportItem(source: WatchlistItem): ExportItem? {
        val item = source.copy().normalized()
        val symbol = normalizeSymbol(item.marketType, item.symbol) ?: return null
        val name = item.name.trim().takeIf { it.isNotEmpty() && it.length <= 100 } ?: return null
        return ExportItem(item.marketType.name, symbol, name, item.label, item.showTemperature)
    }

    private fun JsonObject.string(key: String): String? =
        get(key)?.takeUnless(JsonElement::isJsonNull)?.takeIf(JsonElement::isJsonPrimitive)?.asString

    private fun JsonObject.boolean(key: String): Boolean =
        get(key)?.takeUnless(JsonElement::isJsonNull)?.takeIf(JsonElement::isJsonPrimitive)?.asBoolean == true

    private data class ExportFile(
        val format: String,
        val version: Int,
        val exportedAt: String,
        val watchlist: List<ExportItem>,
    )

    private data class ExportItem(
        val marketType: String,
        val symbol: String,
        val name: String,
        val label: String?,
        val showAmplitude: Boolean,
    )
}
