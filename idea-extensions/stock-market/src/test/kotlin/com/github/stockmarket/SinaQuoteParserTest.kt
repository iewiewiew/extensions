package com.github.stockmarket

import com.github.stockmarket.data.SinaQuoteParser
import com.github.stockmarket.model.MarketType
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Test

class SinaQuoteParserTest {
    @Test fun parsesCnQuote() {
        val quote = SinaQuoteParser.parse("var hq_str_sh600519=\"贵州茅台,1500,1490,1510,1520,1480,0,0,123456\";", "600519", MarketType.CN)
        assertNotNull(quote)
        assertEquals(1510.0, quote!!.price, 0.001)
        assertEquals(20.0, quote.change, 0.001)
        assertEquals("贵州茅台", quote.name)
    }

    @Test fun parsesHkQuote() {
        val quote = SinaQuoteParser.parse("var hq_str_hk00700=\"TENCENT,腾讯控股,500,495,510,490,505,10,2.02,0,0,100,200\";", "0700", MarketType.HK)
        assertEquals(505.0, quote!!.price, 0.001)
        assertEquals(2.02, quote.changePercent, 0.001)
    }

    @Test fun rejectsEmptyQuote() {
        assertEquals(null, SinaQuoteParser.parse("var hq_str_sh000000=\"\";", "000000", MarketType.CN))
    }

    @Test fun parsesAu9999Quote() {
        val response = "var hq_str_gds_AU9999=\"940.99,0,940.25,940.99,955.00,933.01,15:25:55,949.24,955.00,386404,100.00,180.00,2026-08-14,沪金99\";"
        val quote = SinaQuoteParser.parse(response, "AU9999", MarketType.PM)
        assertNotNull(quote)
        assertEquals("沪金99", quote!!.name)
        assertEquals(940.99, quote.price, 0.001)
        assertEquals(949.24, quote.previousClose, 0.001)
        assertEquals("元/克", quote.unit)
    }
}
