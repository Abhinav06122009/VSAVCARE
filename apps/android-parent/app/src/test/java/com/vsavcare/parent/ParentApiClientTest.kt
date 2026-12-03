package com.vsavcare.parent

import com.vsavcare.parent.network.ParentApiClient
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ParentApiClientTest {

    @Test
    fun normalizeBaseUrl_trimsWhitespaceAndTrailingSlash() {
        assertEquals("http://192.168.1.2:4000", ParentApiClient.normalizeBaseUrl("  http://192.168.1.2:4000/  "))
    }

    @Test
    fun parseDevicesJson_extractsBoundDeviceFields() {
        val json = """
            {
              "devices": [
                {"id":"d1","name":"Pixel 8","platform":"android","isOnline":true,"batteryLevel":85}
              ]
            }
        """.trimIndent()
        val list = ParentApiClient.parseDevicesJson(json)
        assertEquals(1, list.size)
        assertEquals("Pixel 8", list[0].name)
        assertTrue(list[0].isOnline)
        assertEquals(85, list[0].battery)
    }

    @Test
    fun parseWeeklyReportJson_extractsSummaryMetrics() {
        val json = """
            {
              "report": {
                "totalScreenMinutes": 210,
                "dailyAverageMinutes": 30,
                "blockedWebCount": 4,
                "safetyAlertsCount": 2
              }
            }
        """.trimIndent()
        val rep = ParentApiClient.parseWeeklyReportJson(json)
        assertEquals(210, rep.totalMinutes)
        assertEquals(30, rep.dailyAvg)
        assertEquals(4, rep.blockedWeb)
        assertEquals(2, rep.safetyAlerts)
    }
}
