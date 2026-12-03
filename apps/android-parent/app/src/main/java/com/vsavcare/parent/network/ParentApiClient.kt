package com.vsavcare.parent.network

import android.content.Context
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject

data class DeviceSummary(val id: String, val name: String, val platform: String, val isOnline: Boolean, val battery: Int)
data class UnlockRequestItem(val id: String, val appName: String, val reason: String, val minutes: Int, val status: String)
data class WeeklySummary(val totalMinutes: Int, val dailyAvg: Int, val blockedWeb: Int, val safetyAlerts: Int)

object ParentApiClient {
    private val jsonMedia = "application/json; charset=utf-8".toMediaType()
    private val http = OkHttpClient()

    var baseUrl: String = "http://192.168.1.2:4000"
    var jwtToken: String? = null

    fun normalizeBaseUrl(raw: String): String = raw.trim().trimEnd('/')

    fun initSession(context: Context) {
        val prefs = context.getSharedPreferences("vsavcare_parent_prefs", Context.MODE_PRIVATE)
        baseUrl = prefs.getString("server_url", baseUrl) ?: baseUrl
        jwtToken = prefs.getString("parent_jwt", null)
    }

    fun saveBaseUrl(context: Context, url: String) {
        val clean = normalizeBaseUrl(url)
        baseUrl = clean
        context.getSharedPreferences("vsavcare_parent_prefs", Context.MODE_PRIVATE)
            .edit().putString("server_url", clean).apply()
    }

    private fun saveToken(context: Context, token: String) {
        jwtToken = token
        context.getSharedPreferences("vsavcare_parent_prefs", Context.MODE_PRIVATE)
            .edit().putString("parent_jwt", token).apply()
    }

    fun login(context: Context, email: String, password: String): Result<String> = runCatching {
        val body = JSONObject().apply {
            put("email", email)
            put("password", password)
        }
        val req = Request.Builder()
            .url("$baseUrl/api/auth/login")
            .post(body.toString().toRequestBody(jsonMedia))
            .build()
        http.newCall(req).execute().use { res ->
            val raw = res.body?.string().orEmpty()
            require(res.isSuccessful) { raw }
            val token = JSONObject(raw).getString("token")
            saveToken(context, token)
            token
        }
    }

    fun registerPushToken(fcmToken: String) {
        val token = jwtToken ?: return
        Thread {
            try {
                val body = JSONObject().apply {
                    put("platform", "android")
                    put("fcmToken", fcmToken)
                }
                val req = Request.Builder()
                    .url("$baseUrl/api/parent/push-token")
                    .addHeader("Authorization", "Bearer $token")
                    .post(body.toString().toRequestBody(jsonMedia))
                    .build()
                http.newCall(req).execute().close()
            } catch (_: Exception) {
            }
        }.start()
    }

    fun parseDevicesJson(raw: String): List<DeviceSummary> {
        val arr: JSONArray = JSONObject(raw).getJSONArray("devices")
        return (0 until arr.length()).map { i ->
            val o = arr.getJSONObject(i)
            DeviceSummary(o.getString("id"), o.getString("name"), o.getString("platform"), o.getBoolean("isOnline"), o.getInt("batteryLevel"))
        }
    }

    fun parseUnlockRequestsJson(raw: String): List<UnlockRequestItem> {
        val arr = JSONObject(raw).getJSONArray("requests")
        return (0 until arr.length()).map { i ->
            val o = arr.getJSONObject(i)
            UnlockRequestItem(
                o.getString("id"),
                o.getString("app_name"),
                o.getString("reason"),
                o.getInt("requested_minutes"),
                o.getString("status")
            )
        }
    }

    fun parseWeeklyReportJson(raw: String): WeeklySummary {
        val rep = JSONObject(raw).getJSONObject("report")
        return WeeklySummary(
            rep.getInt("totalScreenMinutes"),
            rep.getInt("dailyAverageMinutes"),
            rep.getInt("blockedWebCount"),
            rep.getInt("safetyAlertsCount")
        )
    }

    fun fetchDevices(): Result<List<DeviceSummary>> = runCatching {
        val token = jwtToken ?: error("Not logged in")
        val req = Request.Builder().url("$baseUrl/api/devices").addHeader("Authorization", "Bearer $token").get().build()
        http.newCall(req).execute().use { res -> parseDevicesJson(res.body?.string().orEmpty()) }
    }

    fun generatePairingCode(): Result<String> = runCatching {
        val token = jwtToken ?: error("Not logged in")
        val req = Request.Builder().url("$baseUrl/api/pairing/codes").addHeader("Authorization", "Bearer $token").post("{}".toRequestBody(jsonMedia)).build()
        http.newCall(req).execute().use { res -> JSONObject(res.body?.string().orEmpty()).getString("code") }
    }

    fun setInstantBlock(deviceId: String, mode: String): Result<Unit> = runCatching {
        val token = jwtToken ?: error("Not logged in")
        val req = Request.Builder()
            .url("$baseUrl/api/devices/$deviceId/instant-block")
            .addHeader("Authorization", "Bearer $token")
            .post(JSONObject().apply { put("mode", mode) }.toString().toRequestBody(jsonMedia))
            .build()
        http.newCall(req).execute().close()
    }

    fun setStudyFocusMode(deviceId: String, enabled: Boolean): Result<Unit> = runCatching {
        val token = jwtToken ?: error("Not logged in")
        val req = Request.Builder()
            .url("$baseUrl/api/devices/$deviceId/policy")
            .addHeader("Authorization", "Bearer $token")
            .put(JSONObject().apply { put("studyFocusModeEnabled", enabled) }.toString().toRequestBody(jsonMedia))
            .build()
        http.newCall(req).execute().close()
    }

    fun fetchUnlockRequests(): Result<List<UnlockRequestItem>> = runCatching {
        val token = jwtToken ?: error("Not logged in")
        val req = Request.Builder().url("$baseUrl/api/unlock-requests").addHeader("Authorization", "Bearer $token").get().build()
        http.newCall(req).execute().use { res -> parseUnlockRequestsJson(res.body?.string().orEmpty()) }
    }

    fun resolveUnlockRequest(requestId: String, status: String): Result<Unit> = runCatching {
        val token = jwtToken ?: error("Not logged in")
        val req = Request.Builder()
            .url("$baseUrl/api/unlock-requests/$requestId")
            .addHeader("Authorization", "Bearer $token")
            .patch(JSONObject().apply { put("status", status) }.toString().toRequestBody(jsonMedia))
            .build()
        http.newCall(req).execute().close()
    }

    fun fetchWeeklyReport(deviceId: String): Result<WeeklySummary> = runCatching {
        val token = jwtToken ?: error("Not logged in")
        val req = Request.Builder().url("$baseUrl/api/devices/$deviceId/weekly-report").addHeader("Authorization", "Bearer $token").get().build()
        http.newCall(req).execute().use { res -> parseWeeklyReportJson(res.body?.string().orEmpty()) }
    }
}
