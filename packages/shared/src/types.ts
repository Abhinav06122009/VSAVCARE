export type ChildPlatform = 'android' | 'ios';

export type UserRole = 'parent' | 'child';

export type InstantBlockMode = 'none' | '1h' | '2h' | 'until_midnight' | 'manual';

export type WebFilterMode = 'unrestricted' | 'blacklist' | 'whitelist';

export type CallFilterMode = 'unrestricted' | 'blacklist' | 'whitelist';

export type LiveStreamKind = 'screen' | 'camera_front' | 'camera_rear' | 'audio_oneway';

export interface PlatformCapabilities {
  liveScreenMirroring: boolean;
  liveRemoteCamera: boolean;
  liveOneWayAudio: boolean;
  notificationsSync: boolean;
  socialContentDetection: boolean;
  aiContentDetection: boolean;
  autoBlockNewApps: boolean;
  geofencedDowntime: boolean;
  webTimeLimits: boolean; // iOS-exclusive per feature matrix
  inappropriateImageDetection: boolean;
  supervisionModeSupported: boolean;
}

export function getPlatformCapabilities(platform: ChildPlatform): PlatformCapabilities {
  if (platform === 'android') {
    return {
      liveScreenMirroring: true,
      liveRemoteCamera: true,
      liveOneWayAudio: true,
      notificationsSync: true,
      socialContentDetection: true,
      aiContentDetection: true,
      autoBlockNewApps: true,
      geofencedDowntime: true,
      webTimeLimits: false,
      inappropriateImageDetection: true,
      supervisionModeSupported: false,
    };
  }
  return {
    liveScreenMirroring: false,
    liveRemoteCamera: false,
    liveOneWayAudio: false,
    notificationsSync: false,
    socialContentDetection: false,
    aiContentDetection: false,
    autoBlockNewApps: false,
    geofencedDowntime: false,
    webTimeLimits: true,
    inappropriateImageDetection: true,
    supervisionModeSupported: true,
  };
}

export interface ChildDevice {
  id: string;
  familyId: string;
  name: string;
  platform: ChildPlatform;
  osVersion: string;
  agentVersion: string;
  isOnline: boolean;
  batteryLevel: number;
  isSupervised: boolean;
  accessibilityEnabled: boolean;
  vpnFilterEnabled: boolean;
  lastSeenAt: string;
  createdAt: string;
  capabilities: PlatformCapabilities;
}

export interface AppTimeLimit {
  packageName: string;
  appName: string;
  dailyLimitMinutes: number; // 0 = blocked
  alwaysAllowed: boolean;
  usedTodayMinutes: number;
}

export interface DowntimeSchedule {
  id: string;
  name: string;
  enabled: boolean;
  daysOfWeek: number[]; // 0=Sun..6=Sat
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  geofenceId?: string | null;
}

export interface WebTimeLimitRule {
  id: string;
  domain: string;
  dailyLimitMinutes: number;
  downtimeStart?: string | null;
  downtimeEnd?: string | null;
}

export interface StudyAppSpec {
  packageName: string;
  appName: string;
}

export const DEFAULT_STUDY_APPS: StudyAppSpec[] = [
  { packageName: 'xyz.penpencil.physicswala', appName: 'Physics Wallah (PW)' },
  { packageName: 'in.gov.diksha.app', appName: 'DIKSHA / NCERT' },
  { packageName: 'org.khanacademy.android', appName: 'Khan Academy' },
  { packageName: 'com.adobe.reader', appName: 'Adobe Acrobat PDF' },
  { packageName: 'com.google.android.apps.classroom', appName: 'Google Classroom' },
  { packageName: 'com.google.android.apps.docs', appName: 'Google Docs' },
  { packageName: 'com.android.calculator2', appName: 'Calculator' },
  { packageName: 'com.android.dialer', appName: 'Phone' },
];

export interface DevicePolicy {
  deviceId: string;
  version: number;
  updatedAt: string;
  totalDailyLimitMinutes: number | null;
  instantBlockMode: InstantBlockMode;
  instantBlockExpiresAt: string | null;
  autoBlockNewApps: boolean;
  studyFocusModeEnabled?: boolean;
  studyWhitelistPackages?: string[];
  bonusRewardMinutesToday?: number;
  appLimits: AppTimeLimit[];
  downtimeSchedules: DowntimeSchedule[];
  webFilterMode: WebFilterMode;
  blockedCategories: string[];
  webBlacklist: string[];
  webWhitelist: string[];
  webTimeLimits: WebTimeLimitRule[];
  callFilterMode: CallFilterMode;
  callFilterNumbers: string[];
  smsKeywordDetectionEnabled: boolean;
  socialMonitoringApps: string[];
  aiMonitoringApps: string[];
  enabledRiskCategories: RiskCategoryId[];
  customKeywords: string[];
  youtubeKeywordAlertsEnabled: boolean;
  inappropriateImageDetectionEnabled: boolean;
  drivingSafetyEnabled: boolean;
  tamperProtectionEnabled: boolean;
  settingsTamperGuardEnabled?: boolean;
  blockAppInstallsEnabled?: boolean;
  safeSearchEnabled?: boolean;
  phishingLinkGuardEnabled?: boolean;
  sosEnabled?: boolean;
}

export type RiskCategoryId =
  | 'alcohol'
  | 'amativeness'
  | 'bullying'
  | 'drugs'
  | 'gambling'
  | 'religion_ethnicity'
  | 'self_harm_suicide'
  | 'sexual_content'
  | 'violence'
  | 'profanity'
  | 'scams_grooming';

