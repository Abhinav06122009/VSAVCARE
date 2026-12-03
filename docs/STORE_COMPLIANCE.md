# Store Policy & Youth-Privacy Compliance Guide

## 1. Platform Parity Boundaries

| Capability | Android Child (`com.vsavcare.kids`) | iOS Child (`VSAVCAREKids`) |
| :--- | :--- | :--- |
| Usage Reports, App Limits, Instant Block, Downtime | Yes (`AccessibilityService` / `UsageStatsManager`) | Yes (`FamilyControls` / `ManagedSettings` / `DeviceActivity`) |
| Auto-block Newly Installed Apps & Geofenced Downtime | Yes | No |
| Live Screen Mirroring, Remote Camera, One-Way Audio | Yes (WebRTC; Android 14+ per-session `MediaProjection` consent) | No (Blocked by iOS sandbox) |
| Real-time Notification Sync (48h TTL) | Yes (`NotificationListenerService`) | No |
| Social (14 apps) & AI Chat (ChatGPT, Gemini, Character AI) Keyword Detection | Yes (On-device Accessibility scanning) | No (App time limits only) |
| Website Filtering (30+ categories) | Yes (`VpnService` local DNS tunnel) | Yes (`ManagedSettings` / Safe Browser) |
| Per-URL Web Time Limits | No | Yes |
| Tamper / Uninstall Deterrence | `DeviceAdminReceiver` + Admin Code | USB-enrolled iOS Supervision Mode |

## 2. Google Play Policy & Android OS Constraints

- **Separate Parent & Child Packaging**: `apps/android-parent` omits `AccessibilityService`, `VpnService`, `READ_SMS`, and `READ_CALL_LOG` so it cleanly passes Google Play review.
- **AccessibilityService**: `apps/android-child` does **not** set `android:isAccessibilityTool="true"` (reserved for disability assistance) and displays an in-app prominent disclosure before navigating to System Settings.
- **Android 13–15+ Restricted Settings**: Sideloaded APKs require enabling *Allow restricted settings* in App Info before Accessibility and Notification Listener toggles unlock.
- **Android 14+ Foreground Service Types**: `LiveMediaService` declares `mediaProjection|camera|microphone` in `AndroidManifest.xml` and requests per-session `MediaProjection` consent.

## 3. Apple App Store & Screen Time Entitlements

- Apply for `com.apple.developer.family-controls` for **every** target bundle ID (main app + `DeviceActivityMonitorExtension` + `ShieldConfigurationExtension` + `ShieldActionExtension`).
- All targets share opaque `ApplicationToken` / `WebDomainToken` selections via App Group `group.com.vsavcare.kids`.
- Because `ShieldActionDelegate` only supports `.none`, `.defer`, and `.close`, the shield action triggers a local notification prompting the child to open the app to submit an unlock request.

## 4. COPPA (Amended April 22, 2026) & GDPR Article 8

- **Verifiable Parental Consent (VPC)**: Enforced during family registration (`POST /api/auth/register`) with recorded jurisdiction (`US_COPPA`, `EU_GDPR_K`, `UK_AADC`), consent method, and child age bracket.
- **Data Minimization & Strict TTL Expiry**:
  - Social & AI chat detection runs **on-device**; only matched keywords and short redacted excerpts are transmitted (no full chat transcript archiving).
  - Synced notifications automatically expire and are purged after **48 hours** (`notifications_sync.expires_at`).
  - Usage reports, location points, and web visit logs enforce a **30-day** rolling window (`runTtlPurge`).
  - Parent-side live audio/video recordings use browser `MediaRecorder` / local storage only — **zero server storage**.
