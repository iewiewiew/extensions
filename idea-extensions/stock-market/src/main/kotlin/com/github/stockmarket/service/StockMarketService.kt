package com.github.stockmarket.service

import com.github.stockmarket.data.StockRepository
import com.github.stockmarket.model.StockQuote
import com.github.stockmarket.model.StockSymbols
import com.github.stockmarket.model.WatchlistItem
import com.intellij.openapi.Disposable
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.components.Service
import com.intellij.util.concurrency.AppExecutorUtil
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

@Service(Service.Level.APP)
class StockMarketService : Disposable {
    interface Listener {
        fun dataChanged() {}
        fun refreshFailed(message: String) {}
    }

    private val settings get() = StockSettingsState.getInstance()
    private val repository = StockRepository()
    private val quotes = ConcurrentHashMap<String, StockQuote>()
    private val listeners = CopyOnWriteArrayList<Listener>()
    private val refreshing = AtomicBoolean(false)
    private var scheduled: ScheduledFuture<*>? = null

    init {
        reschedule()
        refresh()
    }

    fun watchlist(): List<WatchlistItem> = settings.watchlist.map { it.copy() }
    fun quote(id: String): StockQuote? = quotes[id]
    fun isRefreshing(): Boolean = refreshing.get()

    fun addListener(listener: Listener): Disposable {
        listeners.add(listener)
        return Disposable { listeners.remove(listener) }
    }

    fun add(item: WatchlistItem): Boolean {
        return addAll(listOf(item)).added == 1
    }

    data class AddResult(val added: Int, val duplicates: Int)

    fun addAll(items: List<WatchlistItem>): AddResult {
        var added = 0
        var duplicates = 0
        val existingIds = settings.watchlist.mapTo(mutableSetOf()) { it.id }
        items.forEach { source ->
            val item = source.normalized()
            if (!existingIds.add(item.id)) {
                duplicates++
            } else {
                settings.watchlist.add(item)
                settings.selectedStockId = item.id
                added++
            }
        }
        if (added > 0) {
            fireChanged()
            refresh()
        }
        return AddResult(added, duplicates)
    }

    fun update(oldId: String, item: WatchlistItem): Boolean {
        val normalized = item.normalized()
        if (settings.watchlist.any { it.id == normalized.id && it.id != oldId }) return false
        val index = settings.watchlist.indexOfFirst { it.id == oldId }
        if (index < 0) return false
        settings.watchlist[index] = normalized
        quotes.remove(oldId)
        settings.selectedStockId = normalized.id
        fireChanged()
        refresh()
        return true
    }

    fun replaceAll(items: List<WatchlistItem>) {
        val normalized = items.map { it.copy().normalized() }.distinctBy { it.id }.take(500)
        settings.watchlist.clear()
        settings.watchlist.addAll(normalized)
        settings.selectedStockId = normalized.firstOrNull()?.id.orEmpty()
        quotes.clear()
        fireChanged()
        refresh()
    }

    fun remove(id: String) {
        settings.watchlist.removeIf { it.id == id }
        quotes.remove(id)
        if (settings.selectedStockId == id) settings.selectedStockId = settings.watchlist.firstOrNull()?.id.orEmpty()
        fireChanged()
    }

    fun move(id: String, targetIndex: Int): Boolean {
        val fromIndex = settings.watchlist.indexOfFirst { it.id == id }
        if (fromIndex < 0) return false
        val item = settings.watchlist.removeAt(fromIndex)
        val adjustedTarget = if (targetIndex > fromIndex) targetIndex - 1 else targetIndex
        val destination = adjustedTarget.coerceIn(0, settings.watchlist.size)
        settings.watchlist.add(destination, item)
        fireChanged()
        return true
    }

    fun refresh() {
        if (!refreshing.compareAndSet(false, true)) return
        val snapshot = watchlist()
        AppExecutorUtil.getAppExecutorService().execute {
            try {
                val result = repository.fetchQuotes(snapshot)
                if (result.isNotEmpty()) {
                    quotes.putAll(result)
                    repairPlaceholderNames(result)
                }
                if (snapshot.isNotEmpty() && result.isEmpty()) fireFailure("未获取到行情，请检查网络或稍后重试")
            } catch (error: Exception) {
                fireFailure(error.message ?: "行情刷新失败")
            } finally {
                refreshing.set(false)
                fireChanged()
            }
        }
    }

    fun search(query: String) = repository.search(query)

    private fun repairPlaceholderNames(result: Map<String, StockQuote>) {
        settings.watchlist.forEach { item ->
            val quoteName = result[item.id]?.name?.trim().orEmpty()
            if (quoteName.isNotEmpty() && StockSymbols.isPlaceholder(item.name, item.symbol) && quoteName != item.name) {
                item.name = quoteName
            }
        }
    }

    fun settingsChanged() {
        settings.refreshInterval = settings.refreshInterval.coerceIn(3, 300)
        reschedule()
        fireChanged()
        if (settings.autoRefresh) refresh()
    }

    private fun reschedule() {
        scheduled?.cancel(false)
        scheduled = null
        if (settings.autoRefresh) {
            scheduled = AppExecutorUtil.getAppScheduledExecutorService().scheduleWithFixedDelay(
                { refresh() }, settings.refreshInterval.toLong(), settings.refreshInterval.toLong(), TimeUnit.SECONDS
            )
        }
    }

    private fun fireChanged() = ApplicationManager.getApplication().invokeLater {
        if (!ApplicationManager.getApplication().isDisposed) {
            listeners.forEach(Listener::dataChanged)
        }
    }

    private fun fireFailure(message: String) = ApplicationManager.getApplication().invokeLater {
        if (!ApplicationManager.getApplication().isDisposed) {
            listeners.forEach { it.refreshFailed(message) }
        }
    }

    override fun dispose() {
        scheduled?.cancel(true)
        listeners.clear()
    }

    companion object {
        fun getInstance(): StockMarketService = ApplicationManager.getApplication().getService(StockMarketService::class.java)
    }
}
