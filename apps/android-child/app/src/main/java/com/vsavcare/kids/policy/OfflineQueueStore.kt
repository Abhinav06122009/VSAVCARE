package com.vsavcare.kids.policy

import android.content.Context
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject

/**
 * Stores telemetry/security events locally when the child phone is offline
 * and flushes them in order once connectivity returns.
 */
object OfflineQueueStore {
    private const val PREF = "vsavcare_offline_queue"
    private const val KEY_QUEUE = "queued_requests"
    private val jsonMedia = "application/json; charset=utf-8".toMediaType()
    private val http = OkHttpClient()

    @Synchronized
    fun enqueue(context: Context, path: String, body: JSONObject) {
        val prefs = context.getSharedPreferences(PREF, Context.MODE_PRIVATE)
        val arr = JSONArray(prefs.getString(KEY_QUEUE, "[]"))
        arr.put(JSONObject().apply {
            put("path", path)
            put("body", body)
        })
        // Cap queue to 200 items to prevent unbounded local storage
        val trimmed = if (arr.length() > 200) {
            JSONArray().apply {
                for (i in (arr.length() - 200) until arr.length()) put(arr.get(i))
            }
        } else arr
        prefs.edit().putString(KEY_QUEUE, trimmed.toString()).apply()
    }

    @Synchronized
    fun flushAll(context: Context): Int {
        val token = PolicyRepository.getToken(context) ?: return 0
        val base = PolicyRepository.getServerUrl(context)
        val prefs = context.getSharedPreferences(PREF, Context.MODE_PRIVATE)
        val arr = JSONArray(prefs.getString(KEY_QUEUE, "[]"))
        if (arr.length() == 0) return 0

        val remaining = JSONArray()
        var flushed = 0
        for (i in 0 until arr.length()) {
            val item = arr.getJSONObject(i)
            val path = item.getString("path")
            val body = item.getJSONObject("body")
            val ok = try {
                val req = Request.Builder()
                    .url("$base$path")
                    .addHeader("Authorization", "Bearer $token")
                    .post(body.toString().toRequestBody(jsonMedia))
                    .build()
                http.newCall(req).execute().use { it.isSuccessful }
            } catch (_: Exception) {
                false
            }
            if (ok) flushed++ else remaining.put(item)
        }
        prefs.edit().putString(KEY_QUEUE, remaining.toString()).apply()
        return flushed
    }
}
