package com.github.stockmarket

import com.github.stockmarket.data.SinaSearchParser
import com.github.stockmarket.model.MarketType
import org.junit.Assert.assertEquals
import org.junit.Test

class SinaSearchParserTest {
    @Test fun parsesAndDeduplicatesSuggestions() {
        val text = "var suggestdata=\"sh600519,11,600519,sh600519,贵州茅台;hk00700,31,00700,hk00700,腾讯控股\";"
        val result = SinaSearchParser.parse(text)
        assertEquals(2, result.size)
        assertEquals(MarketType.CN, result[0].marketType)
        assertEquals(MarketType.HK, result[1].marketType)
        assertEquals("贵州茅台", result[0].name)
        assertEquals("腾讯控股", result[1].name)
        assertEquals("600519", result[0].symbol)
        assertEquals("700", result[1].symbol)
    }

    @Test fun parsesEtfNameFromDisplayNameColumn() {
        val text = "var suggestdata=\"of512170,22,512170,of512170,医疗ETF华宝,,医疗ETF华宝,99,1,,,\";"
        val result = SinaSearchParser.parse(text).single()
        assertEquals("医疗ETF华宝", result.name)
        assertEquals("sh512170", result.sinaCode)
        assertEquals("512170", result.symbol)
    }

    @Test fun preservesLeadingZerosForCnStocks() {
        val text = "var suggestdata=\"sz000528,11,000528,sz000528,柳工\";"
        val result = SinaSearchParser.parse(text).single()
        assertEquals("000528", result.symbol)
        assertEquals("sz000528", result.sinaCode)
    }
}
