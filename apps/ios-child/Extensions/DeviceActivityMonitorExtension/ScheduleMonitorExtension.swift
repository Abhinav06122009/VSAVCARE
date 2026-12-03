import DeviceActivity
import ManagedSettings
import FamilyControls

/// Enforces scheduled Downtime & Web Domain shields automatically on iOS.
final class ScheduleMonitorExtension: DeviceActivityMonitor {
    private let store = ManagedSettingsStore()

    override func intervalDidStart(for activity: DeviceActivityName) {
        super.intervalDidStart(for: activity)
        let selection = SharedPolicyStore.loadSelection(for: activity.rawValue)
        store.shield.applications = selection.applicationTokens.isEmpty ? nil : selection.applicationTokens
        store.shield.applicationCategories = .specific(selection.categoryTokens)
        store.shield.webDomains = selection.webDomainTokens.isEmpty ? nil : selection.webDomainTokens
    }

    override func intervalDidEnd(for activity: DeviceActivityName) {
        super.intervalDidEnd(for: activity)
        if !SharedPolicyStore.isInstantBlockActive() {
            store.clearAllSettings()
        }
    }
}
