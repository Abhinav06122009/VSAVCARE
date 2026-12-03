import ManagedSettings
import UserNotifications

/// Note: Apple ShieldActionDelegate only supports .none, .defer, and .close.
/// To handle "Ask Parent for Time", we schedule a local notification and close the shield.
final class VSAVShieldActionDelegate: ShieldActionDelegate {
    override func handle(action: ShieldAction, for application: ApplicationToken, completionHandler: @escaping (ShieldActionResponse) -> Void) {
        if action == .primaryButtonPressed {
            scheduleUnlockPromptNotification()
        }
        completionHandler(.close)
    }

    override func handle(action: ShieldAction, for webDomain: WebDomainToken, completionHandler: @escaping (ShieldActionResponse) -> Void) {
        if action == .primaryButtonPressed {
            scheduleUnlockPromptNotification()
        }
        completionHandler(.close)
    }

    private func scheduleUnlockPromptNotification() {
        let content = UNMutableNotificationContent()
        content.title = "Request Extra Time"
        content.body = "Tap to open VSAVCARE Kids and send an unlock request to your parent."
        let req = UNNotificationRequest(identifier: UUID().uuidString, content: content, trigger: nil)
        UNUserNotificationCenter.current().add(req)
    }
}
