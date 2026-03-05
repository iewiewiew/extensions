package com.github.stockmarket.model

import java.time.Instant

data class StockQuote(
    val symbol: String,
    val name: String,
    val price: Double,
    val change: Double,
    val changePercent: Double,
    val open: Double,
    val high: Double,
    val low: Double,
    val previousClose: Double,
    val volume: Double,
    val marketCap: Double? = null,
    val amplitude: Double? = null,
    val unit: String? = null,
    val updatedAt: Instant = Instant.now(),
)
