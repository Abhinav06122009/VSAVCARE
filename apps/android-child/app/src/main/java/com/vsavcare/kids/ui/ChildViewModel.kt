package com.vsavcare.kids.ui

import android.Manifest
import android.app.AppOpsManager
import android.app.Application
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.location.LocationManager
import android.os.Build
import android.os.Process
import android.provider.Settings
import androidx.core.content.ContextCompat
import androidx.lifecycle.AndroidViewModel
import com.vsavcare.kids.location.LocationGeofenceService
import com.vsavcare.kids.media.SosAudioCapture
import com.vsavcare.kids.network.ControlPlaneClient
import com.vsavcare.kids.policy.PolicyRepository
import com.vsavcare.kids.usage.UsageTrackerService
import com.vsavcare.kids.vpn.ParentalVpnService
import com.vsavcare.kids.work.PolicySyncWorker
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlin.concurrent.thread

data class ChildUiState(
    val disclosureAccepted: Boolean = false,
    val isBound: Boolean = false,
    val serverUrl: String = "http://192.168.1.2:4000",
    val deviceName: String = Build.MODEL ?: "Child Android Phone",
    val isBinding: Boolean = false,
    val isCapturingSos: Boolean = false,
    val statusText: String = "Ready to bind to parent family",
    val accessibilityOn: Boolean = false,
    val overlayOn: Boolean = false,
    val usageStatsOn: Boolean = false,
    val vpnOn: Boolean = false
)

class ChildViewModel(application: Application) : AndroidViewModel(application) {
    private val ctx: Context get() = getApplication()

    private val _state = MutableStateFlow(loadInitialState())
    val state: StateFlow<ChildUiState> = _state

    private fun loadInitialState(): ChildUiState {
        val bound = PolicyRepository.getToken(ctx) != null
        val devId = PolicyRepository.getDeviceId(ctx)
        return ChildUiState(
            disclosureAccepted = PolicyRepository.isDisclosureAccepted(ctx),
            isBound = bound,
            serverUrl = PolicyRepository.getServerUrl(ctx),
            statusText = if (bound) "Shield Active • Device ${devId?.take(8)}..." else "Enter 9-digit pairing code from Parent Dashboard",
            accessibilityOn = isAccessibilityOn(),
            overlayOn = Settings.canDrawOverlays(ctx),
            usageStatsOn = hasUsageStats(),
            vpnOn = ParentalVpnService.isRunning
        )
    }

    fun acceptDisclosure() {
        PolicyRepository.saveDisclosureAccepted(ctx)
        _state.value = _state.value.copy(disclosureAccepted = true)
    }

    fun refreshDiagnostics() {
        _state.value = _state.value.copy(
            isBound = PolicyRepository.getToken(ctx) != null,
            accessibilityOn = isAccessibilityOn(),
            overlayOn = Settings.canDrawOverlays(ctx),
            usageStatsOn = hasUsageStats(),
            vpnOn = ParentalVpnService.isRunning
        )
    }

    fun bindDevice(serverUrl: String, code: String, deviceName: String, onBoundSuccess: () -> Unit) {
        _state.value = _state.value.copy(isBinding = true, serverUrl = serverUrl, deviceName = deviceName)
        thread {
            val res = ControlPlaneClient.bindWithNineDigitCode(ctx, serverUrl, code.trim(), deviceName.trim())
            val next = res.fold(
                onSuccess = { devId ->
                    PolicySyncWorker.schedule(ctx)
                    startUsageServiceSafely()
                    onBoundSuccess()
                    _state.value.copy(isBinding = false, isBound = true, statusText = "Bound & Active • Device ${devId.take(8)}...")
                },
                onFailure = { err ->
                    _state.value.copy(isBinding = false, statusText = "Error: ${err.message}")
                }
            )
            _state.value = next
        }
    }

    fun triggerSosWithAudio() {
        _state.value = _state.value.copy(isCapturingSos = true, statusText = "Capturing GPS + 10s SOS ambient audio...")
        val coords = getLastKnownCoords()
        SosAudioCapture.captureAmbientClipAsync(ctx, durationSeconds = 10) { audioB64, secs ->
            ControlPlaneClient.sendSosAlert(
                ctx,
                coords?.first,
                coords?.second,
                "SOS Emergency triggered by child from VSAVCARE Kids!",
                audioBase64 = audioB64,
                audioDurationSeconds = secs
            )
            _state.value = _state.value.copy(
                isCapturingSos = false,
                statusText = if (audioB64 != null) "SOS + ${secs}s Audio + GPS sent to Parent!" else "SOS + GPS sent to Parent!"
            )
        }
    }

    fun requestExtraTime(pkg: String, appName: String, mins: Int) {
        ControlPlaneClient.sendUnlockRequest(ctx, pkg, appName, mins, "Homework completed — requesting extra time")
        _state.value = _state.value.copy(statusText = "Sent +${mins}m unlock request for $appName")
    }

    fun sendFamilyChat(msg: String) {
        if (msg.isBlank()) return
        ControlPlaneClient.sendFamilyChat(ctx, msg.trim())
        _state.value = _state.value.copy(statusText = "Message sent to Family Chat")
    }

    fun startUsageServiceSafely() {
        try {
            ctx.startForegroundService(Intent(ctx, UsageTrackerService::class.java))
        } catch (_: Exception) {
        }
    }

    fun startLocationServiceSafely() {
        val hasFine = ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
        val hasCoarse = ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
        if (hasFine || hasCoarse) {
            try {
                ctx.startForegroundService(Intent(ctx, LocationGeofenceService::class.java))
            } catch (_: Exception) {
            }
        }
    }

    private fun getLastKnownCoords(): Pair<Double, Double>? {
        val hasFine = ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
        val hasCoarse = ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
        if (!hasFine && !hasCoarse) return null
        return try {
            val lm = ctx.getSystemService(Context.LOCATION_SERVICE) as LocationManager
            val loc = lm.getLastKnownLocation(LocationManager.GPS_PROVIDER)
                ?: lm.getLastKnownLocation(LocationManager.NETWORK_PROVIDER)
            loc?.let { it.latitude to it.longitude }
        } catch (_: Exception) {
            null
        }
    }

    private fun isAccessibilityOn(): Boolean {
        val enabled = Settings.Secure.getString(ctx.contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES).orEmpty()
        return enabled.contains(ctx.packageName)
    }

    private fun hasUsageStats(): Boolean {
        val appOps = ctx.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
        val mode = appOps.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), ctx.packageName)
        return mode == AppOpsManager.MODE_ALLOWED
    }
}
