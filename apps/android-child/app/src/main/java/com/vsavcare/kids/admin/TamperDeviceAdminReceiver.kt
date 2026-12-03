package com.vsavcare.kids.admin

import android.app.admin.DeviceAdminReceiver
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.vsavcare.kids.network.ControlPlaneClient
import com.vsavcare.kids.usage.UsageTrackerService
import com.vsavcare.kids.work.PolicySyncWorker

class TamperDeviceAdminReceiver : DeviceAdminReceiver() {
    override fun onDisableRequested(context: Context, intent: Intent): CharSequence {
        ControlPlaneClient.sendSecurityEvent(
            context,
            "tamper_attempt",
            "Child requested disabling VSAVCARE Device Admin",
            "critical"
        )
        return "Disabling Device Admin requires the Parent Admin Code in VSAVCARE Parental Control."
    }
}

class BootCompletedReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == Intent.ACTION_BOOT_COMPLETED) {
            if (context.packageManager.isSafeMode) {
                ControlPlaneClient.sendSecurityEvent(
                    context,
                    "safe_mode_boot",
                    "Device rebooted into Android Safe Mode!",
                    "critical"
                )
            }
            ControlPlaneClient.connectWebSocket(context)
            PolicySyncWorker.schedule(context)
            try {
                context.startForegroundService(Intent(context, UsageTrackerService::class.java))
            } catch (_: Exception) {
            }
        }
    }
}
