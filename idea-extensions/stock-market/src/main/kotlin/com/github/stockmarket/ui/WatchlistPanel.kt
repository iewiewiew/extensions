package com.github.stockmarket.ui

import com.github.stockmarket.service.StockMarketService
import com.github.stockmarket.service.StockSettingsState
import com.github.stockmarket.util.StockFormatter
import com.intellij.openapi.Disposable
import com.intellij.openapi.options.ShowSettingsUtil
import com.intellij.openapi.project.Project
import com.intellij.openapi.ui.Messages
import com.intellij.ui.components.JBLabel
import com.intellij.ui.components.JBPanel
import com.intellij.ui.components.JBScrollPane
import com.intellij.ui.table.JBTable
import com.intellij.util.ui.JBUI
import java.awt.BorderLayout
import java.awt.Component
import java.awt.FlowLayout
import java.awt.event.MouseAdapter
import java.awt.event.MouseEvent
import java.awt.datatransfer.DataFlavor
import java.awt.datatransfer.StringSelection
import java.awt.datatransfer.Transferable
import javax.swing.JButton
import javax.swing.JComponent
import javax.swing.JMenuItem
import javax.swing.JPopupMenu
import javax.swing.JScrollPane
import javax.swing.JTable
import javax.swing.ToolTipManager
import javax.swing.DropMode
import javax.swing.TransferHandler
import javax.swing.ListSelectionModel
import javax.swing.table.DefaultTableCellRenderer
import javax.swing.table.TableRowSorter

class WatchlistPanel(private val project: Project) : JBPanel<WatchlistPanel>(BorderLayout()), Disposable, StockMarketService.Listener {
    private val service = StockMarketService.getInstance()
    private val model = StockTableModel { StockSettingsState.getInstance().showChangePercent }
    private val table = object : JBTable(model) {
        override fun getToolTipText(event: MouseEvent): String? {
            val viewRow = rowAtPoint(event.point)
            if (viewRow < 0) return null
            val row = this@WatchlistPanel.model.rows.getOrNull(convertRowIndexToModel(viewRow)) ?: return null
            return StockFormatter.tooltip(row.item, row.quote)
        }
    }
    private val status = JBLabel("就绪")
    private val listenerDisposable = service.addListener(this)

    init {
        border = JBUI.Borders.empty(8)
        configureTable()
        add(createToolbar(), BorderLayout.NORTH)
        add(createScrollPane(), BorderLayout.CENTER)
        add(status, BorderLayout.SOUTH)
        updateRows()
    }

    private fun createToolbar() = JBPanel<JBPanel<*>>(FlowLayout(FlowLayout.LEFT, 6, 0)).apply {
        add(JButton("搜索添加").apply { addActionListener { StockDialogs.searchAndAdd(project) } })
        add(JButton("导入").apply { addActionListener { WatchlistTransferActions.importJson(project) } })
        add(JButton("导出").apply { addActionListener { WatchlistTransferActions.exportJson(project) } })
        add(JButton("刷新").apply { addActionListener { refresh() } })
        add(JButton("设置").apply {
            addActionListener { ShowSettingsUtil.getInstance().showSettingsDialog(project, "Stock Market") }
        })
    }

    private fun configureTable() = table.apply {
        emptyText.text = "暂无自选股，点击“搜索添加”"
        rowSorter = TableRowSorter(model).apply { setSortable(0, false) }
        tableHeader.toolTipText = "点击现价或涨跌幅排序；拖拽时恢复手动顺序"
        selectionModel.selectionMode = ListSelectionModel.SINGLE_SELECTION
        dragEnabled = true
        dropMode = DropMode.INSERT_ROWS
        transferHandler = WatchlistRowTransferHandler()
        autoResizeMode = JTable.AUTO_RESIZE_LAST_COLUMN
        val columnWidths = intArrayOf(82, 90, 90)
        columnWidths.forEachIndexed { index, width ->
            columnModel.getColumn(index).apply {
                minWidth = JBUI.scale(if (index == 0) 64 else 72)
                preferredWidth = JBUI.scale(width)
            }
        }
        val changeRenderer = ChangeColorRenderer()
        columnModel.getColumn(1).cellRenderer = changeRenderer
        columnModel.getColumn(2).cellRenderer = changeRenderer
        setShowGrid(false)
        toolTipText = ""
        ToolTipManager.sharedInstance().registerComponent(this)
        addMouseListener(object : MouseAdapter() {
            override fun mousePressed(e: MouseEvent) = showContextMenu(e)
            override fun mouseReleased(e: MouseEvent) = showContextMenu(e)
        })
    }

