package com.github.stockmarket.statusbar

import com.intellij.openapi.project.Project
import com.intellij.openapi.wm.StatusBar
import com.intellij.openapi.wm.StatusBarWidget
import com.intellij.openapi.wm.StatusBarWidgetFactory

class StockStatusBarWidgetFactory : StatusBarWidgetFactory {
    override fun getId() = StockStatusBarWidget.ID
    override fun getDisplayName() = "Stock Market"
    override fun isAvailable(project: Project) = true
    override fun createWidget(project: Project): StatusBarWidget = StockStatusBarWidget(project)
    override fun disposeWidget(widget: StatusBarWidget) = widget.dispose()
    override fun canBeEnabledOn(statusBar: StatusBar) = true
}
