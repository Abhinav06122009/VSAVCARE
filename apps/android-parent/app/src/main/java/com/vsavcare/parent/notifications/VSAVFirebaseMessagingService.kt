package com.vsavcare.parent.notifications

import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import com.vsavcare.parent.network.ParentApiClient

/**
 * Handles Firebase Cloud Messaging (FCM) push notifications when the Parent app is in background/killed.
 */
class VSAVFirebaseMessagingService : FirebaseMessagingService() {

    override fun onNewToken(token: String) {
        super.onNewToken(token)
        ParentApiClient.initSession(applicationContext)
        ParentApiClient.registerPushToken(token)
    }

    override fun onMessageReceived(message: RemoteMessage) {
        super.onMessageReceived(message)
        val title = message.notification?.title ?: message.data["title"] ?: "VSAVCARE Safety Alert"
        val body = message.notification?.body ?: message.data["body"] ?: "Tap to review child device alert."
        NotificationHelper.showAlert(applicationContext, title, body, highPriority = true)
    }
}
