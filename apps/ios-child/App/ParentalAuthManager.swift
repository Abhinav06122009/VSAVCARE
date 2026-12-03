import Foundation
import FamilyControls
import ManagedSettings
import DeviceActivity

@MainActor
public final class ParentalAuthManager: ObservableObject {
    @Published public var status: AuthorizationStatus = .notDetermined
    @Published public var selection = FamilyActivitySelection()

    private let center = DeviceActivityCenter()
    private let store = ManagedSettingsStore()

    public init() {
        self.status = AuthorizationCenter.shared.authorizationStatus
    }

    /// Requests Apple FamilyControls authorization.
    /// Uses .child (Family Sharing guardian flow) in production, or .individual for local testing.
    public func requestAuthorization(forChildAccount: Bool = true) async {
        do {
            try await AuthorizationCenter.shared.requestAuthorization(for: forChildAccount ? .child : .individual)
            self.status = AuthorizationCenter.shared.authorizationStatus
        } catch {
            self.status = .denied
        }
    }

    public func applyDowntimeSchedule(name: String, startHour: Int, startMinute: Int, endHour: Int, endMinute: Int) throws {
        let activity = DeviceActivityName(name)
        SharedPolicyStore.saveSelection(selection, for: name)

        let schedule = DeviceActivitySchedule(
            intervalStart: DateComponents(hour: startHour, minute: startMinute),
            intervalEnd: DateComponents(hour: endHour, minute: endMinute),
            repeats: true
        )
        try center.startMonitoring(activity, during: schedule)
    }

    public func setInstantBlock(enabled: Bool) {
        SharedPolicyStore.saveInstantBlock(active: enabled)
        if enabled {
            store.shield.applications = selection.applicationTokens.isEmpty ? nil : selection.applicationTokens
            store.shield.applicationCategories = .specific(selection.categoryTokens)
            store.shield.webDomains = selection.webDomainTokens
        } else {
            store.clearAllSettings()
        }
    }
}
