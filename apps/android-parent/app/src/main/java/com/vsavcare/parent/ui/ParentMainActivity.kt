package com.vsavcare.parent.ui

import android.Manifest
import android.os.Build
import android.os.Bundle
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
import com.vsavcare.parent.network.DeviceSummary

private val ParentCyberTheme = darkColorScheme(
    primary = Color(0xFF22D3EE),
    secondary = Color(0xFF6366F1),
    background = Color(0xFF050811),
    surface = Color(0xFF0F172A),
    onBackground = Color(0xFFE2E8F0),
    onSurface = Color(0xFFE2E8F0)
)

class ParentMainActivity : ComponentActivity() {
    private val viewModel: ParentViewModel by viewModels()
    private val notifPermLauncher = registerForActivityResult(ActivityResultContracts.RequestPermission()) {}

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            notifPermLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
        setContent {
            MaterialTheme(colorScheme = ParentCyberTheme) {
                val ui by viewModel.state.collectAsState()
                Surface(modifier = Modifier.fillMaxSize()) {
                    ParentConsoleScreen(
                        ui = ui,
                        onLogin = { srv, em, pw -> viewModel.login(srv, em, pw) },
                        onRefresh = { viewModel.refreshDashboardData() },
                        onGenerateCode = { viewModel.generatePairingCode() },
                        onBlock = { dev, mode -> viewModel.setInstantBlock(dev, mode) },
                        onStudyMode = { dev, en -> viewModel.setStudyFocusMode(dev, en) },
                        onResolveUnlock = { id, status -> viewModel.resolveUnlockRequest(id, status) }
                    )
                }
            }
        }
    }
}

@Composable
private fun ParentConsoleScreen(
    ui: ParentUiState,
    onLogin: (String, String, String) -> Unit,
    onRefresh: () -> Unit,
    onGenerateCode: () -> Unit,
    onBlock: (DeviceSummary, String) -> Unit,
    onStudyMode: (DeviceSummary, Boolean) -> Unit,
    onResolveUnlock: (String, String) -> Unit
) {
    var serverUrl by remember { mutableStateOf(ui.serverUrl) }
    var email by remember { mutableStateOf("parent@vsavcare.demo") }
    var password by remember { mutableStateOf("DemoPassword123!") }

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
                Text(ui.status, style = MaterialTheme.typography.bodySmall, color = Color(0xFF94A3B8))
            }
        }

        if (!ui.loggedIn) {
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
                        onClick = { onLogin(serverUrl, email, password) },
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF4F46E5)),
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier.fillMaxWidth()
                    ) { Text("Enter Command Console", color = Color.White) }
                }
            }
        } else {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                Button(
                    onClick = onGenerateCode,
                    colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF0891B2)),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.weight(1f)
                ) { Text("Generate 9-Digit Code", color = Color.White) }
                OutlinedButton(onClick = onRefresh, shape = RoundedCornerShape(14.dp)) { Text("Sync") }
            }

            ui.pairingCode?.let {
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

            ui.weeklyReport?.let { rep ->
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

            ui.devices.forEach { d ->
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
                            Button(onClick = { onBlock(d, "1h") }, colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFE11D48)), shape = RoundedCornerShape(10.dp)) {
                                Text("Block 1h", color = Color.White)
                            }
                            Button(onClick = { onStudyMode(d, true) }, colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF0891B2)), shape = RoundedCornerShape(10.dp)) {
                                Text("Study", color = Color.White)
                            }
                            OutlinedButton(onClick = { onBlock(d, "none") }, shape = RoundedCornerShape(10.dp)) {
                                Text("Release", color = Color(0xFF34D399))
                            }
                        }
                    }
                }
            }

            ui.unlockRequests.filter { it.status == "pending" }.forEach { req ->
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
                            Button(onClick = { onResolveUnlock(req.id, "approved") }) { Text("Approve") }
                            OutlinedButton(onClick = { onResolveUnlock(req.id, "denied") }) { Text("Deny") }
                        }
                    }
                }
            }
        }
    }
}
