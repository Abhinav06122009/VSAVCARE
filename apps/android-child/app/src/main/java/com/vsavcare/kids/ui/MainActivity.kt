package com.vsavcare.kids.ui

import android.Manifest
import android.app.Activity
import android.app.AppOpsManager
import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.location.LocationManager
import android.media.projection.MediaProjectionManager
import android.net.Uri
import android.net.VpnService
import android.os.Build
import android.os.Bundle
import android.os.Process
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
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
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import com.vsavcare.kids.admin.TamperDeviceAdminReceiver
import com.vsavcare.kids.location.LocationGeofenceService
import com.vsavcare.kids.media.LiveMediaService
import com.vsavcare.kids.network.ControlPlaneClient
import com.vsavcare.kids.policy.PolicyRepository
import com.vsavcare.kids.usage.UsageTrackerService
import com.vsavcare.kids.vpn.ParentalVpnService
import kotlin.concurrent.thread

private val CyberDarkTheme = darkColorScheme(
    primary = Color(0xFF22D3EE),
    secondary = Color(0xFF6366F1),
    background = Color(0xFF050811),
    surface = Color(0xFF0F172A),
    onBackground = Color(0xFFE2E8F0),
    onSurface = Color(0xFFE2E8F0)
)

class MainActivity : ComponentActivity() {

    private val permissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { grants ->
        val locGranted = grants[Manifest.permission.ACCESS_FINE_LOCATION] == true ||
            grants[Manifest.permission.ACCESS_COARSE_LOCATION] == true
        if (locGranted && PolicyRepository.getToken(this) != null) {
            startLocationServiceSafely()
        }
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
            startUsageServiceSafely()
            startLocationServiceSafely()
        }

        setContent {
            MaterialTheme(colorScheme = CyberDarkTheme) {
                Surface(modifier = Modifier.fillMaxSize()) {
                    var serverUrl by remember { mutableStateOf(PolicyRepository.getServerUrl(this@MainActivity)) }
                    var pairingCode by remember { mutableStateOf("") }
                    var deviceName by remember { mutableStateOf(Build.MODEL ?: "Child Android Phone") }
                    var isBinding by remember { mutableStateOf(false) }
                    var chatMsg by remember { mutableStateOf("") }
                    var refreshTick by remember { mutableStateOf(0) }
                    var status by remember {
                        mutableStateOf(
                            if (PolicyRepository.getToken(this) != null)
                                "Shield Active • Device ${PolicyRepository.getDeviceId(this)?.take(8)}..."
                            else
                                "Prominent Disclosure: VSAVCARE uses Accessibility, UsageStats, VPN & Location with guardian consent."
                        )
                    }

                    // Trigger recomposition when permissions checked
                    val _tick = refreshTick

                    Column(
                        modifier = Modifier
                            .fillMaxSize()
                            .background(
                                Brush.verticalGradient(
                                    listOf(Color(0xFF050811), Color(0xFF0B1328), Color(0xFF050811))
                                )
                            )
                            .verticalScroll(rememberScrollState())
                            .padding(18.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        // Futuristic Header Card
                        Surface(
                            shape = RoundedCornerShape(20.dp),
                            color = Color(0xFF0F172A),
                            border = BorderStroke(1.dp, Color(0xFF22D3EE).copy(alpha = 0.4f)),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                Text(
                                    "VSAVCARE GUARDIAN KIDS",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = Color(0xFF22D3EE),
                                    fontWeight = FontWeight.Bold
                                )
                                Text(
                                    "Child Protection Agent",
                                    style = MaterialTheme.typography.headlineSmall,
                                    color = Color.White,
                                    fontWeight = FontWeight.Bold
                                )
                                Text(status, style = MaterialTheme.typography.bodySmall, color = Color(0xFF94A3B8))
                            }
                        }

                        // Live Protection Matrix
                        Surface(
                            shape = RoundedCornerShape(18.dp),
                            color = Color(0xFF0F172A),
                            border = BorderStroke(1.dp, Color(0xFF1E293B)),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                    Text("SHIELD DIAGNOSTICS", style = MaterialTheme.typography.labelSmall, color = Color(0xFF94A3B8))
                                    OutlinedButton(onClick = { refreshTick++ }) {
                                        Text("Refresh", color = Color(0xFF22D3EE))
                                    }
                                }
                                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    StatusChip("Accessibility", isAccessibilityOn(), Modifier.weight(1f))
                                    StatusChip("Overlay", Settings.canDrawOverlays(this@MainActivity), Modifier.weight(1f))
                                }
                                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    StatusChip("UsageStats", hasUsageStats(), Modifier.weight(1f))
                                    StatusChip("VPN DNS", ParentalVpnService.isRunning, Modifier.weight(1f))
                                }
                            }
                        }

