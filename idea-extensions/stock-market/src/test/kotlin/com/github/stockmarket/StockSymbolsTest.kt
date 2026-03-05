package com.github.stockmarket

import com.github.stockmarket.model.MarketType
import com.github.stockmarket.model.StockSymbols
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class StockSymbolsTest {
    @Test fun normalizesSupportedPrefixes() {
        assertEquals("000582", StockSymbols.normalize("sz000582"))
        assertEquals("AAPL", StockSymbols.normalize("gb_aapl"))
        assertEquals("AU9999", StockSymbols.normalize("gds_AU9999"))
        assertEquals("CN-000582", StockSymbols.id(MarketType.CN, "000582"))
    }

    @Test fun detectsPlaceholderNames() {
        assertTrue(StockSymbols.isPlaceholder("000582", "000582"))
        assertTrue(StockSymbols.isPlaceholder("of512170", "512170"))
        assertFalse(StockSymbols.isPlaceholder("北部湾港", "000582"))
    }
}
