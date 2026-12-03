package com.vsavcare.parent.ui

import android.app.Application
import android.content.Intent
import androidx.lifecycle.AndroidViewModel
import com.vsavcare.parent.network.DeviceSummary
import com.vsavcare.parent.network.ParentApiClient
import com.vsavcare.parent.network.UnlockRequestItem
import com.vsavcare.parent.network.WeeklySummary
import com.vsavcare.parent.notifications.ParentAlertService
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlin.concurrent.thread

data class ParentUiState(
    val serverUrl: String = "http://192.168.1.2:4000",
    val loggedIn: Boolean = false,
    val devices: List<DeviceSummary> = emptyList(),
    val unlockRequests: List<UnlockRequestItem> = emptyList(),
    val weeklyReport: WeeklySummary? = null,
    val pairingCode: String? = null,
    val status: String = "Sign in to manage bound child devices"
)

class ParentViewModel(application: Application) : AndroidViewModel(application) {
    private val ctx get() = getApplication<Application>()

    private val _state = MutableStateFlow(initUiState())
    val state: StateFlow<ParentUiState> = _state

    private fun initUiState(): ParentUiState {
        ParentApiClient.initSession(ctx)
        val hasToken = ParentApiClient.jwtToken != null
        if (hasToken) {
            try {
                ctx.startForegroundService(Intent(ctx, ParentAlertService::class.java))
            } catch (_: Exception) {
            }
        }
        return ParentUiState(
            serverUrl = ParentApiClient.baseUrl,
            loggedIn = hasToken,
            status = if (hasToken) "Session restored — tap Sync to load fleet" else "Sign in to manage bound child devices"
        )
    }

    fun login(serverUrl: String, email: String, password: String) {
        ParentApiClient.saveBaseUrl(ctx, serverUrl)
        _state.value = _state.value.copy(serverUrl = ParentApiClient.baseUrl, status = "Signing in...")
        thread {
            val res = ParentApiClient.login(ctx, email, password)
            if (res.isSuccess) {
                try {
                    ctx.startForegroundService(Intent(ctx, ParentAlertService::class.java))
                } catch (_: Exception) {
                }
                _state.value = _state.value.copy(loggedIn = true)
                refreshDashboardData()
            } else {
                _state.value = _state.value.copy(status = "Login failed: ${res.exceptionOrNull()?.message}")
            }
        }
    }

    fun refreshDashboardData() {
        thread {
            val devs = ParentApiClient.fetchDevices().getOrDefault(emptyList())
            val reqs = ParentApiClient.fetchUnlockRequests().getOrDefault(emptyList())
            val rep = devs.firstOrNull()?.let { ParentApiClient.fetchWeeklyReport(it.id).getOrNull() }
            _state.value = _state.value.copy(
                devices = devs,
                unlockRequests = reqs,
                weeklyReport = rep,
                status = "Connected • ${devs.size} bound devices"
            )
        }
    }

    fun generatePairingCode() {
        thread {
            val code = ParentApiClient.generatePairingCode().getOrNull()
            _state.value = _state.value.copy(pairingCode = code)
        }
    }

    fun setInstantBlock(device: DeviceSummary, mode: String) {
        thread {
            ParentApiClient.setInstantBlock(device.id, mode)
            if (mode == "none") {
                ParentApiClient.setStudyFocusMode(device.id, false)
            }
            _state.value = _state.value.copy(
                status = if (mode == "none") "Released locks on ${device.name}" else "Instant Block ($mode) sent to ${device.name}"
            )
        }
    }

    fun setStudyFocusMode(device: DeviceSummary, enabled: Boolean) {
        thread {
            ParentApiClient.setStudyFocusMode(device.id, enabled)
            _state.value = _state.value.copy(status = "Study Focus Mode ${if (enabled) "ON" else "OFF"} for ${device.name}")
        }
    }

    fun resolveUnlockRequest(requestId: String, decision: String) {
        thread {
            ParentApiClient.resolveUnlockRequest(requestId, decision)
            refreshDashboardData()
        }
    }
}
