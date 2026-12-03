package com.vsavcare.parent.network

import android.content.Context
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject

data class DeviceSummary(val id: String, val name: String, val platform: String, val isOnline: Boolean, val battery: Int)

object ParentApiClient {
    private val jsonMedia = "application/json; charset=utf-8".toMediaType()
    private val http = OkHttpClient()

    var baseUrl: String = "http://192.168.1.2:4000"
    var jwtToken: String? = null

    fun initBaseUrl(context: Context) {
        val prefs = context.getSharedPreferences("vsavcare_parent_prefs", Context.MODE_PRIVATE)
        baseUrl = prefs.getString("server_url", baseUrl) ?: baseUrl
    }

    fun saveBaseUrl(context: Context, url: String) {
        val clean = url.trim().trimEnd('/')
        baseUrl = clean
        context.getSharedPreferences("vsavcare_parent_prefs", Context.MODE_PRIVATE)
            .edit().putString("server_url", clean).apply()
    }

    fun login(email: String, password: String): Result<String> = runCatching {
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
            jwtToken = token
            token
        }
    }

    fun fetchDevices(): Result<List<DeviceSummary>> = runCatching {
        val token = jwtToken ?: error("Not logged in")
        val req = Request.Builder()
            .url("$baseUrl/api/devices")
            .addHeader("Authorization", "Bearer $token")
            .get()
            .build()
        http.newCall(req).execute().use { res ->
            val arr: JSONArray = JSONObject(res.body?.string().orEmpty()).getJSONArray("devices")
            (0 until arr.length()).map { i ->
                val o = arr.getJSONObject(i)
                DeviceSummary(
                    o.getString("id"),
                    o.getString("name"),
                    o.getString("platform"),
                    o.getBoolean("isOnline"),
                    o.getInt("batteryLevel")
                )
            }
        }
    }

    fun generatePairingCode(): Result<String> = runCatching {
        val token = jwtToken ?: error("Not logged in")
        val req = Request.Builder()
            .url("$baseUrl/api/pairing/codes")
            .addHeader("Authorization", "Bearer $token")
            .post("{}".toRequestBody(jsonMedia))
            .build()
        http.newCall(req).execute().use { res ->
            JSONObject(res.body?.string().orEmpty()).getString("code")
        }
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
}
