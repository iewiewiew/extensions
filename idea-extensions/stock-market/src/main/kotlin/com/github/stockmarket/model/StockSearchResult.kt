package com.github.stockmarket.model

data class StockSearchResult(
    val symbol: String,
    val name: String,
    val marketType: MarketType,
    val sinaCode: String,
) {
    override fun toString(): String = "$sinaCode | $name ${marketType.displayName}"

    fun toWatchlistItem(): WatchlistItem = WatchlistItem(symbol = symbol, name = name, marketType = marketType)
}
