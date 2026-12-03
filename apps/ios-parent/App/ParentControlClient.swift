import Foundation

public struct ChildDeviceItem: Identifiable, Decodable {
    public let id: String
    public let name: String
    public let platform: String
    public let osVersion: String
    public let isOnline: Bool
    public let batteryLevel: Int
}

@MainActor
public final class ParentControlClient: ObservableObject {
    @Published public var token: String?
    @Published public var devices: [ChildDeviceItem] = []
    @Published public var pairingCode: String?
    @Published public var statusMessage = "Sign in to manage family devices"

    private let baseURL: URL

    public init(baseURL: URL = URL(string: "http://localhost:4000")!) {
        self.baseURL = baseURL
    }

    public func login(email: String, password: String) async {
        var req = URLRequest(url: baseURL.appendingPathComponent("/api/auth/login"))
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = try? JSONSerialization.data(withJSONObject: ["email": email, "password": password])

        do {
            let (data, res) = try await URLSession.shared.data(for: req)
            guard let http = res as? HTTPURLResponse, (200...299).contains(http.statusCode) else {
                statusMessage = "Invalid credentials"
                return
            }
            if let obj = try JSONSerialization.jsonObject(with: data) as? [String: Any],
               let jwt = obj["token"] as? String {
                token = jwt
                statusMessage = "Signed in"
                await loadDevices()
            }
        } catch {
            statusMessage = error.localizedDescription
        }
    }

    public func loadDevices() async {
        guard let token else { return }
        var req = URLRequest(url: baseURL.appendingPathComponent("/api/devices"))
        req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        if let (data, _) = try? await URLSession.shared.data(for: req),
           let wrapper = try? JSONDecoder().decode([String: [ChildDeviceItem]].self, from: data) {
            devices = wrapper["devices"] ?? []
        }
    }

    public func generatePairingCode() async {
        guard let token else { return }
        var req = URLRequest(url: baseURL.appendingPathComponent("/api/pairing/codes"))
        req.httpMethod = "POST"
        req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        if let (data, _) = try? await URLSession.shared.data(for: req),
           let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
           let code = obj["code"] as? String {
            pairingCode = code
        }
    }

    public func setInstantBlock(deviceId: String, mode: String) async {
        guard let token else { return }
        var req = URLRequest(url: baseURL.appendingPathComponent("/api/devices/\(deviceId)/instant-block"))
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        req.httpBody = try? JSONSerialization.data(withJSONObject: ["mode": mode])
        _ = try? await URLSession.shared.data(for: req)
        statusMessage = "Instant block (\(mode)) synced"
    }
}
