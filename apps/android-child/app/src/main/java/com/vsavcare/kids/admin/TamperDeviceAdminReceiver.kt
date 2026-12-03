package com.vsavcare.kids.admin

import android.app.admin.DeviceAdminReceiver
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.vsavcare.kids.network.ControlPlaneClient
import com.vsavcare.kids.usage.UsageTrackerService

class TamperDeviceAdminReceiver : DeviceAdminReceiver() {
    override fun onDisableRequested(context: Context, intent: Intent): CharSequence {
        return "Disabling Device Admin requires the Parent Admin Code in VSAVCARE Parental Control."
    }
}

class BootCompletedReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == Intent.ACTION_BOOT_COMPLETED) {
            ControlPlaneClient.connectWebSocket(context)
            context.startForegroundService(Intent(context, UsageTrackerService::class.java))
        }
    }
}
