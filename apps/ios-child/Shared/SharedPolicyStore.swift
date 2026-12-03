import Foundation
import FamilyControls
import ManagedSettings

/// App Group shared store enabling the main iOS app and all Screen Time extensions
/// (DeviceActivityMonitor, ShieldConfiguration, ShieldAction) to share opaque tokens and policy state.
public enum SharedPolicyStore {
    public static let appGroupId = "group.com.vsavcare.kids"

    private static var defaults: UserDefaults {
        UserDefaults(suiteName: appGroupId) ?? .standard
    }

    public static func saveSelection(_ selection: FamilyActivitySelection, for activityName: String) {
        if let data = try? JSONEncoder().encode(selection) {
            defaults.set(data, forKey: "selection_\(activityName)")
        }
    }

    public static func loadSelection(for activityName: String) -> FamilyActivitySelection {
        guard let data = defaults.data(forKey: "selection_\(activityName)"),
              let decoded = try? JSONDecoder().decode(FamilyActivitySelection.self, from: data) else {
            return FamilyActivitySelection()
        }
        return decoded
    }

    public static func saveInstantBlock(active: Bool) {
        defaults.set(active, forKey: "instant_block_active")
    }

    public static func isInstantBlockActive() -> Bool {
        defaults.bool(forKey: "instant_block_active")
    }

    public static func saveCredentials(token: String, deviceId: String) {
        defaults.set(token, forKey: "child_jwt")
        defaults.set(deviceId, forKey: "device_id")
    }

    public static func loadToken() -> String? { defaults.string(forKey: "child_jwt") }
    public static func loadDeviceId() -> String? { defaults.string(forKey: "device_id") }
}
