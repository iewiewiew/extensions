package com.github.stockmarket.ui

import com.github.stockmarket.data.SinaCodeMapper
import com.github.stockmarket.model.StockSearchResult
import com.github.stockmarket.model.StockSymbols
import com.github.stockmarket.model.WatchlistItem
import com.github.stockmarket.service.StockMarketService
import com.github.stockmarket.service.StockSettingsState
import com.intellij.openapi.progress.ProgressManager
import com.intellij.openapi.project.Project
import com.intellij.openapi.ui.Messages

object StockDialogs {
    fun searchAndAdd(project: Project) {
        val query = Messages.showMultilineInputDialog(
            project,
            "输入股票名称或代码；批量添加时每行一个，也支持空格、逗号分隔",
            "搜索并添加自选股",
            "",
            Messages.getQuestionIcon(),
            null,
        ) ?: return
        if (query.isBlank()) return
        val queries = query.split(Regex("[\\s,，;；]+"))
            .map(String::trim).filter(String::isNotEmpty).distinct()
        if (queries.size > 1) {
            batchAdd(project, queries)
            return
        }
        searchSingle(project, queries.single())
    }

    private fun searchSingle(project: Project, query: String) {
        val results = searchWithProgress(project, query, "正在搜索行情…")
        if (results.isEmpty()) {
            val confirmed = Messages.showYesNoDialog(
                project,
                "未查询到“$query”的股票名称，是否仍按该代码添加？",
                "未找到搜索结果",
                "仍然添加",
                "取消",
                Messages.getWarningIcon(),
            )
            if (confirmed != Messages.YES) return
            val market = SinaCodeMapper.directMarket(query, StockSettingsState.getInstance().defaultMarket)
            val symbol = StockSymbols.stripPrefix(query)
            add(project, WatchlistItem(symbol = symbol, name = symbol, marketType = market))
            return
        }
        val labels = results.map { it.toString() }.toTypedArray()
        val selected = Messages.showEditableChooseDialog("选择要添加的股票", "搜索结果", Messages.getQuestionIcon(), labels, labels.first(), null) ?: return
        val result = results.getOrNull(labels.indexOf(selected)) ?: return
        add(project, result.toWatchlistItem())
    }

    private fun batchAdd(project: Project, queries: List<String>) {
        val resolved = mutableListOf<WatchlistItem>()
        val failed = mutableListOf<String>()
        ProgressManager.getInstance().runProcessWithProgressSynchronously({
            queries.forEach { query ->
                val results = StockMarketService.getInstance().search(query)
                val exact = results.firstOrNull { result ->
                    result.symbol.equals(StockSymbols.stripPrefix(query), true) ||
                        result.sinaCode.equals(query, true)
                } ?: results.firstOrNull()
                if (exact == null) failed.add(query)
                else resolved.add(exact.toWatchlistItem())
            }
        }, "正在批量查询 ${queries.size} 只股票…", true, project)

        val result = StockMarketService.getInstance().addAll(resolved)
        val summary = buildString {
            append("成功添加 ${result.added} 只股票")
            if (result.duplicates > 0) append("，已存在 ${result.duplicates} 只")
            if (failed.isNotEmpty()) append("\n未找到：${failed.joinToString("、")}")
        }
        Messages.showInfoMessage(project, summary, "批量添加完成")
    }

    private fun searchWithProgress(project: Project, query: String, title: String): List<StockSearchResult> {
        var results = emptyList<StockSearchResult>()
        ProgressManager.getInstance().runProcessWithProgressSynchronously(
            { results = StockMarketService.getInstance().search(query) }, title, true, project
        )
        return results
    }

    fun edit(project: Project, item: WatchlistItem) {
        val symbol = Messages.showInputDialog(project, "股票代码", "编辑自选股", Messages.getQuestionIcon(), item.symbol, null) ?: return
        val name = Messages.showInputDialog(project, "股票名称", "编辑自选股", Messages.getQuestionIcon(), item.name, null) ?: return
        val label = Messages.showInputDialog(project, "状态栏简称（可留空）", "编辑自选股", Messages.getQuestionIcon(), item.label.orEmpty(), null)
        val updated = item.copy(symbol = symbol, name = name, label = label)
        if (!StockMarketService.getInstance().update(item.id, updated)) Messages.showWarningDialog(project, "该股票已存在", "无法保存")
    }

    private fun add(project: Project, item: WatchlistItem) {
        if (!StockMarketService.getInstance().add(item)) Messages.showWarningDialog(project, "该股票已在自选股中", "无法添加")
    }
}
