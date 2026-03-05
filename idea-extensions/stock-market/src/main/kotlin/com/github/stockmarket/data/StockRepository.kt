package com.github.stockmarket.data

import com.github.stockmarket.model.MarketType
import com.github.stockmarket.model.StockQuote
import com.github.stockmarket.model.StockSearchResult
import com.github.stockmarket.model.StockSymbols
import com.github.stockmarket.model.WatchlistItem
import java.net.URLEncoder
import java.nio.charset.Charset

internal class StockRepository(
    private val http: SinaHttpClient = SinaHttpClient(),
) {
    fun fetchQuotes(items: List<WatchlistItem>): Map<String, StockQuote> {
        if (items.isEmpty()) return emptyMap()
        val codedItems = items.map { it to SinaCodeMapper.toSinaCode(it.symbol, it.marketType) }
        val codes = codedItems.joinToString(",") { it.second }
        val response = http.get("$QUOTE_URL$codes")
        return codedItems.mapNotNull { (item, code) ->
            val line = Regex("var\\s+hq_str_${Regex.escape(code)}=\\\"[^\\\"]*\\\";?").find(response)?.value
            line?.let { SinaQuoteParser.parse(it, item.symbol, item.marketType) }?.let { item.id to it }
        }.toMap()
    }

    fun fetchQuote(item: WatchlistItem): StockQuote? = fetchQuotes(listOf(item))[item.id]

    fun search(query: String): List<StockSearchResult> {
        val value = query.trim()
        if (value.isEmpty()) return emptyList()
        val local = localSearch(value)
        val online = searchOnline(value)
        val merged = (local + online).distinctBy { "${it.marketType}-${it.sinaCode}" }.toMutableList()
        if (merged.isEmpty() && isDirectCode(value)) {
            resolveDirectCode(value)?.let(merged::add)
        }
        return merged.sortedBy { score(it, value) }.take(30)
    }

    private fun resolveDirectCode(value: String): StockSearchResult? {
        val market = SinaCodeMapper.directMarket(value, MarketType.CN)
        val symbol = StockSymbols.normalize(value)
        val item = WatchlistItem(symbol = symbol, name = symbol, marketType = market).normalized()
        val quote = fetchQuote(item) ?: return null
        return StockSearchResult(item.symbol, quote.name, market, SinaCodeMapper.toSinaCode(item.symbol, market))
    }

    private fun isDirectCode(value: String): Boolean {
        val text = value.trim()
        return text.matches(Regex("(?i)(sh|sz)?\\d{6}|hk?\\d{4,5}|gb_[a-z.\\-]+|hf_[a-z]+|gds_[a-z0-9]+|au9999|[a-z]{1,6}"))
    }

    private fun searchOnline(value: String): List<StockSearchResult> = runCatching {
        val normalized = CN_PREFIXED.matchEntire(value)?.groupValues?.get(2) ?: value
        val key = URLEncoder.encode(normalized, SEARCH_CHARSET)
        SinaSearchParser.parse(http.get("$SUGGEST_URL$key&name=suggestdata"))
    }.getOrDefault(emptyList())

    private fun score(item: StockSearchResult, query: String): Int {
        val q = query.lowercase()
        return when {
            item.symbol.lowercase() == q || item.sinaCode.lowercase() == q -> 0
            item.name == query -> 1
            item.symbol.lowercase().startsWith(q) || item.name.startsWith(query) -> 2
            else -> 3
        }
    }

    companion object {
        private const val QUOTE_URL = "http://hq.sinajs.cn/list="
        private const val SUGGEST_URL = "http://suggest3.sinajs.cn/suggest/type=11,22,25,31&key="
        private val SEARCH_CHARSET: Charset = Charset.forName("GBK")
        private val CN_PREFIXED = Regex("^(sh|sz)(\\d{6})$", RegexOption.IGNORE_CASE)
        private val POPULAR = listOf(
            StockSearchResult("000001", "上证指数", MarketType.CN, "sh000001"),
            StockSearchResult("515450", "红利低波50ETF南方", MarketType.CN, "sh515450"),
            StockSearchResult("600519", "贵州茅台", MarketType.CN, "sh600519"),
            StockSearchResult("601166", "兴业银行", MarketType.CN, "sh601166"),
            StockSearchResult("0700", "腾讯控股", MarketType.HK, "hk00700"),
            StockSearchResult("9988", "阿里巴巴", MarketType.HK, "hk09988"),
            StockSearchResult("AAPL", "Apple", MarketType.US, "gb_AAPL"),
            StockSearchResult("TSLA", "Tesla", MarketType.US, "gb_TSLA"),
            StockSearchResult("XAU", "国际金价", MarketType.PM, "hf_XAU"),
            StockSearchResult("XAG", "国际银价", MarketType.PM, "hf_XAG"),
            StockSearchResult("AU9999", "沪金99", MarketType.PM, "gds_AU9999"),
        )

        private fun localSearch(query: String): List<StockSearchResult> {
            val q = query.trim().lowercase()
            return POPULAR.filter { it.symbol.lowercase().contains(q) || it.sinaCode.lowercase().contains(q) || it.name.contains(query.trim()) }
        }
    }
}
