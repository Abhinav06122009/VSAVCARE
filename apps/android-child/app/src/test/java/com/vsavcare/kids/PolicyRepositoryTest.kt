package com.vsavcare.kids

import com.vsavcare.kids.policy.PolicyRepository
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Calendar

class PolicyRepositoryTest {

    private fun samplePolicy(): JSONObject = JSONObject().apply {
        put("instantBlockMode", "none")
        put("instantBlockExpiresAt", "")
        put("studyFocusModeEnabled", false)
        put("studyWhitelistPackages", JSONArray(listOf("xyz.penpencil.physicswala", "in.gov.diksha.app")))
        put("webFilterMode", "blacklist")
        put("blockedCategories", JSONArray(listOf("vpn_proxy", "adult")))
        put("webBlacklist", JSONArray(listOf("omegle.com")))
        put("webWhitelist", JSONArray(listOf("khanacademy.org")))
        put("appLimits", JSONArray().apply {
            put(JSONObject().apply {
                put("packageName", "com.zhiliaoapp.musically")
                put("dailyLimitMinutes", 30)
                put("usedTodayMinutes", 10)
                put("alwaysAllowed", false)
            })
            put(JSONObject().apply {
                put("packageName", "com.whatsapp")
                put("dailyLimitMinutes", 60)
                put("usedTodayMinutes", 55)
                put("alwaysAllowed", true)
            })
        })
        put("downtimeSchedules", JSONArray().apply {
            put(JSONObject().apply {
                put("enabled", true)
                put("daysOfWeek", JSONArray(listOf(0, 1, 2, 3, 4, 5, 6)))
                put("startTime", "22:00")
                put("endTime", "06:00")
            })
        })
    }

    @Test
    fun studyFocusMode_allowsStudyApps_blocksGamesAndSocial() {
        val pol = samplePolicy().apply { put("studyFocusModeEnabled", true) }
        assertFalse(PolicyRepository.isAppBlockedWithPolicy(pol, "xyz.penpencil.physicswala", "com.vsavcare.kids", "com.google.launcher"))
        assertTrue(PolicyRepository.isAppBlockedWithPolicy(pol, "com.zhiliaoapp.musically", "com.vsavcare.kids", "com.google.launcher"))
    }

    @Test
    fun instantBlock_exemptsLauncherAndAlwaysAllowed() {
        val pol = samplePolicy().apply { put("instantBlockMode", "manual") }
        val noon = Calendar.getInstance().apply { set(Calendar.HOUR_OF_DAY, 12); set(Calendar.MINUTE, 0) }
        assertFalse(PolicyRepository.isAppBlockedWithPolicy(pol, "com.google.launcher", "com.vsavcare.kids", "com.google.launcher", noon))
        assertFalse(PolicyRepository.isAppBlockedWithPolicy(pol, "com.whatsapp", "com.vsavcare.kids", "com.google.launcher", noon))
        assertTrue(PolicyRepository.isAppBlockedWithPolicy(pol, "com.zhiliaoapp.musically", "com.vsavcare.kids", "com.google.launcher", noon))
    }

    @Test
    fun evaluateDomain_blocksBlacklistedAndVpn_allowsWhitelisted() {
        val pol = samplePolicy()
        assertFalse(PolicyRepository.evaluateDomainWithPolicy(pol, "nordvpn.com"))
        assertFalse(PolicyRepository.evaluateDomainWithPolicy(pol, "omegle.com"))
        assertTrue(PolicyRepository.evaluateDomainWithPolicy(pol, "khanacademy.org"))
    }

    @Test
    fun findRiskyKeyword_detectsHinglishAndScams() {
        val match = PolicyRepository.findRiskyKeywordWithPolicy(null, "mummy papa ko mat bolna otp bhej")
        assertNotNull(match)
        assertEquals("scams_grooming", match?.riskCategory)
        assertEquals("critical", match?.severity)
    }
}
