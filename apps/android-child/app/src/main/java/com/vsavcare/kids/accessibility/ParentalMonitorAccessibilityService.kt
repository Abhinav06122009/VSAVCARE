package com.vsavcare.kids.accessibility

import android.accessibilityservice.AccessibilityService
import android.content.Intent
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import com.vsavcare.kids.network.ControlPlaneClient
import com.vsavcare.kids.policy.PolicyRepository
import com.vsavcare.kids.ui.BlockShieldActivity
import java.util.Locale

/**
 * Monitors active foreground packages for:
 * 1. Instant Block / Downtime / Daily Limits
 * 2. Anti-Tamper Settings Guard (blocks Force Stop / Uninstall / Device Admin removal)
 * 3. Unauthorized APK Install Blocker (PackageInstaller)
 * 4. On-device Social (14 apps) & AI Chat (ChatGPT, Gemini, Character AI) keyword scanning
 */
class ParentalMonitorAccessibilityService : AccessibilityService() {

    private var lastAlertSignature = ""
    private var lastAlertTimeMs = 0L
    private var lastSecurityEventMs = 0L

    private val installerPackages = setOf(
        "com.android.packageinstaller",
        "com.google.android.packageinstaller"
    )

    private val tamperScreenMarkers = listOf(
        "force stop",
        "uninstall vsavcare",
        "deactivate & uninstall",
        "remove active device admin",
        "vsavcare safety monitor",
        "allow restricted settings"
    )

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        val pkg = event?.packageName?.toString() ?: return

        // 1. Block unauthorized APK installs when enabled
        if (pkg in installerPackages && PolicyRepository.isBlockAppInstallsEnabled(this)) {
            triggerShieldAndReport(
                pkg = pkg,
                eventType = "package_install_blocked",
                details = "Blocked unauthorized APK / app installation screen ($pkg)"
            )
            return
        }

        // 2. Settings Tamper Guard (prevents child from disabling VSAVCARE protections)
        if (pkg == "com.android.settings" && PolicyRepository.isSettingsTamperGuardEnabled(this)) {
            rootInActiveWindow?.let { root ->
                if (containsTamperMarker(root)) {
                    triggerShieldAndReport(
                        pkg = "com.android.settings",
                        eventType = "tamper_attempt",
                        details = "Child attempted to access VSAVCARE Uninstall / Force Stop / Accessibility Settings"
                    )
                    return
                }
            }
        }

        // 3. Instant App / Downtime / App Budget Blocking
        if (PolicyRepository.isAppBlocked(this, pkg)) {
            performGlobalAction(GLOBAL_ACTION_HOME)
            launchShield(pkg)
            return
        }

        // 4. On-Device Social & AI Keyword Content Detection
        if (event.eventType == AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED &&
            pkg in PolicyRepository.getMonitoredChatPackages(this)
        ) {
            rootInActiveWindow?.let { root ->
                scanNodeHierarchy(root, pkg)
            }
        }
    }

    private fun triggerShieldAndReport(pkg: String, eventType: String, details: String) {
        performGlobalAction(GLOBAL_ACTION_HOME)
        launchShield(pkg)
        val now = System.currentTimeMillis()
        if (now - lastSecurityEventMs > 10_000L) {
            lastSecurityEventMs = now
            ControlPlaneClient.sendSecurityEvent(this, eventType, details, "critical")
        }
    }

    private fun launchShield(pkg: String) {
        val intent = Intent(this, BlockShieldActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            putExtra("BLOCKED_PKG", pkg)
        }
        startActivity(intent)
    }

    private fun containsTamperMarker(node: AccessibilityNodeInfo): Boolean {
        val text = node.text?.toString()?.lowercase(Locale.US)
        if (text != null && tamperScreenMarkers.any { text.contains(it) }) {
            return true
        }
        for (i in 0 until node.childCount) {
            val child = node.getChild(i) ?: continue
            if (containsTamperMarker(child)) return true
        }
        return false
    }

    private fun scanNodeHierarchy(node: AccessibilityNodeInfo, pkg: String) {
        node.text?.toString()?.let { text ->
            val match = PolicyRepository.findRiskyKeyword(this, text)
            if (match != null) {
                val sig = "$pkg:${match.keyword}"
                val now = System.currentTimeMillis()
                if (sig != lastAlertSignature || now - lastAlertTimeMs > 30_000L) {
                    lastAlertSignature = sig
                    lastAlertTimeMs = now
                    ControlPlaneClient.sendKeywordAlertAsync(this, pkg, match)
                }
            }
        }
        for (i in 0 until node.childCount) {
            node.getChild(i)?.let { scanNodeHierarchy(it, pkg) }
        }
    }

    override fun onInterrupt() {
        // Release transient references when interrupted
    }
}
