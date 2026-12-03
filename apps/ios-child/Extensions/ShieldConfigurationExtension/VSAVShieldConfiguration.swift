import ManagedSettings
import ManagedSettingsUI
import UIKit

final class VSAVShieldConfiguration: ShieldConfigurationDataSource {
    override func configuration(shielding application: Application) -> ShieldConfiguration {
        makeShieldConfig(title: "App Paused by VSAVCARE", subtitle: "Screen time limit or Downtime is active.")
    }

    override func configuration(shielding webDomain: WebDomain) -> ShieldConfiguration {
        makeShieldConfig(title: "Website Blocked", subtitle: "This domain is restricted or outside its Web Time Limit.")
    }

    private func makeShieldConfig(title: String, subtitle: String) -> ShieldConfiguration {
        ShieldConfiguration(
            backgroundBlurStyle: .systemUltraThinMaterialDark,
            backgroundColor: UIColor.systemIndigo.withAlphaComponent(0.18),
            title: ShieldConfiguration.Label(text: title, color: .white),
            subtitle: ShieldConfiguration.Label(text: subtitle, color: .lightGray),
            primaryButtonLabel: ShieldConfiguration.Label(text: "Ask Parent for Time", color: .white),
            primaryButtonBackgroundColor: .systemIndigo,
            secondaryButtonLabel: ShieldConfiguration.Label(text: "Close", color: .lightGray)
        )
    }
}
