package com.github.stockmarket

import com.github.stockmarket.data.SinaCodeMapper
import com.github.stockmarket.model.MarketType
import org.junit.Assert.assertEquals
import org.junit.Test

class SinaCodeMapperTest {
    @Test fun mapsMarkets() {
        assertEquals("sh000001", SinaCodeMapper.toSinaCode("000001", MarketType.CN))
        assertEquals("sz000858", SinaCodeMapper.toSinaCode("000858", MarketType.CN))
        assertEquals("hk00700", SinaCodeMapper.toSinaCode("0700", MarketType.HK))
        assertEquals("gb_AAPL", SinaCodeMapper.toSinaCode("aapl", MarketType.US))
        assertEquals("hf_XAU", SinaCodeMapper.toSinaCode("黄金", MarketType.PM))
        assertEquals("gds_AU9999", SinaCodeMapper.toSinaCode("AU9999", MarketType.PM))
        assertEquals(MarketType.PM, SinaCodeMapper.directMarket("AU9999", MarketType.CN))
    }
}
