package com.vsavcare.kids.admin

import android.Manifest
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.VpnService
import androidx.core.content.ContextCompat
import com.vsavcare.kids.location.LocationGeofenceService
import com.vsavcare.kids.network.ControlPlaneClient
import com.vsavcare.kids.policy.PolicyRepository
import com.vsavcare.kids.usage.UsageTrackerService
import com.vsavcare.kids.vpn.ParentalVpnService
import com.vsavcare.kids.work.PolicySyncWorker

/**
 * Restores all VSAVCARE Kids protection services (UsageTracker, LocationGeofence,
 * ParentalVpnService, WorkManager sync, and WebSocket) immediately on device reboot,
 * quick-boot, or app update, and flags Android Safe Mode boots to parents.
 */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action ?: return
        if (action != Intent.ACTION_BOOT_COMPLETED &&
            action != Intent.ACTION_MY_PACKAGE_REPLACED &&
            action != "android.intent.action.QUICKBOOT_POWERON"
        ) {
            return
        }

        if (PolicyRepository.getToken(context) == null) return

        if (context.packageManager.isSafeMode) {
            ControlPlaneClient.sendSecurityEvent(
                context,
                "safe_mode_boot",
                "Child device rebooted into Android Safe Mode!",
                "critical"
            )
        }

        ControlPlaneClient.connectWebSocket(context)
        PolicySyncWorker.schedule(context)

        try {
            context.startForegroundService(Intent(context, UsageTrackerService::class.java))
        } catch (_: Exception) {
        }

        val hasFine = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
        val hasCoarse = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
        if (hasFine || hasCoarse) {
            try {
                context.startForegroundService(Intent(context, LocationGeofenceService::class.java))
            } catch (_: Exception) {
            }
        }

        try {
            if (VpnService.prepare(context) == null) {
                context.startService(Intent(context, ParentalVpnService::class.java))
            }
        } catch (_: Exception) {
        }
    }
}
