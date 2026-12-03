package com.vsavcare.parent.notifications

import android.app.Notification
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import com.vsavcare.parent.network.ParentApiClient
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONObject

/**
 * Persistent WebSocket alert receiver so the Parent Android app receives instant SOS,
 * Tamper, Safe-Mode, Low Battery, and Unlock Request notifications even on local Wi-Fi without Firebase.
 */
class ParentAlertService : Service() {
    private val client = OkHttpClient()
    private var ws: WebSocket? = null

    override fun onCreate() {
        super.onCreate()
        NotificationHelper.ensureChannel(this)
        val notif = Notification.Builder(this, NotificationHelper.CHANNEL_ALERTS)
            .setContentTitle("VSAVCARE Guardian Console Active")
            .setContentText("Listening for real-time child SOS & safety alerts")
            .setSmallIcon(android.R.drawable.ic_lock_idle_lock)
            .build()

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(2001, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
        } else {
            startForeground(2001, notif)
        }

        ParentApiClient.initSession(this)
        connectWs()
    }

    private fun connectWs() {
        val token = ParentApiClient.jwtToken ?: return
        val wsUrl = ParentApiClient.baseUrl.replaceFirst("http", "ws") + "/ws"
        val req = Request.Builder().url(wsUrl).build()
        ws = client.newWebSocket(req, object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                webSocket.send(JSONObject().apply {
                    put("type", "auth")
                    put("token", token)
                }.toString())
            }

            override fun onMessage(webSocket: WebSocket, text: String) {
                val msg = JSONObject(text)
                when (msg.optString("type")) {
                    "sos_alert" -> {
                        val note = msg.optJSONObject("sos")?.optString("note") ?: "Emergency SOS triggered!"
                        NotificationHelper.showAlert(applicationContext, "EMERGENCY SOS ALERT", note, true)
                    }
                    "security_event" -> {
                        val ev = msg.optJSONObject("event")
                        val kind = ev?.optString("eventType") ?: "security_event"
                        val details = ev?.optString("details") ?: "Child security alert"
                        NotificationHelper.showAlert(applicationContext, "Security Alert: ${kind.uppercase()}", details, true)
                    }
                    "alert_created" -> {
                        val al = msg.optJSONObject("alert")
                        val app = al?.optString("appName") ?: "Chat"
                        val kw = al?.optString("matchedKeyword") ?: ""
                        NotificationHelper.showAlert(applicationContext, "Safety Keyword Alert ($app)", "Matched \"$kw\"", true)
                    }
                    "unlock_request" -> {
                        val r = msg.optJSONObject("request")
                        val app = r?.optString("appName") ?: "App"
                        val mins = r?.optInt("requestedMinutes", 15) ?: 15
                        NotificationHelper.showAlert(applicationContext, "Unlock Request: $app", "Child requested +$mins min", false)
                    }
                }
            }

            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                Handler(Looper.getMainLooper()).postDelayed({ connectWs() }, 5000L)
            }
        })
    }

    override fun onDestroy() {
        ws?.close(1000, "Stopped")
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