                        // Pairing Card
                        Surface(
                            shape = RoundedCornerShape(18.dp),
                            color = Color(0xFF0F172A),
                            border = BorderStroke(1.dp, Color(0xFF1E293B)),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                Text("FAMILY PAIRING", style = MaterialTheme.typography.labelSmall, color = Color(0xFF22D3EE))
                                OutlinedTextField(
                                    value = serverUrl,
                                    onValueChange = { serverUrl = it },
                                    label = { Text("Server URL (e.g. http://192.168.1.2:4000)") },
                                    modifier = Modifier.fillMaxWidth()
                                )
                                OutlinedTextField(
                                    value = pairingCode,
                                    onValueChange = { pairingCode = it },
                                    label = { Text("9-Digit Pairing Code") },
                                    modifier = Modifier.fillMaxWidth()
                                )
                                OutlinedTextField(
                                    value = deviceName,
                                    onValueChange = { deviceName = it },
                                    label = { Text("Device Name") },
                                    modifier = Modifier.fillMaxWidth()
                                )
                                Button(
                                    enabled = !isBinding,
                                    onClick = {
                                        isBinding = true
                                        thread {
                                            val res = ControlPlaneClient.bindWithNineDigitCode(
                                                this@MainActivity, serverUrl, pairingCode.trim(), deviceName.trim()
                                            )
                                            runOnUiThread {
                                                isBinding = false
                                                status = res.fold(
                                                    onSuccess = {
                                                        startUsageServiceSafely()
                                                        requestRuntimePermissions()
                                                        "Bound & Active • Device ${it.take(8)}..."
                                                    },
                                                    onFailure = { "Error: ${it.message}" }
                                                )
                                            }
                                        }
                                    },
                                    colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF4F46E5)),
                                    shape = RoundedCornerShape(14.dp),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Text(if (isBinding) "Binding..." else "Bind Device to Family", color = Color.White)
                                }
                            }
                        }

                        // Permission Activation Card
                        Surface(
                            shape = RoundedCornerShape(18.dp),
                            color = Color(0xFF0F172A),
                            border = BorderStroke(1.dp, Color(0xFF1E293B)),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                Text("ACTIVATION STEPS", style = MaterialTheme.typography.labelSmall, color = Color(0xFF22D3EE))
                                Button(
                                    onClick = { requestRuntimePermissions() },
                                    colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF0891B2)),
                                    shape = RoundedCornerShape(12.dp),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Text("0. Grant Location, Camera, Mic & Notifications", color = Color.White)
                                }
                                OutlinedButton(
                                    onClick = { startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)) },
                                    shape = RoundedCornerShape(12.dp),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Text("1. Enable Accessibility (Allow Restricted Settings first if locked)")
                                }
                                OutlinedButton(
                                    onClick = {
                                        startActivity(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:$packageName")))
                                    },
                                    shape = RoundedCornerShape(12.dp),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Text("1b. Allow Display Over Other Apps (Block Shield)")
                                }
                                OutlinedButton(
                                    onClick = { startActivity(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS)) },
                                    shape = RoundedCornerShape(12.dp),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Text("2. Grant Usage Stats Access")
                                }
                                OutlinedButton(
                                    onClick = { startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)) },
                                    shape = RoundedCornerShape(12.dp),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Text("3. Enable Notification Sync (48h TTL)")
                                }
                                OutlinedButton(
                                    onClick = {
                                        val prep = VpnService.prepare(this@MainActivity)
                                        if (prep != null) vpnLauncher.launch(prep)
                                        else startService(Intent(this@MainActivity, ParentalVpnService::class.java))
                                    },
                                    shape = RoundedCornerShape(12.dp),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Text("4. Start Web Filter VPN Tunnel")
                                }
                                OutlinedButton(
                                    onClick = {
                                        val comp = ComponentName(this@MainActivity, TamperDeviceAdminReceiver::class.java)
                                        startActivity(Intent(DevicePolicyManager.ACTION_ADD_DEVICE_ADMIN).apply {
                                            putExtra(DevicePolicyManager.EXTRA_DEVICE_ADMIN, comp)
                                            putExtra(DevicePolicyManager.EXTRA_ADD_EXPLANATION, "Prevents unauthorized child uninstallation.")
                                        })
                                    },
                                    shape = RoundedCornerShape(12.dp),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Text("5. Activate Uninstall Protection (Device Admin)")
                                }
                            }
                        }

                        if (PolicyRepository.getToken(this@MainActivity) != null) {
                            // Emergency SOS Panic Card
                            Surface(
                                shape = RoundedCornerShape(18.dp),
                                color = Color(0xFF450A0A).copy(alpha = 0.65f),
                                border = BorderStroke(1.dp, Color(0xFFF43F5E)),
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Text("EMERGENCY SOS", style = MaterialTheme.typography.labelSmall, color = Color(0xFFFDA4AF), fontWeight = FontWeight.Bold)
                                    Button(
                                        onClick = {
                                            val coords = getLastKnownCoords()
                                            ControlPlaneClient.sendSosAlert(
                                                this@MainActivity,
                                                coords?.first,
                                                coords?.second,
                                                "SOS Emergency triggered by child from VSAVCARE Kids!"
                                            )
                                            status = "SOS ALERT SENT WITH GPS TO PARENT!"
                                        },
                                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFE11D48)),
                                        shape = RoundedCornerShape(14.dp),
                                        modifier = Modifier.fillMaxWidth()
                                    ) {
                                        Text("TRIGGER SOS PANIC ALERT", color = Color.White, fontWeight = FontWeight.Bold)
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
                                        OutlinedButton(
                                            onClick = {
                                                ControlPlaneClient.sendUnlockRequest(
                                                    this@MainActivity, "com.zhiliaoapp.musically", "TikTok", 15, "Homework done!"
                                                )
                                                status = "Sent 15m Unlock Request to Parent"
                                            },
                                            modifier = Modifier.weight(1f)
                                        ) {
                                            Text("Ask +15m TikTok")
                                        }
                                        OutlinedButton(
                                            onClick = { launchLiveMedia("screen") },
                                            modifier = Modifier.weight(1f)
                                        ) {
                                            Text("Allow Screen Cast")
                                        }
                                    }
                                    OutlinedTextField(
                                        value = chatMsg,
                                        onValueChange = { chatMsg = it },
                                        label = { Text("Message Parent") },
                                        modifier = Modifier.fillMaxWidth()
                                    )
                                    Button(
                                        onClick = {
                                            if (chatMsg.isNotBlank()) {
                                                ControlPlaneClient.sendFamilyChat(this@MainActivity, chatMsg.trim())
                                                chatMsg = ""
                                                status = "Message sent to Family Chat"
                                            }
                                        },
                                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF4F46E5)),
                                        shape = RoundedCornerShape(12.dp),
                                        modifier = Modifier.fillMaxWidth()
                                    ) {
                                        Text("Send Family Chat", color = Color.White)
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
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

    private fun startUsageServiceSafely() {
        try {
            startForegroundService(Intent(this, UsageTrackerService::class.java))
        } catch (_: Exception) {
        }
    }

    private fun startLocationServiceSafely() {
        val hasFine = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
        val hasCoarse = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
        if (hasFine || hasCoarse) {
            try {
                startForegroundService(Intent(this, LocationGeofenceService::class.java))
            } catch (_: Exception) {
            }
        }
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

    private fun isAccessibilityOn(): Boolean {
        val enabled = Settings.Secure.getString(contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES).orEmpty()
        return enabled.contains(packageName)
    }

    private fun hasUsageStats(): Boolean {
        val appOps = getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
        val mode = appOps.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), packageName)
        return mode == AppOpsManager.MODE_ALLOWED
    }

    private fun getLastKnownCoords(): Pair<Double, Double>? {
        val hasFine = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
        val hasCoarse = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
        if (!hasFine && !hasCoarse) return null
        return try {
            val lm = getSystemService(Context.LOCATION_SERVICE) as LocationManager
            val loc = lm.getLastKnownLocation(LocationManager.GPS_PROVIDER)
                ?: lm.getLastKnownLocation(LocationManager.NETWORK_PROVIDER)
            loc?.let { it.latitude to it.longitude }
        } catch (_: Exception) {
            null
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
