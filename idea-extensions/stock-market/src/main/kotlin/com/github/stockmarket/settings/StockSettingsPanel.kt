package com.github.stockmarket.settings

import com.github.stockmarket.model.MarketType
import com.github.stockmarket.service.StockSettingsState
import com.intellij.ui.components.JBCheckBox
import com.intellij.ui.components.JBLabel
import com.intellij.ui.components.JBPanel
import com.intellij.util.ui.FormBuilder
import javax.swing.JComboBox
import javax.swing.JComponent
import javax.swing.JSpinner
import javax.swing.SpinnerNumberModel

class StockSettingsPanel {
    data class Values(
        val autoRefresh: Boolean,
        val refreshInterval: Int,
        val showChangePercent: Boolean,
        val defaultMarket: MarketType,
    )

    val autoRefresh = JBCheckBox("启用自动刷新")
    val refreshInterval = JSpinner(SpinnerNumberModel(5, 3, 300, 1))
    val showChangePercent = JBCheckBox("显示涨跌幅")
    val defaultMarket = JComboBox(MarketType.entries.toTypedArray())
    val component: JComponent = FormBuilder.createFormBuilder()
        .addComponent(autoRefresh)
        .addLabeledComponent(JBLabel("刷新间隔（秒）："), refreshInterval)
        .addComponent(showChangePercent)
        .addLabeledComponent(JBLabel("默认市场："), defaultMarket)
        .addComponentFillVertically(JBPanel<JBPanel<*>>(), 0)
        .panel

    fun values() = Values(
        autoRefresh = autoRefresh.isSelected,
        refreshInterval = (refreshInterval.value as Number).toInt().coerceIn(3, 300),
        showChangePercent = showChangePercent.isSelected,
        defaultMarket = defaultMarket.selectedItem as MarketType,
    )

    fun reset(state: StockSettingsState) {
        autoRefresh.isSelected = state.autoRefresh
        refreshInterval.value = state.refreshInterval
        showChangePercent.isSelected = state.showChangePercent
        defaultMarket.selectedItem = state.defaultMarket
    }
}
