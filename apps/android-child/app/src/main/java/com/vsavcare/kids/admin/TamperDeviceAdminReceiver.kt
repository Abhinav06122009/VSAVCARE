package com.vsavcare.kids.admin

import android.app.admin.DeviceAdminReceiver
import android.content.Context
import android.content.Intent
import com.vsavcare.kids.network.ControlPlaneClient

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
