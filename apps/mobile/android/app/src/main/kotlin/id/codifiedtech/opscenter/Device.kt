package id.codifiedtech.opscenter

import android.app.KeyguardManager
import android.content.Context
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.os.Build
import android.os.Debug
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import com.scottyab.rootbeer.RootBeer
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.MessageDigest
import java.security.PrivateKey
import java.security.Signature
import java.security.spec.ECGenParameterSpec
import java.util.concurrent.TimeUnit

class Denied(message: String) : Exception(message)
class Review(val pending: Boolean, message: String) : Exception(message)
class Expired : Exception()
class Rejected(message: String) : Exception(message)

class Device private constructor(private val context: Context) {
    companion object {
        const val SITE = "https://office.codifiedtech.id"
        private const val ALIAS = "ops-pager"
        internal const val SIGNER = "3309856018d1733c17eb61d6470003607b3236e9fd4bb996784b9a16d503ef2c"
        private var current: Device? = null
        @Synchronized fun get(context: Context) =
            current ?: Device(context.applicationContext).also { current = it }
    }

    private val http = OkHttpClient.Builder().followRedirects(false).followSslRedirects(false)
        .retryOnConnectionFailure(false).callTimeout(25, TimeUnit.SECONDS).build()
    // Keep idle HTTP/2 connections quiet between signed reads.
    val live by lazy { http.newBuilder().pingInterval(40, TimeUnit.SECONDS).build() }
    private val keys = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    val prefs = EncryptedSharedPreferences.create(context, "ops",
        MasterKey.Builder(context).setKeyScheme(MasterKey.KeyScheme.AES256_GCM).build(),
        EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
        EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM)
    private fun ByteArray.hex() = joinToString("") { "%02x".format(it) }
    private fun ByteArray.digest() = MessageDigest.getInstance("SHA-256").digest(this).hex()
    private fun ByteArray.encode() = Base64.encodeToString(this, Base64.NO_WRAP)
    val pagerOnly get() = prefs.getBoolean("pagerOnly", false)
    private val sessionKey get() = prefs.getString("sessionKey", ALIAS) ?: ALIAS
    fun checkDevice(enrolling: Boolean = false): List<String> {
        val failures = mutableListOf<String>()
        runCatching {
            val pm = context.packageManager
            val app = pm.getPackageInfo(context.packageName,
                PackageManager.PackageInfoFlags.of(PackageManager.GET_SIGNING_CERTIFICATES.toLong()))
            if (app.signingInfo?.apkContentsSigners?.singleOrNull()?.toByteArray()?.digest() != SIGNER)
                failures.add("Install the official signed Orbitail APK.")
            if (context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0 ||
                Debug.isDebuggerConnected() || Debug.waitingForDebugger()) failures.add("Debugging detected. Use the release app without a debugger.")
            if (!context.getSystemService(KeyguardManager::class.java).isDeviceSecure)
                failures.add("Set an Android screen lock with a PIN or password.")
        }.onFailure { failures.add("Android could not verify the app or device lock.") }
        val issues = mutableListOf<String>()
        runCatching {
            if (RootBeer(context).isRooted) issues.add("Root detected")
            if (Build.TYPE != "user" || !Build.TAGS.contains("release-keys")) issues.add("Custom OS build")
        }.onFailure { failures.add("Android integrity checks could not finish.") }
        if (failures.isNotEmpty()) {
            clear()
            throw Denied(failures.joinToString("\n"))
        }
        if (!enrolling && issues.isNotEmpty() &&
            (!connected() || !pagerOnly || issues.joinToString() != prefs.getString("localIssues", ""))) {
            clear()
            throw Review(false,issues.joinToString(" · "))
        }
        return issues
    }
    fun clear() {
        prefs.edit().clear().commit()
        keys.deleteEntry(ALIAS)
    }
    fun connected() = prefs.getLong("expires", 0) > System.currentTimeMillis() &&
        prefs.contains("token") && keys.containsAlias(sessionKey)

