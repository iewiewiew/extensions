package com.github.stockmarket.data

import com.github.stockmarket.model.MarketType
import com.github.stockmarket.model.StockSymbols

object SinaCodeMapper {
    private val pmAliases = mapOf(
        "黄金" to "XAU", "国际金价" to "XAU", "伦敦金" to "XAU", "GOLD" to "XAU",
        "白银" to "XAG", "国际银价" to "XAG", "伦敦银" to "XAG", "SILVER" to "XAG",
        "纽约黄金" to "GC", "纽约白银" to "SI",
        "沪金99" to "AU9999", "上海金" to "AU9999", "AU9999" to "AU9999",
    )

    fun toSinaCode(symbol: String, market: MarketType): String {
        val raw = symbol.trim()
        if (market == MarketType.CN) {
            Regex("^(sh|sz)(\\d{6})$", RegexOption.IGNORE_CASE).matchEntire(raw)?.let {
                return it.groupValues[1].lowercase() + it.groupValues[2]
            }
        }
        val clean = StockSymbols.stripPrefix(raw)
        return when (market) {
            MarketType.CN -> inferCnCode(clean)
            MarketType.HK -> "hk" + clean.filter(Char::isDigit).padStart(5, '0')
            MarketType.US -> "gb_${clean.uppercase()}"
            MarketType.PM -> normalizePmSymbol(clean).let { if (it == "AU9999") "gds_AU9999" else "hf_$it" }
        }
    }

    fun inferCnCode(code: String): String {
        val clean = code.replace(Regex("^(sh|sz)", RegexOption.IGNORE_CASE), "")
        val sh = clean == "000001" || clean.startsWith("6") || clean.startsWith("5")
        return (if (sh) "sh" else "sz") + clean
    }

    private fun normalizePmSymbol(value: String): String =
        pmAliases[value.trim().uppercase()] ?: value.trim().uppercase()

    fun directMarket(value: String, fallback: MarketType): MarketType {
        val text = value.trim()
        return when {
            text.startsWith("hf_", true) || text.startsWith("gds_", true) || pmAliases.containsKey(text.uppercase()) -> MarketType.PM
            text.startsWith("hk", true) -> MarketType.HK
            text.startsWith("gb_", true) -> MarketType.US
            text.startsWith("sh", true) || text.startsWith("sz", true) || text.matches(Regex("\\d{6}")) -> MarketType.CN
            else -> fallback
        }
    }
}
