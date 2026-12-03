package com.vsavcare.kids.ui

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
import androidx.compose.material3.Checkbox
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

/**
 * Play Store Prominent Disclosure & Guardian Consent Screen.
 * Explicitly explains AccessibilityService, VpnService, UsageStats, Background Location,
 * and MediaProjection before directing the parent to System Settings.
 */
@Composable
fun ProminentDisclosureScreen(onAccept: () -> Unit) {
    var guardianConfirmed by remember { mutableStateOf(false) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(Brush.verticalGradient(listOf(Color(0xFF050811), Color(0xFF0B1328), Color(0xFF050811))))
            .verticalScroll(rememberScrollState())
            .padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Surface(
            shape = RoundedCornerShape(20.dp),
            color = Color(0xFF0F172A),
            border = BorderStroke(1.dp, Color(0xFF22D3EE).copy(alpha = 0.45f)),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text("PROMINENT DISCLOSURE & CONSENT", style = MaterialTheme.typography.labelSmall, color = Color(0xFF22D3EE), fontWeight = FontWeight.Bold)
                Text("Before You Enable Protections", style = MaterialTheme.typography.headlineSmall, color = Color.White, fontWeight = FontWeight.Bold)
                Text(
                    "VSAVCARE Kids is a parent-managed family safety tool. Review how sensitive Android APIs are used:",
                    style = MaterialTheme.typography.bodySmall,
                    color = Color(0xFF94A3B8)
                )
            }
        }

        DisclosureCard(
            title = "1. AccessibilityService API",
            body = "Used strictly to enforce parent app limits, Study Focus Mode, block unauthorized installs/settings tampering, and scan social/AI chat windows on-device for safety keywords. Never sets isAccessibilityTool=true and never archives full chat transcripts."
        )
        DisclosureCard(
            title = "2. VpnService Local DNS Tunnel",
            body = "Creates a local encrypted DNS filter on-device to block unsafe websites across 30+ categories and enforce SafeSearch without ad-traffic manipulation."
        )
        DisclosureCard(
            title = "3. Background Location, Camera & Microphone",
            body = "Used for parent-configured Geofence Safe Zones, SOS Emergency location + 10–30s SOS ambient audio, and parent-initiated WebRTC live context (with per-session MediaProjection consent). Notifications auto-expire in 48 hours."
        )

        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
            Checkbox(checked = guardianConfirmed, onCheckedChange = { guardianConfirmed = it })
            Text(
                "I am the parent/legal guardian and consent to enabling these safety services under COPPA / GDPR Article 8.",
                style = MaterialTheme.typography.bodySmall,
                color = Color(0xFFE2E8F0)
            )
        }

        Button(
            enabled = guardianConfirmed,
            onClick = onAccept,
            colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF4F46E5)),
            shape = RoundedCornerShape(14.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Text("I Agree & Continue to Setup", color = Color.White)
        }
    }
}

@Composable
private fun DisclosureCard(title: String, body: String) {
    Surface(
        shape = RoundedCornerShape(16.dp),
        color = Color(0xFF0F172A),
        border = BorderStroke(1.dp, Color(0xFF1E293B)),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(title, style = MaterialTheme.typography.titleSmall, color = Color(0xFF22D3EE), fontWeight = FontWeight.SemiBold)
            Text(body, style = MaterialTheme.typography.bodySmall, color = Color(0xFFCBD5E1))
        }
    }
}
