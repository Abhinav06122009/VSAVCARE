package com.vsavcare.kids.usage

import android.app.AppOpsManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.app.admin.DevicePolicyManager
import android.app.usage.UsageStatsManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.BatteryManager
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.Process
import android.provider.Settings
import com.vsavcare.kids.admin.TamperDeviceAdminReceiver
import com.vsavcare.kids.network.ControlPlaneClient
import com.vsavcare.kids.policy.PolicyRepository
import com.vsavcare.kids.ui.BlockShieldActivity
import com.vsavcare.kids.vpn.ParentalVpnService
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

/**
 * UsageStatsManager polling service (800ms foreground check + 60s usage & status heartbeat).
 */
class UsageTrackerService : Service() {
    private val handler = Handler(Looper.getMainLooper())
    private var lastSyncMs = 0L

    private val pollRunnable = object : Runnable {
        override fun run() {
            if (hasUsageStatsPermission()) {
                checkForegroundApp()
            }
            val now = System.currentTimeMillis()
            if (now - lastSyncMs > 30_000L) {
                lastSyncMs = now
                reportHeartbeat()
                if (hasUsageStatsPermission()) {
                    syncDailyUsage()
                }
            }
            handler.postDelayed(this, 800L)
        }
    }

    override fun onCreate() {
        super.onCreate()
        startAsForeground()
        handler.post(pollRunnable)
    }

    override fun onDestroy() {
        handler.removeCallbacks(pollRunnable)
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun startAsForeground() {
        val channelId = "vsavcare_monitor"
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = getSystemService(NotificationManager::class.java)
            nm.createNotificationChannel(
                NotificationChannel(channelId, "VSAVCARE Protection", NotificationManager.IMPORTANCE_LOW)
            )
        }
        val notif = Notification.Builder(this, channelId)
            .setContentTitle("VSAVCARE Kids Active")
            .setContentText("Screen time & safety policies enforced")
            .setSmallIcon(android.R.drawable.ic_lock_idle_lock)
            .build()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(1001, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
        } else {
            startForeground(1001, notif)
        }
    }

    private fun hasUsageStatsPermission(): Boolean {
        val appOps = getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
        val mode = appOps.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), packageName)
        return mode == AppOpsManager.MODE_ALLOWED
    }

    private fun isAccessibilityEnabled(): Boolean {
        val enabled = Settings.Secure.getString(contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES).orEmpty()
        return enabled.contains(packageName)
    }

    private fun reportHeartbeat() {
        val bm = getSystemService(Context.BATTERY_SERVICE) as BatteryManager
        val battery = bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY).coerceIn(0, 100)
        val dpm = getSystemService(Context.DEVICE_POLICY_SERVICE) as DevicePolicyManager
        val isAdmin = dpm.isAdminActive(ComponentName(this, TamperDeviceAdminReceiver::class.java))
        ControlPlaneClient.updateDeviceStatus(
            this,
            batteryLevel = battery,
            isSupervised = isAdmin,
            accessibilityEnabled = isAccessibilityEnabled(),
            vpnFilterEnabled = ParentalVpnService.isRunning
        )
    }

    private fun checkForegroundApp() {
        try {
            val usm = getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
            val end = System.currentTimeMillis()
            val stats = usm.queryUsageStats(UsageStatsManager.INTERVAL_DAILY, end - 5000L, end)
            val recent = stats?.maxByOrNull { it.lastTimeUsed }?.packageName ?: return
            if (PolicyRepository.isAppBlocked(this, recent)) {
                val intent = Intent(this, BlockShieldActivity::class.java).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
                    putExtra("BLOCKED_PKG", recent)
                }
                startActivity(intent)
            }
        } catch (_: Exception) {
        }
    }

    private fun syncDailyUsage() {
        try {
            val usm = getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
            val cal = Calendar.getInstance().apply {
                set(Calendar.HOUR_OF_DAY, 0)
                set(Calendar.MINUTE, 0)
                set(Calendar.SECOND, 0)
            }
            val stats = usm.queryUsageStats(UsageStatsManager.INTERVAL_DAILY, cal.timeInMillis, System.currentTimeMillis()) ?: return
            val arr = JSONArray()
            for (s in stats) {
                val mins = (s.totalTimeInForeground / 60_000L).toInt()
                if (mins <= 0) continue
                arr.put(JSONObject().apply {
                    put("packageName", s.packageName)
                    put("appName", s.packageName.substringAfterLast('.'))
                    put("screenTimeMinutes", mins)
                    put("notificationCount", 0)
                    put("cellularDataMb", 0)
                })
            }
            if (arr.length() > 0) {
                val today = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())
                ControlPlaneClient.syncUsageSummary(this, today, arr)
            }
        } catch (_: Exception) {
        }
    }
}