    private fun sign(text: String, alias: String = sessionKey) = Signature.getInstance("SHA256withECDSA").run {
        initSign(keys.getKey(alias, null) as PrivateKey)
        update(text.toByteArray())
        sign().encode()
    }
    @Synchronized fun login(username:String,password:String,reason:String) {
        val issues = checkDevice(true)
        val identity = "orbitail-enrollment-" + username.lowercase().toByteArray().digest()
        val enrolled = keys.containsAlias(identity) && context.getSharedPreferences("enrollment",Context.MODE_PRIVATE).getBoolean(identity,false)
        val alias = if (enrolled) ALIAS else identity
        val request=Request.Builder().url("$SITE/api/android/challenge").header("X-Ops","1")
            .post("{}".toRequestBody("application/json".toMediaType())).build()
        val code=JSONObject(send(request)).getString("code")
        if (!Regex("[0-9a-f]{64}").matches(code)) throw Rejected("Invalid sign-in response.")
        val spec = KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_SIGN)
            .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
            .setDigests(KeyProperties.DIGEST_SHA256)
            .setAttestationChallenge(code.chunked(2).map { it.toInt(16).toByte() }.toByteArray())
            .build()
        try {
            KeyPairGenerator.getInstance("EC", "AndroidKeyStore").apply {
                initialize(spec)
                generateKeyPair()
            }
        } catch (_: java.security.GeneralSecurityException) {
            throw Denied("Hardware key attestation unavailable. Check Android security and Google Play system updates.")
        } catch (_: java.security.ProviderException) {
            throw Denied("Android could not attest this device. Check connectivity and security updates.")
        }
        val profile = JSONObject().put("model","${Build.MANUFACTURER} ${Build.MODEL}".take(160))
            .put("build","${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})")
            .put("root","Root detected" in issues).put("custom","Custom OS build" in issues)
            .put("reason",reason).toString()
        val payload = "$code\n$profile"
        val proof = JSONObject().put("code",code).put("username",username).put("password",password)
            .put("chain", JSONArray(keys.getCertificateChain(alias).map { it.encoded.encode() }))
            .put("profile",profile).put("signature",sign(payload,alias))
        if (enrolled) {
            proof.put("identity",keys.getCertificate(identity).publicKey.encoded.encode())
                .put("proof",sign("$payload\n${keys.getCertificate(alias).publicKey.encoded.encode()}",identity))
        }
        val req = Request.Builder().url("$SITE/api/android/login").header("X-Ops","1")
            .post(proof.toString().toRequestBody("application/json".toMediaType())).build()
        val session = try { JSONObject(send(req)) } catch (e:Rejected) {
            if (e.message?.startsWith("Device check failed:") == true) throw Denied(e.message!!)
            throw e
        }
        val review = session.optString("review")
        if (session.has("token") || review=="Pending")
            context.getSharedPreferences("enrollment",Context.MODE_PRIVATE).edit().putBoolean(identity,true).commit()
        if (review.isNotEmpty()) throw Review(review=="Pending",
            (if (review=="Rejected") "Previous request declined. " else "") + session.getString("issues"))
        prefs.edit().remove("registered").remove("firstName").putString("token",session.getString("token"))
            .putString("sessionKey",alias).putString("localIssues",issues.joinToString())
            .putBoolean("pagerOnly",session.optBoolean("pagerOnly"))
            .putLong("expires",session.getLong("expires")).commit()
    }
    fun request(path: String, method: String = "GET", bytes: ByteArray = byteArrayOf(),
                mime: String = "application/json", health: String? = null): Request {
        if (!connected()) throw Expired()
        val token = prefs.getString("token", null) ?: throw Expired()
        val time = System.currentTimeMillis().toString()
        val session = "android:$token".toByteArray().digest()
        val signature = sign("$session\n$time\n$method\n/api/$path\n${bytes.digest()}" + (health?.let { "\n$it" } ?: ""))
        return Request.Builder().url("$SITE/api/$path").method(method,
            if (method == "GET") null else bytes.toRequestBody(mime.toMediaType()))
            .header("Authorization", "Bearer $token").header("Origin", SITE)
            .apply { if (health != null) header("X-Ops-Health",health) }
            .header("X-Ops","1").header("X-Ops-Time",time).header("X-Ops-Signature",signature).build()
    }
    fun send(request: Request) = receive(request) { it.string() }
    fun <T> receive(request: Request, read: (okhttp3.ResponseBody) -> T): T = http.newCall(request).execute().use {
        if (it.code == 401 && request.header("Authorization")!=null) {
            if(request.header("Authorization")=="Bearer ${prefs.getString("token",null)}") clear()
            throw Expired()
        }
        if (!it.isSuccessful) throw Rejected(runCatching { JSONObject(it.body!!.string()).getString("error") }
            .getOrDefault("Server returned ${it.code}"))
        read(it.body!!)
    }
}
