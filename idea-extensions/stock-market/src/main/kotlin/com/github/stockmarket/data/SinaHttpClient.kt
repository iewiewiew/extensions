package com.github.stockmarket.data

import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.nio.charset.Charset
import java.time.Duration

internal class SinaHttpClient(
    private val client: HttpClient = HttpClient.newBuilder()
        .connectTimeout(CONNECT_TIMEOUT)
        .build(),
) {
    fun get(url: String): String {
        val request = HttpRequest.newBuilder(URI.create(url))
            .timeout(REQUEST_TIMEOUT)
            .header("Accept", "*/*")
            .header("Referer", REFERER)
            .header("User-Agent", USER_AGENT)
            .GET()
            .build()
        val response = client.send(request, HttpResponse.BodyHandlers.ofByteArray())
        require(response.statusCode() == 200) { "新浪财经接口返回 HTTP ${response.statusCode()}" }
        return String(response.body(), RESPONSE_CHARSET)
    }

    private companion object {
        val CONNECT_TIMEOUT: Duration = Duration.ofSeconds(6)
        val REQUEST_TIMEOUT: Duration = Duration.ofSeconds(10)
        val RESPONSE_CHARSET: Charset = Charset.forName("GB18030")
        const val REFERER = "https://finance.sina.com.cn/"
        const val USER_AGENT = "Mozilla/5.0 StockMarketIntelliJPlugin/0.1"
    }
}
