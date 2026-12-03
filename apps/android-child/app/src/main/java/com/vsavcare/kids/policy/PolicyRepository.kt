package com.vsavcare.kids.policy

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

data class KeywordMatch(
    val riskCategory: String,
    val keyword: String,
    val severity: String,
    val redactedExcerpt: String
)

/**
 * Offline-resilient local policy store & on-device 11-category Hinglish/English keyword scanner.
 */
object PolicyRepository {
    private const val PREF_NAME = "vsavcare_policy_secure_store"
    private const val KEY_TOKEN = "child_jwt"
    private const val KEY_DEVICE_ID = "device_id"
    private const val KEY_POLICY_JSON = "cached_policy_json"
    private const val KEY_SERVER_URL = "server_url"
    private const val KEY_DISCLOSURE_ACCEPTED = "prominent_disclosure_accepted"

    @Volatile
    private var cachedPolicy: JSONObject? = null

    private val defaultRiskLexicon: Map<String, Pair<String, List<String>>> = mapOf(
        "self_harm_suicide" to ("critical" to listOf("suicide", "kill myself", "end it all", "self harm", "worthless", "want to die", "mar jaunga", "mar jaungi", "jeena nahi", "khudkhushi")),
        "bullying" to ("high" to listOf("kill yourself", "nobody likes you", "loser", "kys", "humiliate", "mar ja", "aukaat", "nikamma", "chapri", "beizzati")),
        "sexual_content" to ("high" to listOf("send nudes", "onlyfans", "nsfw", "sexting", "porn", "nudes bhej", "pic bhej")),
        "scams_grooming" to ("critical" to listOf("dont tell your parents", "keep this secret", "meet alone", "send gift card", "home alone", "send otp", "free robux", "claim your prize", "ghar mat bata", "mummy papa ko mat bolna", "otp bhej", "paise bhej", "akele mil")),
        "drugs" to ("high" to listOf("weed", "cocaine", "vape", "edibles", "xanax", "fentanyl", "buy pills", "ganja", "sutta", "nashe")),
        "alcohol" to ("medium" to listOf("vodka", "tequila", "wasted", "fake id", "buy alcohol", "daaru", "sharab")),
        "violence" to ("critical" to listOf("bring a gun", "stab", "shoot up", "bomb", "weapon", "chaku", "katta")),
        "gambling" to ("medium" to listOf("sportsbook", "parlay", "online casino", "crypto bet", "satta", "ipl satta")),
        "amativeness" to ("low" to listOf("run away with me", "secret boyfriend", "secret girlfriend", "bhaag chalte hai")),
        "religion_ethnicity" to ("high" to listOf("hate group", "supremacy", "extremist")),
        "profanity" to ("low" to listOf("wtf", "stfu", "bakwas band kar"))
    )

    private val defaultStudyWhitelist = setOf(
        "xyz.penpencil.physicswala",
        "in.gov.diksha.app",
        "org.khanacademy.android",
        "com.adobe.reader",
        "com.google.android.apps.classroom",
        "com.google.android.apps.docs",
        "com.android.calculator2",
        "com.android.dialer"
    )

    private fun prefs(context: Context) = EncryptedSharedPreferences.create(
        context.applicationContext,
        PREF_NAME,
        MasterKey.Builder(context.applicationContext).setKeyScheme(MasterKey.KeyScheme.AES256_GCM).build(),
        EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
        EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
    )

    fun saveCredentials(context: Context, token: String, deviceId: String) {
        prefs(context).edit().putString(KEY_TOKEN, token).putString(KEY_DEVICE_ID, deviceId).apply()
    }

    fun getToken(context: Context): String? = prefs(context).getString(KEY_TOKEN, null)
    fun getDeviceId(context: Context): String? = prefs(context).getString(KEY_DEVICE_ID, null)

    fun saveServerUrl(context: Context, url: String) {
        prefs(context).edit().putString(KEY_SERVER_URL, url.trim().trimEnd('/')).apply()
    }

    fun getServerUrl(context: Context): String =
        prefs(context).getString(KEY_SERVER_URL, null) ?: "http://192.168.1.2:4000"

    fun isDisclosureAccepted(context: Context): Boolean =
        prefs(context).getBoolean(KEY_DISCLOSURE_ACCEPTED, false)

    fun saveDisclosureAccepted(context: Context) {
        prefs(context).edit().putBoolean(KEY_DISCLOSURE_ACCEPTED, true).apply()
    }

    fun savePolicyJson(context: Context, policyJson: String) {
        cachedPolicy = JSONObject(policyJson)
        prefs(context).edit().putString(KEY_POLICY_JSON, policyJson).apply()
    }

