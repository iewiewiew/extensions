package com.github.stockmarket.ui

import com.github.stockmarket.data.WatchlistTransfer
import com.github.stockmarket.service.StockMarketService
import com.intellij.openapi.fileChooser.FileChooser
import com.intellij.openapi.fileChooser.FileChooserDescriptorFactory
import com.intellij.openapi.fileChooser.FileChooserFactory
import com.intellij.openapi.fileChooser.FileSaverDescriptor
import com.intellij.openapi.project.Project
import com.intellij.openapi.ui.Messages
import java.nio.file.Path
import java.time.LocalDate

object WatchlistTransferActions {
    fun importJson(project: Project) {
        val descriptor = FileChooserDescriptorFactory.createSingleFileDescriptor("json").apply {
            title = "导入自选股"
        }
        val file = FileChooser.chooseFile(descriptor, project, null) ?: return
        try {
            if (file.length > WatchlistTransfer.MAX_FILE_SIZE) throw IllegalArgumentException("文件不能超过 1 MB")
            val parsed = WatchlistTransfer.parse(file.inputStream.use { it.readBytes().toString(Charsets.UTF_8) })
            val choice = Messages.showYesNoCancelDialog(
                project,
                "读取到 ${parsed.watchlist.size} 只自选股",
                "导入自选股",
                "合并",
                "替换",
                "取消",
                Messages.getQuestionIcon(),
            )
            if (choice == Messages.CANCEL) return

            val service = StockMarketService.getInstance()
            val (imported, existingDuplicates) = if (choice == Messages.YES) {
                service.addAll(parsed.watchlist).let { it.added to it.duplicates }
            } else {
                service.replaceAll(parsed.watchlist)
                parsed.watchlist.size to 0
            }
            val skipped = parsed.invalidCount + parsed.duplicateCount + parsed.truncatedCount + existingDuplicates
            val suffix = if (skipped > 0) "，跳过 $skipped 只" else ""
            Messages.showInfoMessage(project, "已导入 $imported 只$suffix", "导入完成")
        } catch (error: Exception) {
            Messages.showErrorDialog(project, "导入失败：${error.message ?: "文件格式无效"}", "导入自选股")
        }
    }

    fun exportJson(project: Project) {
        val watchlist = StockMarketService.getInstance().watchlist()
        if (watchlist.isEmpty()) {
            Messages.showWarningDialog(project, "暂无自选股可导出", "导出自选股")
            return
        }
        val descriptor = FileSaverDescriptor("导出自选股", "", "json")
        val dialog = FileChooserFactory.getInstance().createSaveFileDialog(descriptor, project)
        val fileName = "stock-watchlist-${LocalDate.now()}.json"
        val target = dialog.save(Path.of(System.getProperty("user.home")), fileName) ?: return
        try {
            target.file.writeText(WatchlistTransfer.stringify(watchlist), Charsets.UTF_8)
            Messages.showInfoMessage(project, "已导出 ${watchlist.size} 只自选股", "导出完成")
        } catch (error: Exception) {
            Messages.showErrorDialog(project, "导出失败：${error.message ?: "无法写入文件"}", "导出自选股")
        }
    }
}
