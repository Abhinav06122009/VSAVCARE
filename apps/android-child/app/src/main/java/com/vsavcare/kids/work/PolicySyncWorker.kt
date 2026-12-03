package com.vsavcare.kids.work

import android.content.Context
import android.content.Intent
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.vsavcare.kids.network.ControlPlaneClient
import com.vsavcare.kids.policy.OfflineQueueStore
import com.vsavcare.kids.policy.PolicyRepository
import com.vsavcare.kids.usage.UsageTrackerService
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONObject
import java.util.concurrent.TimeUnit

/**
 * WorkManager resilience worker:
 * - Syncs latest policy when network returns
 * - Flushes queued offline alerts/locations/web visits
 * - Keeps UsageTrackerService alive after battery saver or reboot
 */
class PolicySyncWorker(appContext: Context, params: WorkerParameters) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        val token = PolicyRepository.getToken(applicationContext) ?: return Result.success()
        val deviceId = PolicyRepository.getDeviceId(applicationContext) ?: return Result.success()
        val base = PolicyRepository.getServerUrl(applicationContext)

        if (applicationContext.packageManager.isSafeMode) {
            ControlPlaneClient.sendSecurityEvent(
                applicationContext,
                "safe_mode_boot",
                "Device booted into Android Safe Mode!",
                "critical"
            )
        }

        // Pull latest policy snapshot
        try {
            val req = Request.Builder()
                .url("$base/api/devices/$deviceId/policy")
                .addHeader("Authorization", "Bearer $token")
                .get()
                .build()
            OkHttpClient().newCall(req).execute().use { res ->
                if (res.isSuccessful) {
                    val raw = res.body?.string().orEmpty()
                    val pol = JSONObject(raw).optJSONObject("policy")
                    if (pol != null) PolicyRepository.savePolicyJson(applicationContext, pol.toString())
                }
            }
        } catch (_: Exception) {
        }

        OfflineQueueStore.flushAll(applicationContext)

        try {
            applicationContext.startForegroundService(Intent(applicationContext, UsageTrackerService::class.java))
        } catch (_: Exception) {
        }
        return Result.success()
    }

    companion object {
        fun schedule(context: Context) {
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build()

            val periodic = PeriodicWorkRequestBuilder<PolicySyncWorker>(15, TimeUnit.MINUTES)
                .setConstraints(constraints)
                .build()
            WorkManager.getInstance(context).enqueueUniquePeriodicWork(
                "vsavcare_policy_sync",
                ExistingPeriodicWorkPolicy.KEEP,
                periodic
            )

            val flushNow = OneTimeWorkRequestBuilder<PolicySyncWorker>()
                .setConstraints(constraints)
                .build()
            WorkManager.getInstance(context).enqueueUniqueWork(
                "vsavcare_flush_offline",
                ExistingWorkPolicy.REPLACE,
                flushNow
            )
        }
    }
}
