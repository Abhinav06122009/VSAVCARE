# VSAVCARE — Cross-Platform Parental Control Suite

VSAVCARE is a full-stack parental control architecture modeled on commercial family safety suites (such as AirDroid Parental Control), combining screen-time enforcement, web filtering, location/geofencing, driving safety, privacy-preserving social & AI chat keyword detection, and Android-only live remote context over WebRTC.

## Workspace Structure

| Path | Component | Stack |
| :--- | :--- | :--- |
| `packages/shared` | Shared types, 11 risk categories, AI Keyword Assistant (`expandParentalConcern`), 30 web filter categories | TypeScript |
| `apps/backend` | Cloud Control Plane: JWT auth, 9-digit pairing, policy sync, WebSocket hub, WebRTC signaling, SQLite (`node:sqlite`), 48h/30d TTL auto-purge | Node.js, Fastify, WebSockets |
| `apps/web` | Parent Web Dashboard + built-in Child WebRTC Streamer Simulator (`/child-webrtc-sim`) | Next.js 15, React 19, Tailwind CSS |
| `apps/child-simulator` | Interactive CLI Child Simulator & Automated End-to-End Integration Test Suite (`test:e2e`) | Node.js, TypeScript, `ws` |
| `apps/android-child` | Android Child Agent (`com.vsavcare.kids`): AccessibilityService, UsageStatsManager, VpnService DNS filter, MediaProjection/Camera2/AudioRecord WebRTC, NotificationListener, DeviceAdmin | Kotlin, Jetpack Compose, Android Gradle |
| `apps/android-parent` | Play-Store-compliant Android Parent App (`com.vsavcare.parent`) | Kotlin, Jetpack Compose |
| `apps/ios-child` | iOS Child Agent (`FamilyControls`, `ManagedSettings`, `DeviceActivityMonitor`, `ShieldConfiguration`, `ShieldAction`, `CoreLocation`, App Group `SharedPolicyStore`) | Swift, SwiftUI |
| `apps/ios-parent` | iOS Parent Companion App | Swift, SwiftUI |

## Quick Start (Windows / macOS / Linux)

1. **Install dependencies & build all TypeScript workspaces:**
   ```bash
   npm install
   npm run build
   ```

2. **Start the Cloud Control Plane (`http://localhost:4000`):**
   ```bash
   npm run dev:backend
   ```
   A demo family (`parent@vsavcare.demo` / `DemoPassword123!`) is automatically seeded with a bound Android child (`Pixel 8 (Aarav)`) and iOS child (`iPhone 15 (Maya)`).

3. **Start the Parent Web Dashboard (`http://localhost:3000`):**
   ```bash
   npm run dev:web
   ```

4. **Run the End-to-End Integration Test Suite:**
   (With the backend running on port 4000)
   ```bash
   npm run test:e2e
   ```

5. **Run the Interactive Child Agent CLI Simulator:**
   ```bash
   npm run dev:sim
   ```

6. **Test Live WebRTC Screen Mirroring / Camera locally in Browser:**
   Open `http://localhost:3000`, generate a 9-digit pairing code (`Pair Child`), then click **"Open Child WebRTC Test Streamer"** inside the **Live Remote Context** tab.

## Native Mobile Builds

- **Android (`apps/android-child`, `apps/android-parent`)**: Open either directory in Android Studio (JDK 17, Android SDK 35). Update `API_BASE_URL` in `app/build.gradle.kts` from `http://10.0.2.2:4000` (emulator) to your server LAN/HTTPS URL for physical devices.
- **iOS (`apps/ios-child`, `apps/ios-parent`)**: Requires macOS + Xcode + Apple `com.apple.developer.family-controls` entitlement approved for the main app and every Screen Time extension (`DeviceActivityMonitor`, `ShieldConfiguration`, `ShieldAction`) sharing `group.com.vsavcare.kids`.

See [docs/STORE_COMPLIANCE.md](docs/STORE_COMPLIANCE.md) for Google Play, Apple App Store, COPPA, and GDPR Article 8 architecture details.
"# VSAVCARE" 
