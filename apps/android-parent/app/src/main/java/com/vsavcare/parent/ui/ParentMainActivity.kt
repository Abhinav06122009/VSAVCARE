package com.vsavcare.parent.ui

import android.Manifest
import android.content.Intent
import android.os.Build
import android.os.Bundle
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
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.vsavcare.parent.network.DeviceSummary
import com.vsavcare.parent.network.ParentApiClient
import com.vsavcare.parent.network.UnlockRequestItem
import com.vsavcare.parent.network.WeeklySummary
import com.vsavcare.parent.notifications.ParentAlertService
import kotlin.concurrent.thread

private val ParentCyberTheme = darkColorScheme(
    primary = Color(0xFF22D3EE),
    secondary = Color(0xFF6366F1),
    background = Color(0xFF050811),
    surface = Color(0xFF0F172A),
    onBackground = Color(0xFFE2E8F0),
    onSurface = Color(0xFFE2E8F0)
)

class ParentMainActivity : ComponentActivity() {
    private val notifPermLauncher = registerForActivityResult(ActivityResultContracts.RequestPermission()) {}

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        ParentApiClient.initSession(this)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            notifPermLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
        if (ParentApiClient.jwtToken != null) {
            startForegroundService(Intent(this, ParentAlertService::class.java))
        }

