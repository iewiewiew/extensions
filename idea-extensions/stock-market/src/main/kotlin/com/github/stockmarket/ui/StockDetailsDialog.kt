package com.github.stockmarket.ui

import com.github.stockmarket.model.StockQuote
import com.github.stockmarket.model.WatchlistItem
import com.github.stockmarket.util.StockFormatter
import com.intellij.openapi.project.Project
import com.intellij.openapi.ui.DialogWrapper
import com.intellij.ui.components.JBLabel
import com.intellij.ui.components.JBPanel
import com.intellij.util.ui.FormBuilder
import java.awt.BorderLayout
import javax.swing.JComponent

class StockDetailsDialog(project: Project?, item: WatchlistItem, quote: StockQuote?) : DialogWrapper(project) {
    private val panel: JComponent
    init {
        title = "${item.name} (${item.symbol}) 行情详情"
        panel = if (quote == null) JBPanel<JBPanel<*>>(BorderLayout()).apply { add(JBLabel("暂无行情数据，请刷新后重试")) }
        else FormBuilder.createFormBuilder()
            .addLabeledComponent("现价：", JBLabel("${StockFormatter.price(quote.price, quote.unit)} ${quote.unit.orEmpty()}"))
            .addLabeledComponent("涨跌：", JBLabel("${StockFormatter.change(quote.change)} (${StockFormatter.percent(quote.changePercent)})"))
            .addLabeledComponent("今开：", JBLabel(StockFormatter.price(quote.open)))
            .addLabeledComponent("最高：", JBLabel(StockFormatter.price(quote.high)))
            .addLabeledComponent("最低：", JBLabel(StockFormatter.price(quote.low)))
            .addLabeledComponent("昨收：", JBLabel(StockFormatter.price(quote.previousClose)))
            .addLabeledComponent("成交量：", JBLabel(StockFormatter.volume(quote.volume)))
            .addLabeledComponent("更新时间：", JBLabel(StockFormatter.time(quote)))
            .panel
        init()
    }
    override fun createCenterPanel(): JComponent = panel
}
