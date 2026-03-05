package com.github.stockmarket.statusbar

import com.github.stockmarket.service.StockMarketService
import com.github.stockmarket.ui.StockDetailsDialog
import com.github.stockmarket.util.StockFormatter
import com.intellij.openapi.project.Project
import com.intellij.openapi.wm.CustomStatusBarWidget
import com.intellij.openapi.wm.StatusBar
import com.intellij.ui.components.JBLabel
import com.intellij.util.ui.JBUI
import java.awt.event.MouseAdapter
import java.awt.event.MouseEvent
import javax.swing.JComponent
import javax.swing.JMenuItem
import javax.swing.JPopupMenu
import javax.swing.ToolTipManager
import javax.swing.event.PopupMenuEvent
import javax.swing.event.PopupMenuListener

class StockStatusBarWidget(private val project: Project) : CustomStatusBarWidget, StockMarketService.Listener {
    private val service = StockMarketService.getInstance()
    private val label = JBLabel().apply { border = JBUI.Borders.empty(0, 6) }
    private val listenerDisposable = service.addListener(this)
    private var tooltipText: String? = null
    private var popupVisible = false
    init {
        label.addMouseListener(object : MouseAdapter() { override fun mouseClicked(e: MouseEvent) = showPopup() })
        update()
    }
    override fun ID() = ID
    override fun getComponent(): JComponent = label
    override fun install(statusBar: StatusBar) = Unit
    override fun dispose() = listenerDisposable.dispose()
    override fun dataChanged() = update()
    private fun update() {
        val watchlist = service.watchlist()
        val index = watchlist.firstOrNull { it.id == DEFAULT_STOCK_ID } ?: watchlist.firstOrNull()
        label.text = if (index == null) "📈 添加自选股" else "📈 ${StockFormatter.status(index, service.quote(index.id))}"
        tooltipText = StockFormatter.watchlistTooltip(watchlist) { service.quote(it.id) }
        if (!popupVisible) label.toolTipText = tooltipText
    }
    private fun showPopup() {
        if (popupVisible) return
        val watchlist = service.watchlist()
        val popup = JPopupMenu()
        watchlist.forEach { item -> popup.add(JMenuItem(StockFormatter.status(item, service.quote(item.id))).apply {
            addActionListener { StockDetailsDialog(project, item, service.quote(item.id)).show() }
        }) }
        if (watchlist.isNotEmpty()) popup.addSeparator()
        popup.add(JMenuItem("刷新行情").apply { addActionListener { service.refresh() } })
        popup.addPopupMenuListener(object : PopupMenuListener {
            override fun popupMenuWillBecomeVisible(e: PopupMenuEvent) = Unit
            override fun popupMenuWillBecomeInvisible(e: PopupMenuEvent) = restoreTooltip()
            override fun popupMenuCanceled(e: PopupMenuEvent) = restoreTooltip()
        })
        popupVisible = true
        label.toolTipText = null
        ToolTipManager.sharedInstance().unregisterComponent(label)
        popup.show(label, 0, -popup.preferredSize.height)
    }

    private fun restoreTooltip() {
        if (!popupVisible) return
        popupVisible = false
        label.toolTipText = tooltipText
        ToolTipManager.sharedInstance().registerComponent(label)
    }
    companion object {
        const val ID = "StockMarketStatusBarWidget"
        private const val DEFAULT_STOCK_ID = "CN-000001"
    }
}
