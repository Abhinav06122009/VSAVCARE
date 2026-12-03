import SwiftUI

@main
struct VSAVCAREParentApp: App {
    var body: some Scene {
        WindowGroup {
            ParentRootView()
        }
    }
}

struct ParentRootView: View {
    @StateObject private var client = ParentControlClient()
    @State private var email = "parent@vsavcare.demo"
    @State private var password = "DemoPassword123!"

    var body: some View {
        NavigationView {
            Form {
                if client.token == nil {
                    Section("Parent Sign In") {
                        TextField("Email", text: $email)
                            .textInputAutocapitalization(.never)
                        SecureField("Password", text: $password)
                        Button("Sign In") {
                            Task { await client.login(email: email, password: password) }
                        }
                    }
                } else {
                    Section("Pairing") {
                        Button("Generate 9-Digit Pairing Code") {
                            Task { await client.generatePairingCode() }
                        }
                        if let code = client.pairingCode {
                            Text("Code: \(code)").font(.title3.monospacedDigit().bold())
                        }
                    }
                    Section("Bound Child Devices") {
                        ForEach(client.devices) { device in
                            VStack(alignment: .leading, spacing: 8) {
                                Text("\(device.name) (\(device.platform.uppercased()))")
                                    .font(.headline)
                                Text("\(device.osVersion) • Battery \(device.batteryLevel)%")
                                    .font(.caption)
                                    .foregroundColor(.secondary)
                                HStack {
                                    Button("Block 1h") {
                                        Task { await client.setInstantBlock(deviceId: device.id, mode: "1h") }
                                    }
                                    .buttonStyle(.borderedProminent)
                                    Button("Release") {
                                        Task { await client.setInstantBlock(deviceId: device.id, mode: "none") }
                                    }
                                    .buttonStyle(.bordered)
                                }
                            }
                        }
                    }
                }
                Section("Status") {
                    Text(client.statusMessage).font(.footnote)
                }
            }
            .navigationTitle("VSAVCARE Parent")
        }
    }
}
