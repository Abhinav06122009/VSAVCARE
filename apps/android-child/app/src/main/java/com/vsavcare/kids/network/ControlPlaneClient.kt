package com.vsavcare.kids.network

import android.content.Context
import android.os.Build
import com.vsavcare.kids.BuildConfig
import com.vsavcare.kids.policy.KeywordMatch
import com.vsavcare.kids.policy.OfflineQueueStore
import com.vsavcare.kids.policy.PolicyRepository
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.TimeUnit

object ControlPlaneClient {
    private val jsonMedia = "application/json; charset=utf-8".toMediaType()
    private val http = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(20, TimeUnit.SECONDS)
        .build()

    private var webSocket: WebSocket? = null

    var onCommandListener: ((command: String, payload: JSONObject?) -> Unit)? = null
    var onWebRtcSignalListener: ((fromRole: String, signal: JSONObject) -> Unit)? = null

    fun bindWithNineDigitCode(context: Context, serverUrl: String, code: String, deviceName: String): Result<String> {
        PolicyRepository.saveServerUrl(context, serverUrl)
        val base = PolicyRepository.getServerUrl(context)
        return try {
            val body = JSONObject().apply {
                put("code", code)
                put("deviceName", deviceName)
                put("platform", "android")
                put("osVersion", "Android ${Build.VERSION.RELEASE}")
                put("agentVersion", BuildConfig.VERSION_NAME)
            }
            val req = Request.Builder()
                .url("$base/api/pairing/bind")
                .post(body.toString().toRequestBody(jsonMedia))
                .build()
            http.newCall(req).execute().use { res ->
                val raw = res.body?.string().orEmpty()
                if (!res.isSuccessful) return Result.failure(IllegalStateException("Pair failed: $raw"))
                val json = JSONObject(raw)
                val token = json.getString("token")
                val deviceId = json.getJSONObject("device").getString("id")
                val policyJson = json.getJSONObject("policy").toString()
                PolicyRepository.saveCredentials(context, token, deviceId)
                PolicyRepository.savePolicyJson(context, policyJson)
                connectWebSocket(context)
                Result.success(deviceId)
            }
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    fun connectWebSocket(context: Context) {
        val token = PolicyRepository.getToken(context) ?: return
        val wsUrl = PolicyRepository.getServerUrl(context).replaceFirst("http", "ws") + "/ws"
        val req = Request.Builder().url(wsUrl).build()
        webSocket?.close(1000, "Reconnecting")
        webSocket = http.newWebSocket(req, object : WebSocketListener() {
            override fun onOpen(ws: WebSocket, response: Response) {
                ws.send(JSONObject().apply {
                    put("type", "auth")
                    put("token", token)
                }.toString())
            }

            override fun onMessage(ws: WebSocket, text: String) {
                val msg = JSONObject(text)
                when (msg.optString("type")) {
                    "policy_updated" -> {
                        msg.optJSONObject("policy")?.let {
                            PolicyRepository.savePolicyJson(context, it.toString())
                        }
                    }
                    "command" -> {
                        onCommandListener?.invoke(msg.optString("command"), msg.optJSONObject("payload"))
                    }
                    "webrtc_signal" -> {
                        msg.optJSONObject("signal")?.let { sig ->
                            onWebRtcSignalListener?.invoke(msg.optString("fromRole"), sig)
                        }
                    }
                }
            }

            override fun onFailure(ws: WebSocket, t: Throwable, response: Response?) {
                android.os.Handler(android.os.Looper.getMainLooper()).postDelayed({
                    connectWebSocket(context.applicationContext)
                }, 5000L)
            }

            override fun onClosed(ws: WebSocket, code: Int, reason: String) {
                if (code != 1000) {
                    android.os.Handler(android.os.Looper.getMainLooper()).postDelayed({
                        connectWebSocket(context.applicationContext)
                    }, 5000L)
                }
            }
        })
    }

    fun sendWebRtcSignal(context: Context, signal: JSONObject) {
        val deviceId = PolicyRepository.getDeviceId(context) ?: return
        webSocket?.send(JSONObject().apply {
            put("type", "webrtc_signal")
            put("deviceId", deviceId)
            put("fromRole", "child")
            put("signal", signal)
        }.toString())
    }

    fun sendKeywordAlertAsync(context: Context, pkg: String, match: KeywordMatch) {
        val token = PolicyRepository.getToken(context) ?: return
        val deviceId = PolicyRepository.getDeviceId(context) ?: return
        val sourceType = if (pkg.contains("chatgpt") || pkg.contains("bard") || pkg.contains("character")) "ai_chat" else "social"
        val body = JSONObject().apply {
            put("sourceType", sourceType)
            put("appPackage", pkg)
            put("appName", pkg)
            put("riskCategory", match.riskCategory)
            put("matchedKeyword", match.keyword)
            put("excerptRedacted", match.redactedExcerpt)
            put("severity", match.severity)
        }
        postAuthorized(context, token, "/api/devices/$deviceId/alerts", body)
    }

    fun syncNotificationAsync(context: Context, pkg: String, appName: String, title: String, bodyText: String) {
        val token = PolicyRepository.getToken(context) ?: return
        val deviceId = PolicyRepository.getDeviceId(context) ?: return
        val body = JSONObject().apply {
            put("appPackage", pkg)
            put("appName", appName)
            put("title", title)
            put("body", bodyText)
        }
        postAuthorized(context, token, "/api/devices/$deviceId/notifications", body)
    }

    fun postLocation(context: Context, lat: Double, lon: Double, accuracy: Float, speedKmh: Float) {
        val token = PolicyRepository.getToken(context) ?: return
        val deviceId = PolicyRepository.getDeviceId(context) ?: return
        val body = JSONObject().apply {
            put("latitude", lat)
            put("longitude", lon)
            put("accuracyMeters", accuracy)
            put("speedKmh", speedKmh)
        }
        postAuthorized(context, token, "/api/devices/$deviceId/locations", body)
    }

    fun evaluateWebUrlSync(context: Context, url: String): Boolean {
        val token = PolicyRepository.getToken(context) ?: return true
        val deviceId = PolicyRepository.getDeviceId(context) ?: return true
        val base = PolicyRepository.getServerUrl(context)
        return try {
            val req = Request.Builder()
                .url("$base/api/devices/$deviceId/web-visits")
                .addHeader("Authorization", "Bearer $token")
                .post(JSONObject().apply { put("url", url) }.toString().toRequestBody(jsonMedia))
                .build()
            http.newCall(req).execute().use { res ->
                val raw = res.body?.string() ?: return true
                JSONObject(raw).optString("action", "allowed") == "allowed"
            }
        } catch (_: Exception) {
            true
        }
    }

    fun syncUsageSummary(context: Context, date: String, entries: JSONArray) {
        val token = PolicyRepository.getToken(context) ?: return
        val deviceId = PolicyRepository.getDeviceId(context) ?: return
        postAuthorized(context, token, "/api/devices/$deviceId/usage", JSONObject().apply {
            put("date", date)
            put("entries", entries)
        })
    }

    fun updateDeviceStatus(
        context: Context,
        batteryLevel: Int,
        isSupervised: Boolean,
        accessibilityEnabled: Boolean,
        vpnFilterEnabled: Boolean
    ) {
        val token = PolicyRepository.getToken(context) ?: return
        val deviceId = PolicyRepository.getDeviceId(context) ?: return
        val base = PolicyRepository.getServerUrl(context)
        val body = JSONObject().apply {
            put("batteryLevel", batteryLevel)
            put("isSupervised", isSupervised)
            put("accessibilityEnabled", accessibilityEnabled)
            put("vpnFilterEnabled", vpnFilterEnabled)
        }
        Thread {
            try {
                val req = Request.Builder()
                    .url("$base/api/devices/$deviceId/status")
                    .addHeader("Authorization", "Bearer $token")
                    .patch(body.toString().toRequestBody(jsonMedia))
                    .build()
                http.newCall(req).execute().close()
            } catch (_: Exception) {
            }
        }.start()
    }

    fun sendUnlockRequest(context: Context, pkg: String, appName: String, minutes: Int, reason: String) {
        val token = PolicyRepository.getToken(context) ?: return
        val deviceId = PolicyRepository.getDeviceId(context) ?: return
        postAuthorized(context, token, "/api/devices/$deviceId/unlock-requests", JSONObject().apply {
            put("packageName", pkg)
            put("appName", appName)
            put("requestedMinutes", minutes)
            put("reason", reason)
        })
    }

    fun sendFamilyChat(context: Context, message: String) {
        val token = PolicyRepository.getToken(context) ?: return
        postAuthorized(context, token, "/api/chat", JSONObject().apply {
            put("messageType", "text")
            put("content", message)
        })
    }

    fun sendSosAlert(
        context: Context,
        lat: Double?,
        lon: Double?,
        note: String,
        audioBase64: String? = null,
        audioDurationSeconds: Int = 0
    ) {
        val token = PolicyRepository.getToken(context) ?: return
        val deviceId = PolicyRepository.getDeviceId(context) ?: return
        postAuthorized(context, token, "/api/devices/$deviceId/sos", JSONObject().apply {
            if (lat != null) put("latitude", lat)
            if (lon != null) put("longitude", lon)
            put("note", note)
            if (audioBase64 != null) put("audioBase64", audioBase64)
            put("audioDurationSeconds", audioDurationSeconds)
        })
    }

    fun sendSecurityEvent(context: Context, eventType: String, details: String, severity: String = "high") {
        val token = PolicyRepository.getToken(context) ?: return
        val deviceId = PolicyRepository.getDeviceId(context) ?: return
        postAuthorized(context, token, "/api/devices/$deviceId/security-events", JSONObject().apply {
            put("eventType", eventType)
            put("details", details)
            put("severity", severity)
        })
    }

    private fun postAuthorized(context: Context, token: String, path: String, body: JSONObject) {
        val base = PolicyRepository.getServerUrl(context)
        Thread {
            try {
                val req = Request.Builder()
                    .url("$base$path")
                    .addHeader("Authorization", "Bearer $token")
                    .post(body.toString().toRequestBody(jsonMedia))
                    .build()
                http.newCall(req).execute().use { res ->
                    if (!res.isSuccessful) {
                        OfflineQueueStore.enqueue(context.applicationContext, path, body)
                    }
                }
            } catch (_: Exception) {
                OfflineQueueStore.enqueue(context.applicationContext, path, body)
            }
        }.start()
    }
}