        setContent {
            MaterialTheme(colorScheme = ParentCyberTheme) {
                Surface(modifier = Modifier.fillMaxSize()) {
                    var serverUrl by remember { mutableStateOf(ParentApiClient.baseUrl) }
                    var email by remember { mutableStateOf("parent@vsavcare.demo") }
                    var password by remember { mutableStateOf("DemoPassword123!") }
                    var loggedIn by remember { mutableStateOf(ParentApiClient.jwtToken != null) }
                    var devices by remember { mutableStateOf<List<DeviceSummary>>(emptyList()) }
                    var unlockReqs by remember { mutableStateOf<List<UnlockRequestItem>>(emptyList()) }
                    var weeklyReport by remember { mutableStateOf<WeeklySummary?>(null) }
                    var pairingCode by remember { mutableStateOf<String?>(null) }
                    var status by remember { mutableStateOf("Sign in to manage bound child devices") }

                    fun refreshDashboardData() {
                        thread {
                            val devs = ParentApiClient.fetchDevices().getOrDefault(emptyList())
                            val reqs = ParentApiClient.fetchUnlockRequests().getOrDefault(emptyList())
                            val rep = devs.firstOrNull()?.let { ParentApiClient.fetchWeeklyReport(it.id).getOrNull() }
                            runOnUiThread {
                                devices = devs
                                unlockReqs = reqs
                                weeklyReport = rep
                                status = "Connected • ${devs.size} bound devices"
                            }
                        }
                    }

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
                                Text("VSAVCARE GUARDIAN OS", style = MaterialTheme.typography.labelSmall, color = Color(0xFF22D3EE), fontWeight = FontWeight.Bold)
                                Text("Parent Command Console", style = MaterialTheme.typography.headlineSmall, color = Color.White, fontWeight = FontWeight.Bold)
                                Text(status, style = MaterialTheme.typography.bodySmall, color = Color(0xFF94A3B8))
                            }
                        }

                        if (!loggedIn) {
                            Surface(
                                shape = RoundedCornerShape(18.dp),
                                color = Color(0xFF0F172A),
                                border = BorderStroke(1.dp, Color(0xFF1E293B)),
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                    OutlinedTextField(value = serverUrl, onValueChange = { serverUrl = it }, label = { Text("Server URL") }, modifier = Modifier.fillMaxWidth())
                                    OutlinedTextField(value = email, onValueChange = { email = it }, label = { Text("Email") }, modifier = Modifier.fillMaxWidth())
                                    OutlinedTextField(value = password, onValueChange = { password = it }, label = { Text("Password") }, modifier = Modifier.fillMaxWidth())
                                    Button(
                                        onClick = {
                                            ParentApiClient.saveBaseUrl(this@ParentMainActivity, serverUrl)
                                            thread {
                                                val res = ParentApiClient.login(this@ParentMainActivity, email, password)
                                                if (res.isSuccess) {
                                                    runOnUiThread {
                                                        loggedIn = true
                                                        startForegroundService(Intent(this@ParentMainActivity, ParentAlertService::class.java))
                                                    }
                                                    refreshDashboardData()
                                                } else {
                                                    runOnUiThread { status = "Login failed: ${res.exceptionOrNull()?.message}" }
                                                }
                                            }
                                        },
                                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF4F46E5)),
                                        shape = RoundedCornerShape(14.dp),
                                        modifier = Modifier.fillMaxWidth()
                                    ) {
                                        Text("Enter Command Console", color = Color.White)
                                    }
                                }
                            }
                        } else {
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                                Button(
                                    onClick = {
                                        thread {
                                            val code = ParentApiClient.generatePairingCode().getOrNull()
                                            runOnUiThread { pairingCode = code }
                                        }
                                    },
                                    colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF0891B2)),
                                    shape = RoundedCornerShape(14.dp),
                                    modifier = Modifier.weight(1f)
                                ) {
                                    Text("Generate 9-Digit Code", color = Color.White)
                                }
                                OutlinedButton(onClick = { refreshDashboardData() }, shape = RoundedCornerShape(14.dp)) {
                                    Text("Sync")
                                }
                            }

                            pairingCode?.let {
                                Surface(
                                    shape = RoundedCornerShape(16.dp),
                                    color = Color(0xFF083344),
                                    border = BorderStroke(1.dp, Color(0xFF22D3EE)),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Text(
                                        "PAIRING CODE: $it",
                                        style = MaterialTheme.typography.titleMedium,
                                        color = Color(0xFF22D3EE),
                                        fontWeight = FontWeight.Bold,
                                        modifier = Modifier.padding(14.dp)
                                    )
                                }
                            }

                            weeklyReport?.let { rep ->
                                Surface(
                                    shape = RoundedCornerShape(16.dp),
                                    color = Color(0xFF0F172A),
                                    border = BorderStroke(1.dp, Color(0xFF334155)),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                        Text("WEEKLY DIGEST", style = MaterialTheme.typography.labelSmall, color = Color(0xFF22D3EE))
                                        Text(
                                            "Screen: ${rep.totalMinutes}m (${rep.dailyAvg}m/day) • Blocked Web: ${rep.blockedWeb} • Alerts: ${rep.safetyAlerts}",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = Color.White
                                        )
                                    }
                                }
                            }

                            devices.forEach { d ->
                                Surface(
                                    shape = RoundedCornerShape(18.dp),
                                    color = Color(0xFF0F172A),
                                    border = BorderStroke(1.dp, if (d.isOnline) Color(0xFF10B981).copy(alpha = 0.5f) else Color(0xFF334155)),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                            Text(d.name, style = MaterialTheme.typography.titleMedium, color = Color.White, fontWeight = FontWeight.Bold)
                                            Text(
                                                if (d.isOnline) "ONLINE" else "OFFLINE",
                                                style = MaterialTheme.typography.labelSmall,
                                                color = if (d.isOnline) Color(0xFF34D399) else Color(0xFF94A3B8)
                                            )
                                        }
                                        Text("${d.platform.uppercase()} • Battery ${d.battery}%", style = MaterialTheme.typography.bodySmall, color = Color(0xFF94A3B8))
                                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                            Button(
                                                onClick = {
                                                    thread {
                                                        ParentApiClient.setInstantBlock(d.id, "1h")
                                                        runOnUiThread { status = "Instant Block (1h) sent to ${d.name}" }
                                                    }
                                                },
                                                colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFE11D48)),
                                                shape = RoundedCornerShape(10.dp)
                                            ) { Text("Block 1h", color = Color.White) }
                                            Button(
                                                onClick = {
                                                    thread {
                                                        ParentApiClient.setStudyFocusMode(d.id, true)
                                                        runOnUiThread { status = "Study Focus Mode ON for ${d.name}" }
                                                    }
                                                },
                                                colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF0891B2)),
                                                shape = RoundedCornerShape(10.dp)
                                            ) { Text("Study", color = Color.White) }
                                            OutlinedButton(
                                                onClick = {
                                                    thread {
                                                        ParentApiClient.setInstantBlock(d.id, "none")
                                                        ParentApiClient.setStudyFocusMode(d.id, false)
                                                        runOnUiThread { status = "Released locks on ${d.name}" }
                                                    }
                                                },
                                                shape = RoundedCornerShape(10.dp)
                                            ) { Text("Release", color = Color(0xFF34D399)) }
                                        }
                                    }
                                }
                            }

                            unlockReqs.filter { it.status == "pending" }.forEach { req ->
                                Surface(
                                    shape = RoundedCornerShape(16.dp),
                                    color = Color(0xFF1E1B4B),
                                    border = BorderStroke(1.dp, Color(0xFF6366F1)),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                        Text("Unlock Request: ${req.appName} (+${req.minutes}m)", color = Color.White, fontWeight = FontWeight.Bold)
                                        Text(req.reason, style = MaterialTheme.typography.bodySmall, color = Color(0xFFCBD5E1))
                                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                            Button(onClick = {
                                                thread {
                                                    ParentApiClient.resolveUnlockRequest(req.id, "approved")
                                                    refreshDashboardData()
                                                }
                                            }) { Text("Approve") }
                                            OutlinedButton(onClick = {
                                                thread {
                                                    ParentApiClient.resolveUnlockRequest(req.id, "denied")
                                                    refreshDashboardData()
                                                }
                                            }) { Text("Deny") }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
