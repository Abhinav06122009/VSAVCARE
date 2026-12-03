package com.vsavcare.kids.ui

import android.Manifest
import android.app.Activity
import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.media.projection.MediaProjectionManager
import android.net.Uri
import android.net.VpnService
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.vsavcare.kids.admin.TamperDeviceAdminReceiver
import com.vsavcare.kids.media.LiveMediaService
import com.vsavcare.kids.network.ControlPlaneClient
import com.vsavcare.kids.policy.PolicyRepository
import com.vsavcare.kids.vpn.ParentalVpnService
import com.vsavcare.kids.work.PolicySyncWorker

private val CyberDarkTheme = darkColorScheme(
    primary = Color(0xFF22D3EE),
    secondary = Color(0xFF6366F1),
    background = Color(0xFF050811),
    surface = Color(0xFF0F172A),
    onBackground = Color(0xFFE2E8F0),
    onSurface = Color(0xFFE2E8F0)
)

class MainActivity : ComponentActivity() {
    private val viewModel: ChildViewModel by viewModels()

    private val permissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { grants ->
        val locGranted = grants[Manifest.permission.ACCESS_FINE_LOCATION] == true ||
            grants[Manifest.permission.ACCESS_COARSE_LOCATION] == true
        if (locGranted && PolicyRepository.getToken(this) != null) {
            viewModel.startLocationServiceSafely()
        }
        viewModel.refreshDiagnostics()
    }

    private val mediaProjectionLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { res ->
        if (res.resultCode == Activity.RESULT_OK && res.data != null) {
            startForegroundService(Intent(this, LiveMediaService::class.java).apply {
                putExtra(LiveMediaService.EXTRA_KIND, "screen")
                putExtra(LiveMediaService.EXTRA_RESULT_CODE, res.resultCode)
                putExtra(LiveMediaService.EXTRA_RESULT_DATA, res.data)
            })
        }
    }

