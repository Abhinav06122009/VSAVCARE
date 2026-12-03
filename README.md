# VSAVCARE — Cross-Platform Parental Control Suite

VSAVCARE is a full-stack family safety and parental control platform modeled on commercial suites (such as AirDroid Parental Control), combining screen-time enforcement, Study/Exam Focus Mode, DNS-level web filtering, location/geofencing, driving safety, privacy-preserving Hinglish/English social & AI chat keyword detection, One-Tap SOS Panic with ambient audio, and Android-only WebRTC live remote context.

## Workspace Architecture

| Path | Component | Stack & Key Modules |
| :--- | :--- | :--- |
| `packages/shared` | Domain types, Hinglish + AI safety lexicon, 30 web categories | TypeScript (`types.ts`, `safetyLexicon.ts`, `webCategories.ts`) |
| `apps/backend` | Modular Cloud Control Plane (JWT, 9-digit pairing, WebSockets, WebRTC signaling, SQLite, TTL auto-purge, rate limiting) | Node.js, Fastify (`routes/`, `services/`, `middleware/rateLimit.ts`) |
| `apps/web` | Futuristic Guardian OS Web Dashboard + `/downloads` APK portal + `/child-webrtc-sim` | Next.js 15, React 19, Tailwind CSS (`components/dashboard/*`) |
| `apps/child-simulator` | Offline policy evaluator, interactive CLI simulator, and 11-check E2E integration suite | Node.js, TypeScript, `ws` |
| `apps/android-child` | Android Child Agent (`com.vsavcare.kids`): Prominent Disclosure, Accessibility blocker, PackageInstaller/Settings tamper guard, Study Mode, `VpnService` UDP DNS proxy, `BootReceiver` + `WorkManager`, `OfflineQueueStore`, SOS 30s audio + GPS, WebRTC | Kotlin, Jetpack Compose, `ChildViewModel`, Gradle |
| `apps/android-parent` | Play-Store-compliant Parent App (`com.vsavcare.parent`): `ParentViewModel`, FCM `VSAVFirebaseMessagingService` + live `ParentAlertService`, Instant Block, Study Mode, Unlock Requests, Weekly Digest | Kotlin, Jetpack Compose, Gradle |
| `apps/ios-child` | iOS Child Agent (`FamilyControls`, `ManagedSettings`, `DeviceActivityMonitor`, `ShieldConfiguration`, `ShieldAction`, App Group `SharedPolicyStore`) | Swift, SwiftUI, XcodeGen `project.yml`, `Package.swift` |
| `apps/ios-parent` | iOS Parent Companion App | Swift, SwiftUI, XcodeGen `project.yml`, `Package.swift` |

## Security & Family Features

- **Study / Exam Focus Mode:** Whitelist-only lock permitting only parent-approved study apps (Physics Wallah, DIKSHA/NCERT, Khan Academy, Adobe Acrobat PDF, Google Classroom, Calculator, Dialer).
- **One-Tap SOS Panic + Ambient Audio:** Child taps SOS to transmit live GPS coordinates plus an AAC ambient audio clip directly to the Parent Dashboard banner and notification channels.
- **"Request More Time" & Rewards:** Child submits unlock requests; parents approve/deny in one tap or grant bonus screen-time reward minutes.
- **Tamper & Safe-Mode Alerts:** Guards `com.android.settings` (Force Stop / Uninstall / Device Admin removal), blocks unauthorized `PackageInstaller` installs, and detects Android Safe Mode boots (`isSafeMode`).
- **AI Hinglish Safety Detection:** Scans social & AI chat apps on-device for English and Hinglish self-harm, cyberbullying, substance, grooming, OTP-scam, and suspicious short-link patterns without archiving full transcripts.
- **Offline Policy Enforcement & Queued Sync:** `PolicyRepository` enforces rules locally without internet; `OfflineQueueStore` + `PolicySyncWorker` (`WorkManager`) flush missed telemetry when connectivity restores.
- **Low Battery & Offline Watchdog:** Alerts parents when child battery drops `<= 15%` or device stays offline `> 30` minutes.
- **Weekly Activity Report:** 7-day screen time breakdown, top apps, blocked websites, and security event counts (`GET /api/devices/:deviceId/weekly-report`).

## Running Locally

1. **Install & Build:**
   ```bash
   npm install
   npm run build
   ```

2. **Start Cloud Control Plane (`http://localhost:4000`) & Web Dashboard (`http://localhost:3005`):**
   ```bash
   npm run dev:backend
   npm run dev:web
   ```
   Demo login: `parent@vsavcare.demo` / `DemoPassword123!`
   Android APK installer page over Wi-Fi: `http://<YOUR-PC-LAN-IP>:3005/downloads`

3. **Run All Unit & End-to-End Tests:**
   ```bash
   # TypeScript unit tests (packages/shared, apps/backend, apps/child-simulator)
   npm test

   # End-to-End integration tests (with backend running on port 4000)
   npm run test:e2e
   ```

4. **Run Native Android Unit Tests & Build APKs:**
   ```powershell
   # Android Child (PolicyRepositoryTest)
   cd apps/android-child
   gradle testDebugUnitTest assembleDebug --no-daemon

   # Android Parent (ParentApiClientTest)
   cd apps/android-parent
   gradle testDebugUnitTest assembleDebug --no-daemon
   ```

## iOS XcodeGen & SwiftPM Setup (macOS)

1. Install XcodeGen (`brew install xcodegen`).
2. Generate the multi-target Xcode project (main app + `DeviceActivityMonitor`, `ShieldConfiguration`, `ShieldAction` extensions):
   ```bash
   cd apps/ios-child
   xcodegen generate
   open VSAVCAREKids.xcodeproj
   ```
3. Do the same in `apps/ios-parent` (`xcodegen generate && open VSAVCAREParent.xcodeproj`).
4. Configure your Apple Team ID and request the `com.apple.developer.family-controls` entitlement for every target bundle ID sharing `group.com.vsavcare.kids`.

See [docs/STORE_COMPLIANCE.md](docs/STORE_COMPLIANCE.md) for Google Play, Apple App Store, COPPA (Apr 2026), and GDPR Article 8 details.
