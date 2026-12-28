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

class Denied : Exception()
class Expired : Exception()
class Rejected(message: String) : Exception(message)

class Device private constructor(private val context: Context) {
    companion object {
        const val SITE = "https://office.codifiedtech.id"
        private const val ALIAS = "ops-pager"
        private const val SIGNER = "3309856018d1733c17eb61d6470003607b3236e9fd4bb996784b9a16d503ef2c"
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
    fun checkDevice() {
        val valid = runCatching {
            val pm = context.packageManager
            val app = pm.getPackageInfo(context.packageName,
                PackageManager.PackageInfoFlags.of(PackageManager.GET_SIGNING_CERTIFICATES.toLong()))
            !RootBeer(context).isRooted &&
                context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE == 0 &&
                !Debug.isDebuggerConnected() && !Debug.waitingForDebugger() &&
                Build.TYPE == "user" && Build.TAGS.contains("release-keys") &&
                context.getSystemService(KeyguardManager::class.java).isDeviceSecure &&
                app.signingInfo?.apkContentsSigners?.singleOrNull()?.toByteArray()?.digest() == SIGNER
        }.getOrDefault(false)
        if (!valid) {
            clear()
            throw Denied()
        }
    }
    fun clear() {
        prefs.edit().clear().commit()
        keys.deleteEntry(ALIAS)
    }
    fun connected() = prefs.getLong("expires", 0) > System.currentTimeMillis() &&
        prefs.contains("token") && keys.containsAlias(ALIAS)

    private fun sign(text: String) = Signature.getInstance("SHA256withECDSA").run {
        initSign(keys.getKey(ALIAS, null) as PrivateKey)
        update(text.toByteArray())
        sign().encode()
    }
    @Synchronized fun login(username:String,password:String) {
        checkDevice()
        val request=Request.Builder().url("$SITE/api/android/challenge").header("X-Ops","1")
            .post("{}".toRequestBody("application/json".toMediaType())).build()
        val code=JSONObject(send(request)).getString("code")
        if (!Regex("[0-9a-f]{64}").matches(code)) throw Rejected("Invalid sign-in response.")
        val spec = KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_SIGN)
            .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
            .setDigests(KeyProperties.DIGEST_SHA256)
            .setAttestationChallenge(code.chunked(2).map { it.toInt(16).toByte() }.toByteArray())
            .build()
        KeyPairGenerator.getInstance("EC", "AndroidKeyStore").apply {
            initialize(spec)
            generateKeyPair()
        }
        val proof = JSONObject().put("code",code).put("username",username).put("password",password)
            .put("chain", JSONArray(keys.getCertificateChain(ALIAS).map { it.encoded.encode() }))
            .put("signature",sign(code))
        val req = Request.Builder().url("$SITE/api/android/login").header("X-Ops","1")
            .post(proof.toString().toRequestBody("application/json".toMediaType())).build()
        val session = JSONObject(send(req))
        prefs.edit().remove("registered").remove("firstName").putString("token",session.getString("token"))
            .putLong("expires",session.getLong("expires")).commit()
    }
    fun request(path: String, method: String = "GET", bytes: ByteArray = byteArrayOf(),
                mime: String = "application/json"): Request {
        if (!connected()) throw Expired()
        val token = prefs.getString("token", null) ?: throw Expired()
        val time = System.currentTimeMillis().toString()
        val session = "android:$token".toByteArray().digest()
        val signature = sign("$session\n$time\n$method\n/api/$path\n${bytes.digest()}")
        return Request.Builder().url("$SITE/api/$path").method(method,
            if (method == "GET") null else bytes.toRequestBody(mime.toMediaType()))
            .header("Authorization", "Bearer $token").header("Origin", SITE)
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
