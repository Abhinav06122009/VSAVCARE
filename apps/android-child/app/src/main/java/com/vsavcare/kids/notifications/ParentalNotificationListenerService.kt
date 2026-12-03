package com.vsavcare.kids.notifications

import android.app.Notification
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import com.vsavcare.kids.network.ControlPlaneClient

/**
 * Syncs incoming Android child notifications in real time.
 * Cloud backend automatically purges stored notification payloads after 48 hours.
 */
class ParentalNotificationListenerService : NotificationListenerService() {
    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        val pkg = sbn?.packageName ?: return
        if (pkg == packageName || pkg == "android" || pkg == "com.android.systemui") return

        val extras = sbn.notification?.extras ?: return
        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString().orEmpty()
        val body = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString().orEmpty()
        if (title.isBlank() && body.isBlank()) return

        ControlPlaneClient.syncNotificationAsync(this, pkg, pkg.substringAfterLast('.'), title, body)
    }
}