    private fun createScrollPane() = JBScrollPane(table).apply {
        horizontalScrollBarPolicy = JScrollPane.HORIZONTAL_SCROLLBAR_AS_NEEDED
        verticalScrollBarPolicy = JScrollPane.VERTICAL_SCROLLBAR_AS_NEEDED
    }

    private fun refresh() {
        status.text = "正在刷新…"
        service.refresh()
    }

    private fun showContextMenu(e: MouseEvent) {
        if (!e.isPopupTrigger) return
        val row = table.rowAtPoint(e.point)
        if (row < 0) return
        table.setRowSelectionInterval(row, row)
        createContextMenu().show(table, e.x, e.y)
    }

    private fun createContextMenu() = JPopupMenu().apply {
        add(JMenuItem("编辑").apply { addActionListener { selected()?.let { StockDialogs.edit(project, it.item) } } })
        add(JMenuItem("删除").apply { addActionListener { removeSelected() } })
    }

    private fun selected(): StockTableModel.Row? {
        val view = table.selectedRow
        return if (view < 0) null else model.rows.getOrNull(table.convertRowIndexToModel(view))
    }
    private fun removeSelected() {
        val row = selected() ?: return
        val confirmed = Messages.showYesNoDialog(
            project,
            "确定从自选股删除 ${row.item.name}（${row.item.symbol}）？",
            "删除自选股",
            Messages.getWarningIcon(),
        )
        if (confirmed == Messages.YES) service.remove(row.item.id)
    }
    private fun updateRows() {
        model.update(service.watchlist().map { StockTableModel.Row(it, service.quote(it.id)) })
        status.text = if (service.isRefreshing()) "正在刷新…" else "共 ${model.rowCount} 只自选股"
    }
    override fun dataChanged() = updateRows()
    override fun refreshFailed(message: String) { status.text = message }
    override fun dispose() = listenerDisposable.dispose()
    fun component(): JComponent = this

    private inner class ChangeColorRenderer : DefaultTableCellRenderer() {
        override fun getTableCellRendererComponent(
            table: JTable,
            value: Any?,
            isSelected: Boolean,
            hasFocus: Boolean,
            row: Int,
            column: Int,
        ): Component {
            val component = super.getTableCellRendererComponent(table, value, isSelected, hasFocus, row, column)
            val quote = model.rows.getOrNull(table.convertRowIndexToModel(row))?.quote
            quote?.let { StockFormatter.trendColor(it.changePercent) }?.let { foreground = it }
            return component
        }
    }

    private inner class WatchlistRowTransferHandler : TransferHandler() {
        override fun getSourceActions(component: JComponent): Int = MOVE

        override fun createTransferable(component: JComponent): Transferable? {
            val selected = selected() ?: return null
            // 拖拽会修改持久化的手动顺序，因此先退出临时排序状态
            table.rowSorter.sortKeys = emptyList()
            return StringSelection(selected.item.id)
        }

        override fun canImport(support: TransferSupport): Boolean =
            support.isDrop && support.isDataFlavorSupported(DataFlavor.stringFlavor)

        override fun importData(support: TransferSupport): Boolean {
            if (!canImport(support)) return false
            val stockId = runCatching {
                support.transferable.getTransferData(DataFlavor.stringFlavor) as String
            }.getOrNull() ?: return false
            val dropRow = (support.dropLocation as? JTable.DropLocation)?.row ?: return false
            return service.move(stockId, dropRow)
        }
    }

}
