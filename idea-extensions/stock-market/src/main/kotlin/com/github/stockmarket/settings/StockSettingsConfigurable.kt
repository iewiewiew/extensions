package com.github.stockmarket.settings

import com.github.stockmarket.service.StockMarketService
import com.github.stockmarket.service.StockSettingsState
import com.intellij.openapi.options.Configurable
import javax.swing.JComponent

class StockSettingsConfigurable : Configurable {
    private var ui: StockSettingsPanel? = null
    override fun getDisplayName() = "Stock Market"
    override fun createComponent(): JComponent = StockSettingsPanel().also { ui = it }.component
    override fun isModified(): Boolean {
        val panel = ui ?: return false
        val state = StockSettingsState.getInstance()
        return panel.values() != StockSettingsPanel.Values(
            state.autoRefresh, state.refreshInterval, state.showChangePercent, state.defaultMarket
        )
    }
    override fun apply() {
        val panel = ui ?: return
        val state = StockSettingsState.getInstance()
        val values = panel.values()
        state.autoRefresh = values.autoRefresh
        state.refreshInterval = values.refreshInterval
        state.showChangePercent = values.showChangePercent
        state.defaultMarket = values.defaultMarket
        StockMarketService.getInstance().settingsChanged()
    }
    override fun reset() {
        ui?.reset(StockSettingsState.getInstance())
    }
    override fun disposeUIResources() { ui = null }
}
