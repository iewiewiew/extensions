package com.github.stockmarket

import com.github.stockmarket.util.StockFormatter
import org.junit.Assert.assertEquals
import org.junit.Test

class StockFormatterTest {
    @Test fun formatsSignedPercentage() {
        assertEquals("+1.23%", StockFormatter.percent(1.234))
        assertEquals("-0.50%", StockFormatter.percent(-0.5))
    }
}
