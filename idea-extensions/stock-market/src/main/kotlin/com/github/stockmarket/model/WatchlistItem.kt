package com.github.stockmarket.model

data class WatchlistItem(
    var id: String = "",
    var symbol: String = "",
    var name: String = "",
    var label: String? = null,
    var marketType: MarketType = MarketType.CN,
    var showTemperature: Boolean = false,
) {
    fun normalized(): WatchlistItem {
        symbol = StockSymbols.normalize(symbol)
        id = StockSymbols.id(marketType, symbol)
        name = name.trim().ifBlank { symbol }
        label = label?.trim()?.takeIf { it.isNotEmpty() }
        return this
    }
}
