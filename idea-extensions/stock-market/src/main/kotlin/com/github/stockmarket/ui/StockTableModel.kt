package com.github.stockmarket.ui

import com.github.stockmarket.model.StockQuote
import com.github.stockmarket.model.WatchlistItem
import com.github.stockmarket.util.StockFormatter
import javax.swing.table.AbstractTableModel

class StockTableModel(private val showChangePercent: () -> Boolean) : AbstractTableModel() {
    data class Row(val item: WatchlistItem, val quote: StockQuote?)
    data class NumericCell(val text: String, val number: Double?) : Comparable<NumericCell> {
        override fun compareTo(other: NumericCell): Int = when {
            number == null && other.number == null -> 0
            number == null -> -1
            other.number == null -> 1
            else -> number.compareTo(other.number)
        }

        override fun toString(): String = text
    }

    private val columns = arrayOf("名称", "现价", "涨跌幅")
    var rows: List<Row> = emptyList()
        private set

    fun update(value: List<Row>) {
        rows = value
        fireTableDataChanged()
    }
    override fun getRowCount() = rows.size
    override fun getColumnCount() = columns.size
    override fun getColumnName(column: Int) = columns[column]
    override fun getColumnClass(columnIndex: Int): Class<*> =
        if (columnIndex == 0) String::class.java else NumericCell::class.java
    override fun isCellEditable(rowIndex: Int, columnIndex: Int) = false
    override fun getValueAt(rowIndex: Int, columnIndex: Int): Any {
        val row = rows[rowIndex]
        val q = row.quote
        return when (columnIndex) {
            0 -> row.item.label?.takeIf { it.isNotBlank() } ?: row.item.name
            1 -> NumericCell(q?.let { StockFormatter.price(it.price, it.unit) } ?: "--", q?.price)
            else -> NumericCell(
                if (showChangePercent()) q?.let { StockFormatter.percent(it.changePercent) } ?: "--" else "隐藏",
                q?.changePercent,
            )
        }
    }
}
