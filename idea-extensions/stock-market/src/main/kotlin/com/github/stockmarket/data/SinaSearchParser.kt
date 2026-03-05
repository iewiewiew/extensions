package com.github.stockmarket.data

import com.github.stockmarket.model.MarketType
import com.github.stockmarket.model.StockSearchResult

object SinaSearchParser {
    fun parse(response: String): List<StockSearchResult> {
        val payload = Regex("var\\s+suggestdata=\\\"([^\\\"]*)\\\"").find(response)?.groupValues?.get(1).orEmpty()
        if (payload.isBlank()) return emptyList()
        return payload.split(';').mapNotNull { entry ->
            val p = entry.split(',')
            if (p.size < 4) return@mapNotNull null
            // 新浪建议接口格式：queryCode,type,numericCode,sinaCode,name,...
            // 旧版响应可能缺少显示名称，因此保留代码作为兜底
            val name = p.getOrNull(4)?.trim().takeUnless { it.isNullOrBlank() } ?: p[0].trim()
            val type = p[1].trim()
            val numeric = p[2].trim()
            val raw = p[3].trim().lowercase()
            if (name.isBlank() || numeric.isBlank()) return@mapNotNull null
            val market = when {
                type == "31" || raw.startsWith("hk") -> MarketType.HK
                raw.startsWith("gb_") || raw.startsWith("us") -> MarketType.US
                else -> MarketType.CN
            }
            val sinaCode = when (market) {
                MarketType.HK -> if (raw.startsWith("hk")) raw else "hk${numeric.padStart(5, '0')}"
                MarketType.US -> if (raw.startsWith("gb_")) raw else "gb_${numeric.uppercase()}"
                MarketType.CN -> if (raw.startsWith("sh") || raw.startsWith("sz")) raw else SinaCodeMapper.inferCnCode(numeric)
                MarketType.PM -> return@mapNotNull null
            }
            val symbol = when (market) {
                MarketType.CN -> numeric.padStart(6, '0')
                MarketType.HK -> numeric.trimStart('0').ifBlank { numeric }
                MarketType.US -> numeric.uppercase()
                MarketType.PM -> numeric.uppercase()
            }
            StockSearchResult(symbol, name, market, sinaCode)
        }.distinctBy { "${it.marketType}-${it.sinaCode}" }
    }
}
