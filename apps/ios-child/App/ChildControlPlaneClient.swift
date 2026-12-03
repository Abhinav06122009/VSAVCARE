import Foundation
import CoreLocation

public final class ChildControlPlaneClient: NSObject, ObservableObject, CLLocationManagerDelegate {
    @Published public var isBound = false
    @Published public var statusText = "Enter 9-digit pairing code from Parent Dashboard"

    private let baseURL: URL
    private let locationManager = CLLocationManager()
    private var wsTask: URLSessionWebSocketTask?

    public init(baseURL: URL = URL(string: "http://localhost:4000")!) {
        self.baseURL = baseURL
        super.init()
        self.locationManager.delegate = self
        self.isBound = SharedPolicyStore.loadToken() != nil
    }

    public func bindDevice(code: String, deviceName: String) async {
        var req = URLRequest(url: baseURL.appendingPathComponent("/api/pairing/bind"))
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")

        let payload: [String: Any] = [
            "code": code,
            "deviceName": deviceName,
            "platform": "ios",
            "osVersion": "iOS 18",
            "agentVersion": "1.0.0"
        ]
        req.httpBody = try? JSONSerialization.data(withJSONObject: payload)

        do {
            let (data, response) = try await URLSession.shared.data(for: req)
            guard let httpRes = response as? HTTPURLResponse, (200...299).contains(httpRes.statusCode) else {
                await MainActor.run { self.statusText = "Pairing failed: invalid or expired code" }
                return
            }
            if let json = try JSONSerialization.jsonObject(with: data) as? [String: Any],
               let token = json["token"] as? String,
               let dev = json["device"] as? [String: Any],
               let devId = dev["id"] as? String {
                SharedPolicyStore.saveCredentials(token: token, deviceId: devId)
                await MainActor.run {
                    self.isBound = true
                    self.statusText = "Bound to Family (Device ID: \(devId))"
                }
                connectWebSocket(token: token)
            }
        } catch {
            await MainActor.run { self.statusText = "Network error: \(error.localizedDescription)" }
        }
    }

    public func connectWebSocket(token: String) {
        let wsURL = URL(string: baseURL.absoluteString.replacingOccurrences(of: "http", with: "ws") + "/ws")!
        wsTask = URLSession.shared.webSocketTask(with: wsURL)
        wsTask?.resume()
        let authFrame = try? JSONSerialization.data(withJSONObject: ["type": "auth", "token": token])
        if let authFrame, let str = String(data: authFrame, encoding: .utf8) {
            wsTask?.send(.string(str)) { _ in }
        }
        listenWebSocket()
    }

    private func listenWebSocket() {
        wsTask?.receive { [weak self] result in
            guard let self else { return }
            if case .success(.string(let text)) = result,
               let data = text.data(using: .utf8),
               let msg = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
               msg["type"] as? String == "policy_updated",
               let policy = msg["policy"] as? [String: Any] {
                let mode = policy["instantBlockMode"] as? String ?? "none"
                SharedPolicyStore.saveInstantBlock(active: mode != "none")
            }
            self.listenWebSocket()
        }
    }

    public func startLocationUpdates() {
        locationManager.requestAlwaysAuthorization()
        locationManager.allowsBackgroundLocationUpdates = true
        locationManager.startUpdatingLocation()
    }

    public func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let loc = locations.last,
              let token = SharedPolicyStore.loadToken(),
              let deviceId = SharedPolicyStore.loadDeviceId() else { return }

        var req = URLRequest(url: baseURL.appendingPathComponent("/api/devices/\(deviceId)/locations"))
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        req.httpBody = try? JSONSerialization.data(withJSONObject: [
            "latitude": loc.coordinate.latitude,
            "longitude": loc.coordinate.longitude,
            "accuracyMeters": loc.horizontalAccuracy,
            "speedKmh": max(0, loc.speed * 3.6)
        ])
        URLSession.shared.dataTask(with: req).resume()
    }
}