export interface KeywordAlert {
  id: string;
  deviceId: string;
  sourceType: 'social' | 'ai_chat' | 'sms' | 'youtube' | 'image';
  appPackage: string;
  appName: string;
  riskCategory: RiskCategoryId | 'inappropriate_image';
  matchedKeyword: string;
  excerptRedacted: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  screenshotBase64?: string | null;
  createdAt: string;
}

export interface SosAlert {
  id: string;
  deviceId: string;
  familyId: string;
  latitude: number | null;
  longitude: number | null;
  note: string;
  audioBase64?: string | null;
  audioDurationSeconds?: number;
  acknowledged: boolean;
  createdAt: string;
}

export interface SecurityEvent {
  id: string;
  deviceId: string;
  eventType:
    | 'tamper_attempt'
    | 'safe_mode_boot'
    | 'package_install_blocked'
    | 'phishing_blocked'
    | 'vpn_bypass_attempt'
    | 'low_battery'
    | 'device_offline'
    | 'sos';
  details: string;
  severity: 'medium' | 'high' | 'critical';
  createdAt: string;
}

export interface RewardGrant {
  id: string;
  deviceId: string;
  familyId: string;
  title: string;
  bonusMinutes: number;
  grantedBy: string;
  createdAt: string;
}

export interface WeeklyActivityReport {
  deviceId: string;
  deviceName: string;
  periodStart: string;
  periodEnd: string;
  totalScreenMinutes: number;
  dailyAverageMinutes: number;
  blockedWebCount: number;
  safetyAlertsCount: number;
  securityEventsCount: number;
  topApps: Array<{ packageName: string; appName: string; totalMinutes: number }>;
  dailyBreakdown: Array<{ date: string; minutes: number }>;
}

export interface SyncedNotification {
  id: string;
  deviceId: string;
  appPackage: string;
  appName: string;
  title: string;
  body: string;
  createdAt: string;
  expiresAt: string;
}

export interface AppUsageRecord {
  id: string;
  deviceId: string;
  date: string;
  packageName: string;
  appName: string;
  screenTimeMinutes: number;
  notificationCount: number;
  cellularDataMb: number;
}

export interface WebVisitLog {
  id: string;
  deviceId: string;
  url: string;
  domain: string;
  category: string;
  action: 'allowed' | 'blocked';
  visitedAt: string;
}

export interface GeofenceZone {
  id: string;
  familyId: string;
  deviceId: string;
  name: string;
  zoneType: 'safe' | 'restricted';
  latitude: number;
  longitude: number;
  radiusMeters: number;
  alertOnEnter: boolean;
  alertOnExit: boolean;
  triggerDowntimeOnEnter: boolean;
}

export interface LocationPoint {
  id: string;
  deviceId: string;
  latitude: number;
  longitude: number;
  accuracyMeters: number;
  speedKmh: number;
  recordedAt: string;
}

export interface DrivingTrip {
  id: string;
  deviceId: string;
  startedAt: string;
  endedAt: string;
  distanceKm: number;
  maxSpeedKmh: number;
  speedingEvents: number;
  hardBrakingEvents: number;
  rapidAccelerationEvents: number;
}

export interface UnlockRequest {
  id: string;
  deviceId: string;
  familyId: string;
  packageName: string;
  appName: string;
  reason: string;
  requestedMinutes: number;
  status: 'pending' | 'approved' | 'denied';
  createdAt: string;
  resolvedAt?: string | null;
}

export interface FamilyChatMessage {
  id: string;
  familyId: string;
  senderRole: UserRole;
  senderName: string;
  messageType: 'text' | 'audio' | 'photo' | 'system';
  content: string;
  createdAt: string;
}

export interface ComplianceConsentRecord {
  id: string;
  familyId: string;
  parentEmail: string;
  jurisdiction: 'US_COPPA' | 'EU_GDPR_K' | 'UK_AADC' | 'GLOBAL';
  verifiableConsentMethod: 'email_otp_ack' | 'payment_card_microcheck' | 'signed_guardian_attestation';
  childAgeBracket: 'under_13' | '13_to_15' | '16_to_17';
  retentionDaysUsage: number;
  retentionHoursNotifications: number;
  consentedAt: string;
}

export type WsSignalMessage =
  | { type: 'auth'; token: string }
  | { type: 'policy_updated'; deviceId: string; policy: DevicePolicy }
  | {
      type: 'command';
      deviceId: string;
      command: 'instant_block' | 'release_block' | 'sync_now' | 'start_stream' | 'stop_stream' | 'toggle_flashlight';
      payload?: Record<string, unknown>;
    }
  | { type: 'webrtc_signal'; deviceId: string; fromRole: UserRole; streamKind?: LiveStreamKind; signal: Record<string, unknown> }
  | { type: 'telemetry_event'; deviceId: string; event: string; data: unknown }
  | { type: 'device_status'; deviceId: string; isOnline: boolean; batteryLevel: number }
  | { type: 'chat_message'; message: FamilyChatMessage }
  | { type: 'unlock_request'; request: UnlockRequest }
  | { type: 'alert_created'; alert: KeywordAlert }
  | { type: 'geofence_alert'; deviceId: string; zoneName: string; transition: 'enter' | 'exit'; recordedAt: string }
  | { type: 'sos_alert'; sos: SosAlert }
  | { type: 'security_event'; event: SecurityEvent };
