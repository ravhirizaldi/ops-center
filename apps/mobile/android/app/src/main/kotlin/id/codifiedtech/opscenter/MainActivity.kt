package id.codifiedtech.opscenter

import android.app.NotificationManager
import android.content.Intent
import android.database.ContentObserver
import android.net.Uri
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.os.Build
import android.os.Bundle
import android.os.CancellationSignal
import android.os.Handler
import android.os.Looper
import android.hardware.biometrics.BiometricPrompt
import android.hardware.biometrics.BiometricManager.Authenticators
import android.provider.Settings
import android.view.WindowManager
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.RequestBody.Companion.toRequestBody
import okio.Buffer
import java.util.concurrent.Executors

class MainActivity : FlutterActivity() {
    private val io = Executors.newSingleThreadExecutor()
    private val updates = Executors.newSingleThreadExecutor()
    private var installer: Intent? = null
    private var updateScheduled = false
    private var foregroundSession = 0L
    private lateinit var channel: MethodChannel
    private var document: Pair<MethodChannel.Result,String?>? = null
    @Deprecated("FlutterActivity dispatches activity results through this callback")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        if (requestCode != 703) return super.onActivityResult(requestCode, resultCode, data)
        val (result,id) = document ?: return
        document = null
        val uri = data?.data
        if (resultCode != RESULT_OK || uri == null || uri.scheme != "content") return result.success(null)
        io.execute {
            runCatching {
                if (id == null) {
                    val name = contentResolver.query(uri,arrayOf("_display_name"),null,null,null)?.use {
                        if (it.moveToFirst()) it.getString(0) else null
                    } ?: "attachment"
                    val bytes = contentResolver.openInputStream(uri)!!.use { it.readNBytes(5*1048576+1) }
                    if (bytes.size > 5*1048576) throw Rejected("Choose a file up to 5 MB.")
                    mapOf("name" to name, "bytes" to bytes, "mime" to contentResolver.getType(uri))
                } else {
                    val device = Device.get(this)
                    device.receive(device.request("files/$id")) { body ->
                        contentResolver.openOutputStream(uri,"wt")!!.use { body.byteStream().copyTo(it) }
                    }
                    true
                }
            }.onSuccess { result.success(it) }.onFailure {
                result.error("file", if (it is Rejected) it.message else "Could not access this file.",null)
            }
        }
    }
    private var preview: MediaPlayer? = null
    private fun stopPreview() {
        preview?.release()
        preview=null
    }
    private val screenshotKey = "orbitail_allow_screenshots"
    private val screenshotObserver = object : ContentObserver(Handler(Looper.getMainLooper())) {
        override fun onChange(selfChange: Boolean) = updateCapture()
    }
    private fun updateCapture() {
        val allowed = Pager.foreground && runCatching {
            Settings.Secure.getString(contentResolver, screenshotKey) == "1"
        }.getOrDefault(false)
        if (allowed) window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
        else window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
    }
    override fun onResume() {
        super.onResume()
        Pager.foreground = true
        AppUpdates.onChecked = { channel.invokeMethod("releaseChecked", null) }
        Pager.onChange = { alertsOnly -> channel.invokeMethod("live",alertsOnly) }
        Pager.onWorkspace = { channel.invokeMethod("workspaceChange",it) }
        contentResolver.registerContentObserver(Settings.Secure.getUriFor(screenshotKey), false, screenshotObserver)
        updateCapture()
    }
    override fun onPause() {
        foregroundSession++
        AppUpdates.onChecked = null
        installer = null
        Pager.foreground = false
        Pager.onChange = null
        Pager.onWorkspace = null
        contentResolver.unregisterContentObserver(screenshotObserver)
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        stopPreview()
        super.onPause()
    }
    private fun service(action: String, id: String? = null) {
        startForegroundService(Intent(this,Pager::class.java).setAction(action).putExtra("id",id))
    }
    override fun onCreate(savedInstanceState: Bundle?) {
        window.setHideOverlayWindows(true)
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        super.onCreate(savedInstanceState)
        setRecentsScreenshotEnabled(false)
    }
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        channel.invokeMethod("open",null)
    }
    override fun onRequestPermissionsResult(code:Int, permissions:Array<out String>, grants:IntArray) {
        super.onRequestPermissionsResult(code,permissions,grants)
        if(code==702) {
            Pager.connect(this)
            channel.invokeMethod("pagerChanged",null)
        }
    }
    override fun configureFlutterEngine(engine: FlutterEngine) {
        super.configureFlutterEngine(engine)
        Pager.setup(this)
        channel=MethodChannel(engine.dartExecutor.binaryMessenger,"ops/device")
        channel.setMethodCallHandler { call,result ->
            val session = foregroundSession
            when(call.method) {
                "pickDocument","saveDocument" -> {
                    if (document != null) return@setMethodCallHandler result.error("file","File picker already open.",null)
                    val save = call.method == "saveDocument"
                    val id = call.argument<String>("id")
                    if (save && !Regex("[0-9a-f-]{36}").matches(id.orEmpty())) return@setMethodCallHandler result.error("file","Invalid file.",null)
                    val pick = if (save) Intent(Intent.ACTION_CREATE_DOCUMENT).setType(call.argument<String>("mime") ?: "application/octet-stream")
                        .putExtra(Intent.EXTRA_TITLE, call.argument<String>("name"))
                    else Intent(Intent.ACTION_OPEN_DOCUMENT).setType("*/*")
                        .putExtra(Intent.EXTRA_MIME_TYPES,arrayOf("image/jpeg","image/png","application/pdf"))
                    document = result to id
                    runCatching { startActivityForResult(pick.addCategory(Intent.CATEGORY_OPENABLE),703) }.onFailure {
                        document = null
                        result.error("file","No file picker available.",null)
                    }
                }
                "intent" -> {
                    val id=intent.getStringExtra("incident")?.takeIf { Regex("(drill:)?[0-9a-f-]{36}").matches(it) }
                    val shortcut = intent.action?.removePrefix("$packageName.")?.takeIf {
                        it in listOf("activity","task","event","inbox","pager","update")
                    }
                    setIntent(Intent())
                    val page = Pager.criticalPage
                    val incoming = page != null && page != Pager.shown && id == null
                    if (incoming && call.arguments != true) {
                        startActivity(Intent(this, AlarmActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                        result.success(mapOf("showingAlarm" to true))
                    } else {
                        result.success(mapOf("id" to (id ?: if (incoming) page?.id else null), "shortcut" to shortcut))
                    }
                }
                "unlock" -> {
                    BiometricPrompt.Builder(this).setTitle("Unlock Orbitail")
                        .setAllowedAuthenticators(Authenticators.BIOMETRIC_STRONG or Authenticators.DEVICE_CREDENTIAL)
                        .build().authenticate(CancellationSignal(),mainExecutor,object:BiometricPrompt.AuthenticationCallback(){
                            override fun onAuthenticationSucceeded(auth:BiometricPrompt.AuthenticationResult) = result.success(true)
                            override fun onAuthenticationError(code:Int, message:CharSequence) = result.success(false)
                        })
                }
                "appVersion" -> result.success("${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})")
                "checkUpdate", "downloadUpdate", "prepareUpdate" -> updates.execute {
                    try {
                        val hash = call.arguments as? String ?: ""
                        when (call.method) {
                            "checkUpdate" -> {
                                val release = AppUpdates.check(applicationContext, call.arguments == true)
                                result.success(release?.toString())
                            }
                            "downloadUpdate" -> {
                                AppUpdates.download(applicationContext, hash) { percent ->
                                    runOnUiThread { if (!isDestroyed) channel.invokeMethod("downloadProgress", percent) }
                                }
                                result.success(null)
                            }
                            else -> {
                                val intent = AppUpdates.prepare(applicationContext, hash)
                                runOnUiThread {
                                    installer = intent.takeIf { session == foregroundSession }
                                    result.success(null)
                                }
                            }
                        }
                    } catch (e: Exception) {
                        result.error("update", if (e is Rejected) e.message else
                            "Could not complete the update. Check your connection and storage.", null)
                    }
                }
                "installUpdate" -> {
                    val pending = installer
                    installer = null
                    if (pending == null || !hasWindowFocus() || !Pager.foreground ||
                        Pager.busyForUpdate() || !Device.get(this).connected()) {
                        result.error("update", "Return to Orbitail and finish any active pages first.", null)
                    } else runCatching {
                        val allowed = packageManager.canRequestPackageInstalls()
                        startActivity(if (allowed) pending else Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                            Uri.parse("package:$packageName")))
                        result.success(allowed)
                    }.onFailure { result.error("update", "Android could not open the installer.", null) }
                }
                "health" -> result.success(Pager.health(this) + ("pagerOnly" to Device.get(this).pagerOnly))
                "reviewedVendor" -> {
                    val vendor = Pager.health(this)["vendor"]
                    getSharedPreferences("permissions", MODE_PRIVATE).edit().putBoolean("reviewed:$vendor",true).apply()
                    result.success(null)
                }
                "stopPreview" -> {
                    stopPreview()
                    result.success(null)
                }
                "previewSound" -> {
                    if (!BuildConfig.DEBUG) {
                        result.notImplemented()
                        return@setMethodCallHandler
                    }
                    stopPreview()
                    val attributes=AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build()
                    runCatching {
                        val player=MediaPlayer.create(this,R.raw.ops_critical,attributes,0) ?: error("Unavailable")
                        preview=player
                        player.isLooping=true
                        player.start()
                    }.onSuccess { result.success(null) }.onFailure {
                        stopPreview()
                        result.error("sound","Could not play the pager sound.",null)
                    }
                }
                "ensurePager" -> {
                    if (!updateScheduled) {
                        updateScheduled = true
                        updates.execute { runCatching { AppUpdates.schedule(applicationContext) } }
                    }
                    val prefs=getSharedPreferences("permissions", MODE_PRIVATE)
                    if (!getSystemService(NotificationManager::class.java).areNotificationsEnabled() &&
                        !prefs.getBoolean("asked",false) && !isFinishing && !isDestroyed) {
                        prefs.edit().putBoolean("asked",true).apply()
                        requestPermissions(arrayOf(android.Manifest.permission.POST_NOTIFICATIONS),702)
                    } else {
                        Pager.connect(this)
                    }
                    result.success(null)
                }
                "silence","refresh" -> {
                    if(Pager.running) service(call.method,call.arguments as? String)
                    result.success(null)
                }
                "settings" -> {
                    val app = Uri.parse("package:$packageName")
                    val details = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,app)
                    val screen=when(call.arguments) {
                        "battery" -> Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,app)
                        "background" -> details
                        "vendorReviewed" -> if (Pager.health(this)["vendor"]=="Xiaomi")
                            Intent("miui.intent.action.APP_PERM_EDITOR").setPackage("com.miui.securitycenter")
                                .putExtra("extra_pkgname",packageName) else details
                        "sound" -> Intent(Settings.ACTION_SOUND_SETTINGS)
                        "overApps" -> Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,Uri.parse("package:$packageName"))
                        "fullScreen" -> if(Build.VERSION.SDK_INT>=34)
                            Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT,Uri.parse("package:$packageName"))
                            else Intent(Settings.ACTION_SETTINGS)
                        else -> Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE,packageName)
                    }
                    runCatching { startActivity(screen) }.onFailure {
                        startActivity(if(call.arguments=="battery") Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS) else details)
                    }
                    result.success(null)
                }
                else -> io.execute {
                    try {
                        val device=Device.get(this)
                        val value:Any?=when(call.method) {
                            "check" -> { device.checkDevice(); device.connected() }
                            "welcome" -> if (device.connected()) device.prefs.getString("firstName", null) else null
                            "login" -> {
                                device.login(call.argument<String>("username")!!,call.argument<String>("password")!!,call.argument<String>("reason").orEmpty())
                                true
                            }
                            "logout" -> {
                                stopService(Intent(this,Pager::class.java))
                                val revoked=runCatching { device.send(device.request("logout","POST")) }.isSuccess
                                device.clear()
                                getSystemService(NotificationManager::class.java).cancelAll()
                                revoked
                            }
                            "image" -> {
                                val id = call.argument<String>("id")!!
                                require(Regex("[0-9a-f-]{36}").matches(id))
                                device.receive(device.request("files/$id?preview=1")) {
                                    if (it.contentType()?.type != "image" || it.contentLength() > 10485760L)
                                        throw Rejected("Save this file to view it.")
                                    it.byteStream().readNBytes(10485761).also { bytes ->
                                        if (bytes.size > 10485760) throw Rejected("Save this file to view it.")
                                    }
                                }
                            }
                            "request" -> {
                                val path=call.argument<String>("path")!!
                                val method=call.argument<String>("method")!!
                                val photo=call.argument<ByteArray>("photo")
                                val request=if(photo==null) device.request(path,method,
                                    call.argument<String>("body").orEmpty().toByteArray())
                                else {
                                    val form=MultipartBody.Builder().setType(MultipartBody.FORM)
                                        .addFormDataPart("file",call.argument<String>("name") ?: "evidence.jpg",
                                            photo.toRequestBody((call.argument<String>("mime") ?: "image/jpeg").toMediaType())).build()
                                    val buffer=Buffer()
                                    form.writeTo(buffer)
                                    device.request(path,method,buffer.readByteArray(),form.contentType().toString())
                                }
                                if (call.argument<Boolean>("live") == true) {
                                    require(method == "PUT" && photo == null && (
                                        path.startsWith("tasks/") || path.startsWith("notifications/")))
                                    val body = call.argument<String>("body").orEmpty()
                                    runOnUiThread {
                                        Pager.writeLive(request,path,body) { reply ->
                                            val ack = reply.optJSONObject("result")
                                            if (ack != null) result.success(ack.toString())
                                            else result.error("server",reply.optString("error","Could not save changes."),null)
                                        }
                                    }
                                    return@execute
                                }
                                device.send(request).also { response ->
                                    if (path == "me" && method == "GET" && device.connected()) {
                                        val first = org.json.JSONObject(response).getJSONObject("me")
                                            .optString("name").trim().substringBefore(' ')
                                        device.prefs.edit().putString("firstName",first).apply()
                                    }
                                }
                            }
                            else -> throw IllegalArgumentException()
                        }
                        runOnUiThread { result.success(value) }
                    } catch(e:Exception) {
                        val error=when(e) {
                            is Denied -> "blocked" to e.message
                            is Review -> (if (e.pending) "pending" else "review") to e.message
                            is Expired -> "expired" to "Session expired. Sign in again."
                            is Rejected -> "server" to e.message
                            is java.io.IOException -> "offline" to "Could not reach Orbitail. Check your connection."
                            else -> "device" to "Secure device verification unavailable. Check Android security updates."
                        }
                        if(e is Denied || e is Expired || e is Review) stopService(Intent(this,Pager::class.java))
                        runOnUiThread { result.error(error.first,error.second,null) }
                    }
                }
            }
        }
    }
    override fun onDestroy() {
        io.shutdown()
        updates.shutdown()
        super.onDestroy()
    }
}