    private val vpnLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { res ->
        if (res.resultCode == Activity.RESULT_OK) {
            startService(Intent(this, ParentalVpnService::class.java))
            viewModel.refreshDiagnostics()
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        ControlPlaneClient.onCommandListener = { cmd, payload ->
            if (cmd == "start_stream") {
                val kind = payload?.optString("kind") ?: "audio_oneway"
                runOnUiThread { launchLiveMedia(kind) }
            }
        }

        if (PolicyRepository.getToken(this) != null) {
            ControlPlaneClient.connectWebSocket(this)
            PolicySyncWorker.schedule(this)
            viewModel.startUsageServiceSafely()
            viewModel.startLocationServiceSafely()
        }

        setContent {
            MaterialTheme(colorScheme = CyberDarkTheme) {
                val ui by viewModel.state.collectAsState()
                Surface(modifier = Modifier.fillMaxSize()) {
                    if (!ui.disclosureAccepted) {
                        ProminentDisclosureScreen(onAccept = { viewModel.acceptDisclosure() })
                    } else {
                        ChildAgentContent(
                            ui = ui,
                            onRefresh = { viewModel.refreshDiagnostics() },
                            onBind = { srv, code, name ->
                                viewModel.bindDevice(srv, code, name) {
                                    runOnUiThread { requestRuntimePermissions() }
                                }
                            },
                            onRequestPermissions = { requestRuntimePermissions() },
                            onOpenSettings = { action -> startActivity(Intent(action)) },
                            onOpenOverlaySettings = {
                                startActivity(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:$packageName")))
                            },
                            onStartVpn = {
                                val prep = VpnService.prepare(this@MainActivity)
                                if (prep != null) vpnLauncher.launch(prep)
                                else startService(Intent(this@MainActivity, ParentalVpnService::class.java))
                            },
                            onEnableDeviceAdmin = {
                                val comp = ComponentName(this@MainActivity, TamperDeviceAdminReceiver::class.java)
                                startActivity(Intent(DevicePolicyManager.ACTION_ADD_DEVICE_ADMIN).apply {
                                    putExtra(DevicePolicyManager.EXTRA_DEVICE_ADMIN, comp)
                                    putExtra(DevicePolicyManager.EXTRA_ADD_EXPLANATION, "Prevents unauthorized child uninstallation.")
                                })
                            },
                            onTriggerSos = { viewModel.triggerSosWithAudio() },
                            onRequestExtraTime = { viewModel.requestExtraTime("com.zhiliaoapp.musically", "TikTok", 15) },
                            onAllowScreenCast = { launchLiveMedia("screen") },
                            onSendChat = { msg -> viewModel.sendFamilyChat(msg) }
                        )
                    }
                }
            }
        }
    }

    override fun onResume() {
        super.onResume()
        viewModel.refreshDiagnostics()
    }

    private fun requestRuntimePermissions() {
        val perms = mutableListOf(
            Manifest.permission.ACCESS_FINE_LOCATION,
            Manifest.permission.ACCESS_COARSE_LOCATION,
            Manifest.permission.CAMERA,
            Manifest.permission.RECORD_AUDIO
        )
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            perms.add(Manifest.permission.POST_NOTIFICATIONS)
        }
        permissionLauncher.launch(perms.toTypedArray())
    }

    private fun launchLiveMedia(kind: String) {
        if (kind == "screen") {
            val mpm = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
            mediaProjectionLauncher.launch(mpm.createScreenCaptureIntent())
        } else {
            startForegroundService(Intent(this, LiveMediaService::class.java).apply {
                putExtra(LiveMediaService.EXTRA_KIND, kind)
            })
        }
    }
}

@Composable
private fun ChildAgentContent(
    ui: ChildUiState,
    onRefresh: () -> Unit,
    onBind: (String, String, String) -> Unit,
    onRequestPermissions: () -> Unit,
    onOpenSettings: (String) -> Unit,
    onOpenOverlaySettings: () -> Unit,
    onStartVpn: () -> Unit,
    onEnableDeviceAdmin: () -> Unit,
    onTriggerSos: () -> Unit,
    onRequestExtraTime: () -> Unit,
    onAllowScreenCast: () -> Unit,
    onSendChat: (String) -> Unit
) {
    var serverUrl by remember { mutableStateOf(ui.serverUrl) }
    var pairingCode by remember { mutableStateOf("") }
    var deviceName by remember { mutableStateOf(ui.deviceName) }
    var chatMsg by remember { mutableStateOf("") }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(Brush.verticalGradient(listOf(Color(0xFF050811), Color(0xFF0B1328), Color(0xFF050811))))
            .verticalScroll(rememberScrollState())
            .padding(18.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Surface(
            shape = RoundedCornerShape(20.dp),
            color = Color(0xFF0F172A),
            border = BorderStroke(1.dp, Color(0xFF22D3EE).copy(alpha = 0.4f)),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text("VSAVCARE GUARDIAN KIDS", style = MaterialTheme.typography.labelSmall, color = Color(0xFF22D3EE), fontWeight = FontWeight.Bold)
                Text("Child Protection Agent", style = MaterialTheme.typography.headlineSmall, color = Color.White, fontWeight = FontWeight.Bold)
                Text(ui.statusText, style = MaterialTheme.typography.bodySmall, color = Color(0xFF94A3B8))
            }
        }

        Surface(
            shape = RoundedCornerShape(18.dp),
            color = Color(0xFF0F172A),
            border = BorderStroke(1.dp, Color(0xFF1E293B)),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Text("SHIELD DIAGNOSTICS", style = MaterialTheme.typography.labelSmall, color = Color(0xFF94A3B8))
                    OutlinedButton(onClick = onRefresh) { Text("Refresh", color = Color(0xFF22D3EE)) }
                }
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    StatusChip("Accessibility", ui.accessibilityOn, Modifier.weight(1f))
                    StatusChip("Overlay", ui.overlayOn, Modifier.weight(1f))
                }
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    StatusChip("UsageStats", ui.usageStatsOn, Modifier.weight(1f))
                    StatusChip("VPN DNS", ui.vpnOn, Modifier.weight(1f))
                }
            }
        }

        Surface(
            shape = RoundedCornerShape(18.dp),
            color = Color(0xFF0F172A),
            border = BorderStroke(1.dp, Color(0xFF1E293B)),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("FAMILY PAIRING", style = MaterialTheme.typography.labelSmall, color = Color(0xFF22D3EE))
                OutlinedTextField(value = serverUrl, onValueChange = { serverUrl = it }, label = { Text("Server URL") }, modifier = Modifier.fillMaxWidth())
                OutlinedTextField(value = pairingCode, onValueChange = { pairingCode = it }, label = { Text("9-Digit Pairing Code") }, modifier = Modifier.fillMaxWidth())
                OutlinedTextField(value = deviceName, onValueChange = { deviceName = it }, label = { Text("Device Name") }, modifier = Modifier.fillMaxWidth())
                Button(
                    enabled = !ui.isBinding,
                    onClick = { onBind(serverUrl, pairingCode, deviceName) },
                    colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF4F46E5)),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(if (ui.isBinding) "Binding..." else "Bind Device to Family", color = Color.White)
                }
            }
        }

        Surface(
            shape = RoundedCornerShape(18.dp),
            color = Color(0xFF0F172A),
            border = BorderStroke(1.dp, Color(0xFF1E293B)),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("ACTIVATION STEPS", style = MaterialTheme.typography.labelSmall, color = Color(0xFF22D3EE))
                Button(onClick = onRequestPermissions, colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF0891B2)), modifier = Modifier.fillMaxWidth()) {
                    Text("0. Grant Location, Camera, Mic & Notifications", color = Color.White)
                }
                OutlinedButton(onClick = { onOpenSettings(Settings.ACTION_ACCESSIBILITY_SETTINGS) }, modifier = Modifier.fillMaxWidth()) {
                    Text("1. Enable Accessibility (Allow Restricted Settings first if locked)")
                }
                OutlinedButton(onClick = onOpenOverlaySettings, modifier = Modifier.fillMaxWidth()) {
                    Text("1b. Allow Display Over Other Apps (Block Shield)")
                }
                OutlinedButton(onClick = { onOpenSettings(Settings.ACTION_USAGE_ACCESS_SETTINGS) }, modifier = Modifier.fillMaxWidth()) {
                    Text("2. Grant Usage Stats Access")
                }
                OutlinedButton(onClick = { onOpenSettings(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS) }, modifier = Modifier.fillMaxWidth()) {
                    Text("3. Enable Notification Sync (48h TTL)")
                }
                OutlinedButton(onClick = onStartVpn, modifier = Modifier.fillMaxWidth()) {
                    Text("4. Start Web Filter VPN Tunnel")
                }
                OutlinedButton(onClick = onEnableDeviceAdmin, modifier = Modifier.fillMaxWidth()) {
                    Text("5. Activate Uninstall Protection (Device Admin)")
                }
            }
        }

        if (ui.isBound) {
            Surface(
                shape = RoundedCornerShape(18.dp),
                color = Color(0xFF450A0A).copy(alpha = 0.65f),
                border = BorderStroke(1.dp, Color(0xFFF43F5E)),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("ONE-TAP EMERGENCY SOS (+ GPS & AUDIO)", style = MaterialTheme.typography.labelSmall, color = Color(0xFFFDA4AF), fontWeight = FontWeight.Bold)
                    Button(
                        enabled = !ui.isCapturingSos,
                        onClick = onTriggerSos,
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFE11D48)),
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text(if (ui.isCapturingSos) "CAPTURING SOS AUDIO..." else "TRIGGER SOS PANIC ALERT", color = Color.White, fontWeight = FontWeight.Bold)
                    }
                }
            }

            Surface(
                shape = RoundedCornerShape(18.dp),
                color = Color(0xFF0F172A),
                border = BorderStroke(1.dp, Color(0xFF1E293B)),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("FAMILY COORDINATION", style = MaterialTheme.typography.labelSmall, color = Color(0xFF22D3EE))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                        OutlinedButton(onClick = onRequestExtraTime, modifier = Modifier.weight(1f)) { Text("Ask +15m TikTok") }
                        OutlinedButton(onClick = onAllowScreenCast, modifier = Modifier.weight(1f)) { Text("Allow Screen Cast") }
                    }
                    OutlinedTextField(value = chatMsg, onValueChange = { chatMsg = it }, label = { Text("Message Parent") }, modifier = Modifier.fillMaxWidth())
                    Button(
                        onClick = {
                            if (chatMsg.isNotBlank()) {
                                onSendChat(chatMsg)
                                chatMsg = ""
                            }
                        },
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF4F46E5)),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text("Send Family Chat", color = Color.White)
                    }
                }
            }
        }
    }
}

@Composable
private fun StatusChip(label: String, active: Boolean, modifier: Modifier = Modifier) {
    Surface(
        shape = RoundedCornerShape(10.dp),
        color = if (active) Color(0xFF064E3B).copy(alpha = 0.45f) else Color(0xFF1E293B).copy(alpha = 0.6f),
        border = BorderStroke(1.dp, if (active) Color(0xFF10B981) else Color(0xFF475569)),
        modifier = modifier
    ) {
        Text(
            text = "$label: ${if (active) "ON" else "OFF"}",
            style = MaterialTheme.typography.labelSmall,
            color = if (active) Color(0xFF6EE7B7) else Color(0xFFCBD5E1),
            fontWeight = FontWeight.SemiBold,
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp)
        )
    }
}
