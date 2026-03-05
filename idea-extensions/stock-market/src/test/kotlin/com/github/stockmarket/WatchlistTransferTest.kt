package com.github.stockmarket

import com.github.stockmarket.data.WatchlistTransfer
import com.github.stockmarket.model.MarketType
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Test
import java.nio.file.Path
import java.time.Instant

class WatchlistTransferTest {
    @Test
    fun `parses shared fixture and exports canonical format`() {
        val fixture = Path.of("../../docs/tmp/fixtures/watchlist-v1.json").toFile().readText()
        val parsed = WatchlistTransfer.parse(fixture)

        assertEquals(5, parsed.watchlist.size)
        assertEquals("00700", parsed.watchlist[2].symbol)
        assertEquals(MarketType.PM, parsed.watchlist.last().marketType)

        val exported = WatchlistTransfer.stringify(parsed.watchlist, Instant.parse("2026-11-08T10:30:00Z"))
        assertFalse(exported.contains("showTemperature"))
        assertEquals(5, WatchlistTransfer.parse(exported).watchlist.size)
    }

    @Test
    fun `supports legacy chrome fixture`() {
        val fixture = Path.of("../../docs/tmp/fixtures/watchlist-chrome-legacy.json").toFile().readText()
        val parsed = WatchlistTransfer.parse(fixture)

        assertEquals(listOf("600519", "000582", "XAU"), parsed.watchlist.map { it.symbol })
    }

    @Test
    fun `rejects unsupported version`() {
        assertThrows(IllegalArgumentException::class.java) {
            WatchlistTransfer.parse("""{"format":"stock-market-watchlist","version":2,"watchlist":[]}""")
        }
    }

    @Test
    fun `rejects fixture without valid items`() {
        val fixture = Path.of("../../docs/tmp/fixtures/watchlist-invalid.json").toFile().readText()
        assertThrows(IllegalArgumentException::class.java) { WatchlistTransfer.parse(fixture) }
    }
}
