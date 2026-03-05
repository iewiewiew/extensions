package com.github.stockmarket.service

import com.github.stockmarket.model.MarketType
import com.github.stockmarket.model.WatchlistItem
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.components.PersistentStateComponent
import com.intellij.openapi.components.Service
import com.intellij.openapi.components.State
import com.intellij.openapi.components.Storage
import com.intellij.util.xmlb.XmlSerializerUtil

@Service(Service.Level.APP)
@State(name = "StockMarketSettings", storages = [Storage("stock-market.xml")])
class StockSettingsState : PersistentStateComponent<StockSettingsState> {
    var autoRefresh: Boolean = true
    var refreshInterval: Int = 5
    var showChangePercent: Boolean = true
    var defaultMarket: MarketType = MarketType.CN
    var seeded: Boolean = false
    var selectedStockId: String = "CN-000001"
    var watchlist: MutableList<WatchlistItem> = mutableListOf()

    init { ensureDefaults() }

    override fun getState(): StockSettingsState = this

    override fun loadState(state: StockSettingsState) {
        XmlSerializerUtil.copyBean(state, this)
        refreshInterval = refreshInterval.coerceIn(3, 300)
        watchlist = watchlist.map { it.normalized() }.distinctBy { it.id }.toMutableList()
        // 默认上证指数不再显示振幅，同时兼容旧版本保存的数据
        watchlist.firstOrNull { it.id == "CN-000001" }?.showTemperature = false
        ensureDefaults()
    }

    private fun ensureDefaults() {
        if (!seeded && watchlist.isEmpty()) {
            watchlist.addAll(defaultWatchlist())
            seeded = true
        }
    }

    companion object {
        fun getInstance(): StockSettingsState = ApplicationManager.getApplication().getService(StockSettingsState::class.java)
        fun defaultWatchlist() = mutableListOf(
            WatchlistItem("CN-000001", "000001", "上证指数", "UP", MarketType.CN, false),
            WatchlistItem("PM-AU9999", "AU9999", "沪金99", "沪金", MarketType.PM, false),
        )
    }
}
