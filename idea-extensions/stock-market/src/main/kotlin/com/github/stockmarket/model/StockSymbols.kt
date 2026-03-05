package com.github.stockmarket.model

/** 持久化、搜索和接口映射共用的证券代码规范化规则。 */
object StockSymbols {
    private val prefix = Regex("^(sh|sz|hk|gb_|hf_|gds_)", RegexOption.IGNORE_CASE)

    fun stripPrefix(value: String): String = value.trim().replace(prefix, "")

    fun normalize(value: String): String = stripPrefix(value).uppercase()

    fun id(market: MarketType, symbol: String): String = "${market.name}-${normalize(symbol)}"

    fun isPlaceholder(name: String, symbol: String): Boolean {
        val normalizedSymbol = normalize(symbol)
        val normalizedName = name.trim()
        return normalizedName.equals(normalizedSymbol, ignoreCase = true) ||
            normalizedName.matches(Regex("(?i)(sh|sz|hk|gb_|hf_|gds_|of)?${Regex.escape(normalizedSymbol)}"))
    }
}
