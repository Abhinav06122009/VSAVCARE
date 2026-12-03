import SwiftUI
import FamilyControls

@main
struct VSAVCAREKidsApp: App {
    var body: some Scene {
        WindowGroup {
            ChildRootView()
        }
    }
}

struct ChildRootView: View {
    @StateObject private var authManager = ParentalAuthManager()
    @StateObject private var client = ChildControlPlaneClient()
    @State private var pairingCode = ""
    @State private var deviceName = "Child iPhone"
    @State private var showPicker = false

    var body: some View {
        NavigationView {
            Form {
                Section("Family Pairing") {
                    Text(client.statusText).font(.footnote)
                    TextField("9-Digit Pairing Code", text: $pairingCode)
                        .keyboardType(.numberPad)
                    TextField("Device Name", text: $deviceName)
                    Button("Bind iOS Child Device") {
                        Task { await client.bindDevice(code: pairingCode, deviceName: deviceName) }
                    }
                }

                Section("Apple Screen Time (FamilyControls)") {
                    Button("Authorize FamilyControls") {
                        Task { await authManager.requestAuthorization(forChildAccount: true) }
                    }
                    Button("Select Apps & Web Domains to Shield") {
                        showPicker = true
                    }
                    .familyActivityPicker(isPresented: $showPicker, selection: $authManager.selection)
                }

                Section("Location & Supervision Mode") {
                    Button("Enable Background GPS & Geofencing") {
                        client.startLocationUpdates()
                    }
                    Text("For tamper-resistant app deletion locks and App Store purchase blocks, enroll iOS Supervision Mode via USB connector.")
                        .font(.caption)
                        .foregroundColor(.secondary)
                }
            }
            .navigationTitle("VSAVCARE Kids (iOS)")
        }
    }
}