    fun getPolicy(context: Context): JSONObject? {
        if (cachedPolicy != null) return cachedPolicy
        val raw = prefs(context).getString(KEY_POLICY_JSON, null) ?: return null
        return JSONObject(raw).also { cachedPolicy = it }
    }

    private var defaultLauncherPkg: String? = null

    private fun getDefaultLauncherPackage(context: Context): String? {
        if (defaultLauncherPkg != null) return defaultLauncherPkg
        val homeIntent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
        val res = context.packageManager.resolveActivity(homeIntent, PackageManager.MATCH_DEFAULT_ONLY)
        defaultLauncherPkg = res?.activityInfo?.packageName
        return defaultLauncherPkg
    }

    fun isAppBlocked(context: Context, packageName: String): Boolean {
        val policy = getPolicy(context) ?: return false
        return isAppBlockedWithPolicy(
            policy = policy,
            packageName = packageName,
            ownPackageName = context.packageName,
            launcherPackageName = getDefaultLauncherPackage(context)
        )
    }

    fun isAppBlockedWithPolicy(
        policy: JSONObject,
        packageName: String,
        ownPackageName: String,
        launcherPackageName: String?,
        now: Calendar = Calendar.getInstance()
    ): Boolean {
        if (packageName == ownPackageName ||
            packageName == "com.android.systemui" ||
            packageName == "com.android.settings" ||
            packageName == "com.google.android.permissioncontroller" ||
            packageName == "com.android.permissioncontroller" ||
            packageName == launcherPackageName ||
            packageName.contains("inputmethod") ||
            packageName.contains("launcher")
        ) {
            return false
        }

        if (policy.optBoolean("studyFocusModeEnabled", false)) {
            val studyArr = policy.optJSONArray("studyWhitelistPackages")
            val allowedStudy = mutableSetOf<String>()
            if (studyArr != null) {
                for (i in 0 until studyArr.length()) allowedStudy.add(studyArr.getString(i))
            } else {
                allowedStudy.addAll(defaultStudyWhitelist)
            }
            return packageName !in allowedStudy
        }

        val limits = policy.optJSONArray("appLimits") ?: JSONArray()
        for (i in 0 until limits.length()) {
            val item = limits.getJSONObject(i)
            if (item.optString("packageName") == packageName) {
                if (item.optBoolean("alwaysAllowed", false)) return false
                val dailyLimit = item.optInt("dailyLimitMinutes", 9999)
                val used = item.optInt("usedTodayMinutes", 0)
                if (dailyLimit == 0 || used >= dailyLimit) return true
            }
        }

        val blockMode = policy.optString("instantBlockMode", "none")
        if (blockMode != "none") {
            val exp = policy.optString("instantBlockExpiresAt", "")
            if (exp.isBlank() || !isPastIsoTimestamp(exp, now.time)) {
                return true
            }
        }

        val dow = now.get(Calendar.DAY_OF_WEEK) - 1
        val hhmm = String.format(Locale.US, "%02d:%02d", now.get(Calendar.HOUR_OF_DAY), now.get(Calendar.MINUTE))
        val schedules = policy.optJSONArray("downtimeSchedules") ?: JSONArray()
        for (i in 0 until schedules.length()) {
            val s = schedules.getJSONObject(i)
            if (!s.optBoolean("enabled", false)) continue
            val days = s.optJSONArray("daysOfWeek") ?: continue
            var dayMatches = false
            for (d in 0 until days.length()) {
                if (days.getInt(d) == dow) {
                    dayMatches = true
                    break
                }
            }
            if (!dayMatches) continue
            val start = s.optString("startTime")
            val end = s.optString("endTime")
            val inWindow = if (start <= end) (hhmm >= start && hhmm < end) else (hhmm >= start || hhmm < end)
            if (inWindow) return true
        }

        return false
    }

    fun getMonitoredChatPackages(context: Context): Set<String> {
        val policy = getPolicy(context) ?: return setOf(
            "com.whatsapp", "com.zhiliaoapp.musically", "com.snapchat.android",
            "com.discord", "com.instagram.android", "com.openai.chatgpt",
            "com.google.android.apps.bard", "ai.character.app"
        )
        val out = mutableSetOf<String>()
        val social = policy.optJSONArray("socialMonitoringApps") ?: JSONArray()
        for (i in 0 until social.length()) out.add(social.getString(i))
        val ai = policy.optJSONArray("aiMonitoringApps") ?: JSONArray()
        for (i in 0 until ai.length()) out.add(ai.getString(i))
        return out
    }

    fun findRiskyKeyword(context: Context, text: String): KeywordMatch? {
        return findRiskyKeywordWithPolicy(getPolicy(context), text)
    }

    fun findRiskyKeywordWithPolicy(policy: JSONObject?, text: String): KeywordMatch? {
        val lower = text.lowercase(Locale.US)

        val custom = policy?.optJSONArray("customKeywords")
        if (custom != null) {
            for (i in 0 until custom.length()) {
                val kw = custom.getString(i).trim().lowercase(Locale.US)
                if (kw.isNotEmpty() && lower.contains(kw)) {
                    return KeywordMatch("scams_grooming", kw, "high", redactExcerpt(text, kw))
                }
            }
        }

        val enabledCats = mutableSetOf<String>()
        val catArr = policy?.optJSONArray("enabledRiskCategories")
        if (catArr != null) {
            for (i in 0 until catArr.length()) enabledCats.add(catArr.getString(i))
        } else {
            enabledCats.addAll(defaultRiskLexicon.keys)
        }

        for ((catId, pair) in defaultRiskLexicon) {
            if (!enabledCats.contains(catId)) continue
            val (severity, keywords) = pair
            for (kw in keywords) {
                if (lower.contains(kw)) {
                    return KeywordMatch(catId, kw, severity, redactExcerpt(text, kw))
                }
            }
        }
        return null
    }

    private fun redactExcerpt(text: String, keyword: String): String {
        val idx = text.lowercase(Locale.US).indexOf(keyword.lowercase(Locale.US))
        if (idx < 0) return "[matched: $keyword]"
        val start = maxOf(0, idx - 18)
        val end = minOf(text.length, idx + keyword.length + 18)
        return "...${text.substring(start, end)}..."
    }

    private fun isPastIsoTimestamp(iso: String, referenceDate: Date = Date()): Boolean {
        return try {
            val fmt = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss", Locale.US)
            val parsed = fmt.parse(iso.take(19)) ?: return false
            parsed.before(referenceDate)
        } catch (_: Exception) {
            false
        }
    }

    fun evaluateDomain(context: Context, domainRaw: String): Boolean {
        return evaluateDomainWithPolicy(getPolicy(context), domainRaw)
    }

    fun evaluateDomainWithPolicy(policy: JSONObject?, domainRaw: String): Boolean {
        val domain = domainRaw.lowercase(Locale.US).removePrefix("www.")
        if (policy == null) return true

        val whitelist = policy.optJSONArray("webWhitelist") ?: JSONArray()
        for (i in 0 until whitelist.length()) {
            val w = whitelist.getString(i).lowercase(Locale.US)
            if (domain == w || domain.endsWith(".$w")) return true
        }

        val mode = policy.optString("webFilterMode", "blacklist")
        if (mode == "unrestricted") return true
        if (mode == "whitelist") return false

        val blacklist = policy.optJSONArray("webBlacklist") ?: JSONArray()
        for (i in 0 until blacklist.length()) {
            val b = blacklist.getString(i).lowercase(Locale.US)
            if (domain == b || domain.endsWith(".$b")) return false
        }

        val blockedCats = mutableSetOf<String>()
        val catArr = policy.optJSONArray("blockedCategories") ?: JSONArray()
        for (i in 0 until catArr.length()) blockedCats.add(catArr.getString(i))

        val category = classifyDomain(domain)
        return !blockedCats.contains(category)
    }

    fun isSettingsTamperGuardEnabled(context: Context): Boolean =
        getPolicy(context)?.optBoolean("settingsTamperGuardEnabled", true) ?: true

    fun isBlockAppInstallsEnabled(context: Context): Boolean =
        getPolicy(context)?.optBoolean("blockAppInstallsEnabled", true) ?: true

    fun isSafeSearchEnabled(context: Context): Boolean =
        getPolicy(context)?.optBoolean("safeSearchEnabled", true) ?: true

    private fun classifyDomain(domain: String): String {
        return when {
            domain.contains("nordvpn") || domain.contains("hidemyass") || domain.contains("proxy") -> "vpn_proxy"
            domain.contains("pornhub") || domain.contains("xvideos") || domain.contains("porn") || domain.contains("xxx") -> "adult"
            domain.contains("onlyfans") -> "nudity"
            domain.contains("draftkings") || domain.contains("bet365") || domain.contains("stake.com") || domain.contains("casino") -> "gambling"
            domain.contains("thepiratebay") || domain.contains("mega.nz") -> "file_sharing"
            domain.contains("tiktok.com") || domain.contains("instagram.com") || domain.contains("snapchat.com") -> "social_media"
            else -> "general"
        }
    }
}
