package id.codifiedtech.opscenter

import android.app.*
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioTrack
import android.os.Build
import android.os.BatteryManager
import android.util.Base64
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.VibratorManager
import android.provider.Settings
import android.widget.Toast
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import com.google.android.gms.tasks.Tasks
import com.google.firebase.messaging.FirebaseMessaging
import org.json.JSONObject
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledThreadPoolExecutor
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit

class Pager : Service() {
    data class CriticalPage(val id: String, val deadline: String)
    companion object {
        fun connect(context: Context) {
            if (running || !context.getSystemService(NotificationManager::class.java).areNotificationsEnabled()) return
            // Android can defer background starts. Retry on the next foreground resume.
            runCatching {
                if (Device.get(context).connected()) {
                    context.startForegroundService(Intent(context,Pager::class.java))
                }
            }
        }
        const val SILENCE = "silence"
        const val REFRESH = "refresh"
        private const val ACK = "ack"
        private val quickLevels = setOf("P2","P3","P4")
        const val TEST = "test"
        const val ALARM_TIMEOUT = 90000L
        @Volatile var running = false
        @Volatile var lastSync = 0L
        @Volatile var pageId: String? = null
        @Volatile var criticalPage: CriticalPage? = null
        @Volatile private var activeDrill: String? = null
        @Volatile private var pendingPages = false
        fun busyForUpdate() = pendingPages || activeDrill != null || criticalPage != null ||
            pageId != null || System.currentTimeMillis() - tested in 0L..10000L
        @Volatile private var silenceUntil = 0L
        @Volatile private var silenced: String? = null
        @Volatile var foreground = false
        // Main thread only. Send an invalidation, never incident data.
        var onChange: ((Boolean) -> Unit)? = null
        var onWorkspace: ((String) -> Unit)? = null
        @Volatile private var liveSocket: WebSocket? = null
        private val writes = mutableMapOf<String,(JSONObject) -> Unit>()
        fun writeLive(request: okhttp3.Request, path: String, body: String, reply: (JSONObject) -> Unit) {
            val ws = liveSocket
            if (ws == null || !foreground ||
                ws.request().header("Authorization") != request.header("Authorization")) {
                reply(JSONObject().put("error","Reconnecting. Save again when connected."))
                return
            }
            val id = java.util.UUID.randomUUID().toString()
            val frame = JSONObject().put("id",id)
                .put("time",request.header("X-Ops-Time")).put("signature",request.header("X-Ops-Signature"))
            if (path.startsWith("notifications/")) frame.put("type","notice")
                .put("record",path.substringAfter('/')).put("payload",body)
            else frame.put("type","move").put("payload",JSONObject().put("kind","tasks")
                .put("record",path.substringAfter('/')).put("changes",body))
            if (!ws.send(frame.toString())) {
                reply(JSONObject().put("error","Reconnecting. Save again when connected."))
                return
            }
            writes[id] = reply
            Handler(Looper.getMainLooper()).postDelayed({
                writes.remove(id)?.invoke(JSONObject().put("error","Save timed out. Check the latest version."))
            },12000L)
        }
        private fun disconnect(ws: WebSocket) {
            if (liveSocket !== ws) return
            liveSocket = null
            val pending = writes.values.toList()
            writes.clear()
            pending.forEach { it(JSONObject().put("error","Connection lost. Check the latest version.")) }
        }
        @Volatile var shown: CriticalPage? = null
            private set
        @Volatile var enabled = false
        @Volatile var registered = false
        @Volatile var tested = 0L
        private const val ALARM = 101
        private const val STATUS = 102
        private const val STATUS_DISMISSED = "id.codifiedtech.opscenter.STATUS_DISMISSED"
        private const val SAMPLE = 103
        private const val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        fun alarmVisible(context:Context, page:CriticalPage) {
            if(shown == page) return
            shown = page
            val nm = context.getSystemService(NotificationManager::class.java)
            if(serviceTone(nm.getNotificationChannel(soundChannel(nm,"P1")))) nm.cancel(ALARM)
        }
        private fun open(c: Context, id: String? = null, work: Boolean = false) = PendingIntent.getActivity(c,
            id?.hashCode() ?: 0, Intent(c, MainActivity::class.java).apply {
                if (work) action = "${c.packageName}.inbox" else setIdentifier(id).putExtra("incident",id)
            }, flags)
        // Channel sounds are immutable. Keep customized channels under Android's control.
        private fun soundChannel(nm: NotificationManager, severity: String): String {
            val current = "ops_alarm_$severity"
            if (nm.getNotificationChannel(current) != null) return current
            val old = nm.getNotificationChannel("ops_pager_$severity") ?: nm.getNotificationChannel(severity)
            return if (old != null && (old.hasUserSetSound() || old.hasUserSetImportance() ||
                old.sound == null || !old.shouldVibrate())) old.id else current
        }
        private fun serviceTone(channel: NotificationChannel) =
            channel.id.startsWith("ops_alarm_") && channel.sound == null && !channel.hasUserSetSound()
        fun setup(c: Context) {
            val nm = c.getSystemService(NotificationManager::class.java)
            nm.createNotificationChannel(NotificationChannel("pager","Pager connection",NotificationManager.IMPORTANCE_LOW))
            nm.createNotificationChannel(NotificationChannel("work","Everyday work",NotificationManager.IMPORTANCE_DEFAULT))
            nm.createNotificationChannel(NotificationChannel("updates","Other incidents",NotificationManager.IMPORTANCE_DEFAULT))
            nm.createNotificationChannel(NotificationChannel("quiet","Low priority incidents",NotificationManager.IMPORTANCE_LOW))
            for ((severity,label) in listOf("P1" to "P1 · Critical pager", "P2" to "P2 · High priority pager")) {
                val channel = soundChannel(nm,severity)
                if (nm.getNotificationChannel(channel) != null) continue
                nm.createNotificationChannel(NotificationChannel(channel,label,NotificationManager.IMPORTANCE_HIGH).apply {
                    lockscreenVisibility = Notification.VISIBILITY_PRIVATE
                    enableVibration(true)
                    vibrationPattern = longArrayOf(0,650,250,650,250,900)
                    setSound(null,
                        AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build())
                })
            }
        }
        fun health(c: Context): Map<String,Any> {
            val nm = c.getSystemService(NotificationManager::class.java)
            val audio = c.getSystemService(AudioManager::class.java)
            val maker = Build.MANUFACTURER.lowercase()
            val vendor = when(maker) {
                "xiaomi", "redmi", "poco" -> "Xiaomi"
                "huawei", "honor" -> "Huawei"
                "oppo", "oneplus", "realme", "vivo", "iqoo", "samsung", "asus", "infinix", "tecno" ->
                    maker.replaceFirstChar { it.uppercase() }
                else -> ""
            }
            return mapOf("running" to running, "enabled" to enabled, "lastSync" to lastSync,
                "vendor" to vendor,
                "vendorReviewed" to (vendor.isEmpty() || c.getSharedPreferences("permissions",Context.MODE_PRIVATE)
                    .getBoolean("reviewed:$vendor",false)),
                "background" to !c.getSystemService(ActivityManager::class.java).isBackgroundRestricted,
                "registered" to registered, "tested" to tested,
                "drill" to activeDrill.orEmpty(),
                "silenced" to silenced?.takeIf { System.currentTimeMillis()<silenceUntil }.orEmpty(),
                "silenceUntil" to silenceUntil,
                "notifications" to nm.areNotificationsEnabled(),
                "channels" to listOf("P1","P2").all {
                    val channel = nm.getNotificationChannel(soundChannel(nm,it))
                    channel.importance >= NotificationManager.IMPORTANCE_HIGH && (serviceTone(channel) || channel.sound != null)
                },
                "sound" to (audio.getStreamVolume(AudioManager.STREAM_ALARM)>0),
                "volume" to audio.getStreamVolume(AudioManager.STREAM_ALARM),
                "maxVolume" to audio.getStreamMaxVolume(AudioManager.STREAM_ALARM),
                "dndOff" to (nm.currentInterruptionFilter == NotificationManager.INTERRUPTION_FILTER_ALL),
                "battery" to c.getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(c.packageName),
                "overApps" to Settings.canDrawOverlays(c),
                "fullScreen" to (Build.VERSION.SDK_INT < 34 || nm.canUseFullScreenIntent()))
        }
    }
    private val nm by lazy { getSystemService(NotificationManager::class.java) }
    private val vibrator by lazy { getSystemService(VibratorManager::class.java).defaultVibrator }
    private val worker = ScheduledThreadPoolExecutor(1).apply { removeOnCancelPolicy = true }
    // A slow ACK must not delay P1 checks or local silence.
    private val claims = Executors.newFixedThreadPool(2)
    private val sending = mutableSetOf<String>()
    @Volatile private var socket: WebSocket? = null
    @Volatile private var ringing: String? = null
    private val audio = Handler(Looper.getMainLooper())
    private var player: AudioTrack? = null
    private val manager by lazy { getSystemService(AudioManager::class.java) }
    private val alarmAttributes = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM)
        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()
    private val focus = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
        .setAudioAttributes(alarmAttributes)
        .setOnAudioFocusChangeListener({ change ->
            if (change == AudioManager.AUDIOFOCUS_GAIN && ringing != null) releasePlayer()
        }, audio).build()
    private val expireSound = Runnable { stopSound() }
    private var servicePlayback = false
    private var checked = 0L
    private var sampled = 0L
    private var reported = 0L
    private var previousHealth = ""
    private var completed = ""
    private var lastCommand = ""
    private var lastLimitedPages = ""
    private var nextSample = 60000L
    private fun snapshot(now: Long): String? {
        if (now-sampled < nextSample && completed.isEmpty()) return null
        sampled = now
        val battery = getSystemService(BatteryManager::class.java)
        val level = battery.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY).takeIf { it in 0..100 } ?: -1
        val charging = battery.isCharging
        nextSample = if (level in 0..15 && !charging) 300000L else 60000L
        val data = JSONObject(health(this).filterKeys { it in setOf("notifications","registered","channels",
            "volume","maxVolume","dndOff","battery","fullScreen") })
            .put("level",level).put("charging",charging).put("socket",liveSocket!=null)
            .put("model","${Build.MANUFACTURER} ${Build.MODEL}".take(160)).put("platform",Build.VERSION.RELEASE)
            .put("build","${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})")
        if (completed.isNotEmpty()) data.put("completed",completed)
        val encoded = Base64.encodeToString(data.toString().toByteArray(),Base64.NO_WRAP)
        return encoded.takeIf { it!=previousHealth || now-reported>=900000 }
    }
    private var pending: ScheduledFuture<*>? = null
    private var retryDelay = 15000L
    private var socketRetry = 1000L
    private var firstSync = true
    private var lastStatus: Pair<String,String?> = "Checking connection…" to null
    private val seen = mutableSetOf<String>()
    // Android 14+ allows individual swipes even on ongoing foreground notifications.
    private val statusDismissed = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            if (!worker.isShutdown && nm.areNotificationsEnabled()) {
                nm.notify(STATUS,status(lastStatus.first,lastStatus.second))
            }
        }
    }
    private fun status(text: String, id:String? = null): Notification {
        val title = text.substringBefore(" · ")
        val detail = text.substringAfter(" · ", "Tap for pager health")
        val online = title == "Connected"
        val target = if (id != null) open(this,id) else PendingIntent.getActivity(this, STATUS,
            Intent(this, MainActivity::class.java).setAction("$packageName.pager"), Companion.flags)
        fun layout(expanded: Boolean) = android.widget.RemoteViews(packageName, R.layout.pager_status).apply {
            setTextViewText(R.id.pager_title, title)
            setTextViewText(R.id.pager_detail, detail)
            val ink = 0xff241c43.toInt()
            val paper = 0xfff6fff9.toInt()
            setColorInt(R.id.pager_title, "setTextColor", ink, paper)
            setColorInt(R.id.pager_detail, "setTextColor", ink, paper)
            setColorInt(R.id.pager_hint, "setTextColor", 0xff125b47.toInt(), 0xff94ebc7.toInt())
            setTextViewCompoundDrawables(R.id.pager_title, if (online) R.drawable.pager_online else 0, 0, 0, 0)
            setImageViewResource(R.id.pager_art, if (id != null) R.drawable.pager_radio else R.drawable.pager_night_watch)
            if (expanded) {
                setInt(R.id.pager_title,"setMaxLines",2)
                setInt(R.id.pager_detail,"setMaxLines",2)
                setViewLayoutWidth(R.id.pager_art, 104f, android.util.TypedValue.COMPLEX_UNIT_DIP)
                setViewLayoutHeight(R.id.pager_art, 68f, android.util.TypedValue.COMPLEX_UNIT_DIP)
                if (text.contains(" · ")) {
                    setViewVisibility(R.id.pager_hint, android.view.View.VISIBLE)
                    setTextViewText(R.id.pager_hint, if (id == null) "Pager health  ›" else "Open page  ›")
                }
            }
        }
        return Notification.Builder(this,"pager")
        .setSmallIcon(R.drawable.ic_ops).setColor(0xff5941b1.toInt()).setContentTitle(title)
        .setStyle(Notification.DecoratedCustomViewStyle())
        .setCustomContentView(layout(false)).setCustomBigContentView(layout(true))
        .setShowWhen(false).setVisibility(Notification.VISIBILITY_PRIVATE)
        .setDeleteIntent(PendingIntent.getBroadcast(this,STATUS,
            Intent(STATUS_DISMISSED).setPackage(packageName),Companion.flags))
        .setContentText(text).setOngoing(true).setOnlyAlertOnce(true).setContentIntent(target).build()
    }
    private fun updateStatus(text: String, id: String? = null) {
        val value = text to id
        mainExecutor.execute {
            if (worker.isShutdown || lastStatus == value) return@execute
            nm.notify(STATUS,status(text,id))
            lastStatus = value
        }
    }
    // Called only on the single worker. A push can bring the next signed read forward.
    private fun scheduleSync(delay: Long = 0L) {
        if (worker.isShutdown) return
        pending?.let {
            if (it.getDelay(TimeUnit.MILLISECONDS) <= delay) return
            it.cancel(false)
        }
        pending = worker.schedule({
            pending = null
            sync()
        },delay,TimeUnit.MILLISECONDS)
    }
    override fun onCreate() {
        super.onCreate()
        setup(this)
        registerReceiver(statusDismissed, IntentFilter(STATUS_DISMISSED), Context.RECEIVER_NOT_EXPORTED)
        startForeground(STATUS,status(lastStatus.first,lastStatus.second))
        running = true
    }
    override fun onBind(intent: Intent?): IBinder? = null
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        worker.execute {
            when(intent?.action) {
                ACK -> acknowledge(intent)
                SILENCE -> if(pageId != null && intent.getStringExtra("id") == pageId) {
                    silenced = pageId
                    silenceUntil = System.currentTimeMillis()+60000
                    pageId = null
                    criticalPage = null
                    stopSound()
                    scheduleSync()
                }
                TEST -> if(BuildConfig.DEBUG && pageId == null) sync(test = true)
                REFRESH -> {
                    val acknowledged=intent.getStringExtra("id")
                    if (acknowledged!=null) confirmed(acknowledged)
                    scheduleSync()
                }
            }
            if (pending == null) scheduleSync()
        }
        return START_STICKY
    }
    private fun confirmed(id: String) {
        seen.remove(id)
        nm.cancel(id,1)
        if (id==silenced) {
            silenced=null
            silenceUntil=0
        }
        if (id==activeDrill) activeDrill=null
        if (id==pageId) {
            pageId=null
            criticalPage=null
            stopSound()
        }
        changed(true)
    }
    private fun ackAction(id: String, severity: String, session: Long): Notification.Action {
        val intent = Intent(this,Pager::class.java).setAction(ACK)
            .setIdentifier("$session:$severity:$id").putExtra("id",id)
            .putExtra("severity",severity).putExtra("session",session)
        val tap = PendingIntent.getForegroundService(this,0,intent,Companion.flags)
        return Notification.Action.Builder(null,"ACK",tap).setAuthenticationRequired(false).build()
    }
    private fun acknowledge(intent: Intent) {
        val id = intent.getStringExtra("id") ?: return
        val severity = intent.getStringExtra("severity") ?: return
        val session = intent.getLongExtra("session",0)
        if (severity !in quickLevels || !Regex("[0-9a-f-]{36}").matches(id) || !sending.add(id)) return
        claims.execute {
            val result = runCatching<String?> {
                val device = Device.get(this)
                device.checkDevice()
                val snapshot = device.request("android/pager")
                check(session > 0 && device.prefs.getLong("expires",0) == session)
                val pages = JSONObject(device.send(snapshot)).getJSONArray("pages")
                val pending = (0 until pages.length()).any {
                    val row = pages.getJSONObject(it)
                    row.getString("id")==id && row.getString("severity")==severity
                }
                if (!pending) return@runCatching "Page no longer pending"
                val path = "alerts/$id"
                val state = JSONObject(device.send(device.request("$path?limit=1")))
                val alert = state.getJSONObject("alert")
                check(state.getBoolean("assigned") && state.getBoolean("canClaim") &&
                    alert.getString("severity")==severity && alert.isNull("responder") && alert.isNull("recoveredAt"))
                val body = JSONObject().put("action","acknowledge").put("version",alert.getInt("version"))
                val request = device.request(path,"PUT",body.toString().toByteArray())
                check(!worker.isShutdown && request.header("Authorization")==snapshot.header("Authorization"))
                device.send(request)
                null
            }
            runCatching {
                worker.execute {
                    sending.remove(id)
                    val message = result.getOrElse {
                        when (it) {
                            is Expired, is Denied -> "Open Orbitail to reconnect"
                            is java.io.IOException -> "ACK not confirmed. Check connection and retry."
                            else -> "ACK not confirmed. Refreshing page status."
                        }
                    }
                    if (message == null) confirmed(id)
                    else mainExecutor.execute { Toast.makeText(this,message,Toast.LENGTH_SHORT).show() }
                    scheduleSync()
                }
            }
        }
    }
    private fun stopSound() {
        nm.cancel(ALARM)
        ringing = null
        audio.removeCallbacksAndMessages(null)
        mainExecutor.execute {
            vibrator.cancel()
            releasePlayer()
            manager.abandonAudioFocusRequest(focus)
        }
    }
    private fun releasePlayer() {
        player?.release()
        player=null
    }
    private fun canLoop(severity:String):Boolean {
        val channel=nm.getNotificationChannel(soundChannel(nm,severity)) ?: return false
        return nm.areNotificationsEnabled() && channel.importance >= NotificationManager.IMPORTANCE_HIGH &&
            serviceTone(channel) && nm.currentInterruptionFilter != NotificationManager.INTERRUPTION_FILTER_NONE
    }
    // Loop in the mixer. Seeking a short Ogg repeatedly tears down the output on HyperOS.
    private fun startTrack(pcm: ByteArray): AudioTrack {
        val track = AudioTrack.Builder()
            .setAudioAttributes(alarmAttributes)
            .setAudioFormat(AudioFormat.Builder()
                .setSampleRate(48000).setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                .setEncoding(AudioFormat.ENCODING_PCM_16BIT).build())
            .setTransferMode(AudioTrack.MODE_STATIC)
            .setBufferSizeInBytes(pcm.size)
            .build()
        player = track
        check(track.write(pcm, 0, pcm.size) == pcm.size)
        check(track.setLoopPoints(0, pcm.size / 2, -1) == AudioTrack.SUCCESS)
        track.play()
        return track
    }
    // Only a fresh, signed pending page can extend playback past the offline cutoff.
    private fun renewSound(delay: Long = ALARM_TIMEOUT) {
        audio.removeCallbacks(expireSound)
        audio.postDelayed(expireSound, delay)
    }
    private fun loop(id:String?,severity:String) {
        renewSound(if (id == null) 10000L else ALARM_TIMEOUT)
        audio.post(object : Runnable {
            private var lastFrame = -1
            private var checks = 0
            private val pcm by lazy {
                val sound = if (severity == "P1") R.raw.critical_loop else R.raw.high_loop
                resources.openRawResource(sound).use { it.readBytes() }
            }
            override fun run() {
                if (ringing != "$severity:$id" || worker.isShutdown) return
                runCatching {
                    var track = player
                    // HyperOS can silence a progressing track. Reopen at four two-second cycles.
                    if (track == null || track.playState != AudioTrack.PLAYSTATE_PLAYING ||
                        track.playbackHeadPosition == lastFrame || checks >= 8) {
                        releasePlayer()
                        if (canLoop(severity)) {
                            if (track == null) manager.requestAudioFocus(focus)
                            track = startTrack(pcm)
                        } else {
                            track = null
                        }
                        checks = 0
                    }
                    lastFrame = track?.playbackHeadPosition ?: -1
                    checks++
                }.onFailure { releasePlayer() }
                audio.postDelayed(this, 1000L)
            }
        })
    }
    private fun alarm(id:String?, severity:String, session:Long) {
        val test = id == null
        val critical = !test && severity == "P1"
        val tap = if (critical) PendingIntent.getActivity(this, ALARM,
            Intent(this, AlarmActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), Companion.flags)
            else open(this,id)
        val repeat = canLoop(severity)
        val builder = Notification.Builder(this,soundChannel(nm,severity)).setSmallIcon(R.drawable.ic_ops)
            .setContentTitle(when {
                test -> "Pager test"
                id!!.startsWith("drill:") -> "DRILL · Standby rehearsal"
                else -> "$severity · ${if(severity=="P1") "Critical" else "High priority"} incident"
            })
            .setContentText(if(test) "Test only · Stops after 10 seconds" else if (critical) "Tap for full-screen alarm" else "Incident ${id!!.take(8)} · Tap for details")
            .setVisibility(Notification.VISIBILITY_PRIVATE).setCategory(Notification.CATEGORY_ALARM)
            .setContentIntent(tap)
        if (test || !repeat) builder.setTimeoutAfter(if (test) 10000L else ALARM_TIMEOUT)
        if(!test) {
            val mute = PendingIntent.getService(this,id.hashCode(),Intent(this,Pager::class.java)
                .setAction(SILENCE).setIdentifier(id).putExtra("id",id), Companion.flags)
            builder.setOngoing(true)
            if(critical) builder.addAction(Notification.Action.Builder(null,"Open alarm",tap).build())
            else if (severity == "P2") builder.addAction(ackAction(requireNotNull(id),severity,session))
            builder.addAction(Notification.Action.Builder(null,"Silence 1 min",mute).build())
            if(critical && (Build.VERSION.SDK_INT<34 || nm.canUseFullScreenIntent())) {
                builder.setFullScreenIntent(tap,true)
            }
        }
        val notification = builder.build()
        servicePlayback = repeat
        if(!repeat) notification.flags = notification.flags or Notification.FLAG_INSISTENT
        ringing="$severity:$id"
        if(repeat) loop(id,severity)
        val page = criticalPage
        if (critical && repeat && page != null) {
            shown = null
            if ((foreground || Settings.canDrawOverlays(this)) &&
                (Build.VERSION.SDK_INT < 34 || nm.canUseFullScreenIntent())) {
                present(page,notification)
                return
            }
        }
        nm.notify(if(test) SAMPLE else ALARM,notification)
    }
    private fun present(page: CriticalPage, fallback: Notification) {
        audio.post {
            if (criticalPage != page || !running) return@post
            if (nm.getNotificationChannel(soundChannel(nm,"P1")).shouldVibrate()) {
                vibrator.vibrate(VibrationEffect.createWaveform(longArrayOf(0,650,250,650,250,900,2000),0),
                    VibrationAttributes.createForUsage(VibrationAttributes.USAGE_ALARM))
            }
            if (!AlarmActivity.visible) runCatching {
                startActivity(Intent(this,AlarmActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            }
        }
        // Some Android builds silently deny a background launch. Keep the system wake path.
        audio.postDelayed({
            if (criticalPage == page && running && shown != page) nm.notify(ALARM,fallback)
        }, 1500L)
    }
    private fun changed(alertsOnly: Boolean) {
        mainExecutor.execute { if (!worker.isShutdown) onChange?.invoke(alertsOnly) }
    }
    private fun watch(device:Device) {
        if (device.pagerOnly) return
        if(socket!=null) return
        socket = device.live.newWebSocket(device.request("live"), object: WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                mainExecutor.execute {
                    if (!worker.isShutdown && socket === webSocket) liveSocket = webSocket
                }
                wake(webSocket,false)
            }
            override fun onMessage(webSocket: WebSocket, text: String) {
                if (text.startsWith("{")) {
                    val reply = runCatching { JSONObject(text) }.getOrNull() ?: return
                    mainExecutor.execute {
                        if (liveSocket === webSocket) writes.remove(reply.optString("id"))?.invoke(reply)
                    }
                } else when (val scope = text.substringBefore(':')) {
                    "star" -> return
                    "minutes", "notice", "renewal", "move" -> mainExecutor.execute {
                        if (socket === webSocket && foreground) {
                            onWorkspace?.invoke(if (scope == "minutes" || text.startsWith("move:{")) text else scope)
                        }
                    }
                    else -> wake(webSocket,false,text.startsWith("alerts:"))
                }
            }
            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) { wake(webSocket,true) }
            override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
                webSocket.close(1000,null)
                wake(webSocket,true)
            }
            private fun wake(ws: WebSocket, failed:Boolean, alertsOnly:Boolean=false) {
                if (failed) mainExecutor.execute { disconnect(ws) }
                runCatching { worker.execute {
                    if(socket==ws) {
                        if(failed) {
                            socket=null
                            scheduleSync(socketRetry)
                            socketRetry=minOf(30000L,socketRetry*2)
                        } else {
                            socketRetry=1000L
                            changed(alertsOnly)
                            scheduleSync(if (alertsOnly) 0L else 300L)
                        }
                    }
                } }
            }
        })
        if (worker.isShutdown) socket?.cancel()
    }
    private fun sync(test:Boolean=false) {
        val now = System.currentTimeMillis()
        try {
            val device = Device.get(this)
            if(now-checked>=60000 || test) {
                device.checkDevice()
                checked = now
            }
            if(!nm.areNotificationsEnabled()) {
                stopSelf()
                return
            }
            val session = device.prefs.getLong("expires",0)
            val report = runCatching { snapshot(now) }.getOrNull()
            val response = JSONObject(device.send(device.request("android/pager",health=report)))
            if(worker.isShutdown || session != device.prefs.getLong("expires",0)) return
            if (report!=null) {
                previousHealth=report
                reported=now
                completed=""
            }
            response.optJSONObject("command")?.let { command ->
                val id=command.getString("id")
                if (id!=lastCommand) {
                    when (command.getString("action")) {
                        "Recheck" -> { device.checkDevice(); checked=now }
                        "Check update" -> runCatching { AppUpdates.requestCheck(applicationContext) }
                    }
                    lastCommand=id
                }
                completed=id
            }
            enabled = response.getBoolean("enabled")
            lastSync = now
            val pages = response.getJSONArray("pages")
            pendingPages = pages.length() > 0
            // Real incidents always take priority over a standby rehearsal.
            val drill=response.optJSONObject("drill")
            activeDrill=drill?.let { "drill:"+it.getString("id") }
            if (drill!=null && (0 until pages.length()).none {
                    pages.getJSONObject(it).optString("severity") in listOf("P1","P2")
                }) {
                pages.put(drill.put("id",activeDrill).put("severity","P1"))
            }
            val updates = response.getJSONArray("updates")
            if (device.pagerOnly && lastLimitedPages != pages.toString()) {
                lastLimitedPages = pages.toString()
                changed(true)
            }
            val current = mutableSetOf<String>()
            var urgent: String? = null
            var quiet = false
            var deadline: String? = null
            var level = ""
            for(i in 0 until pages.length()+updates.length()){
                val work = i>=pages.length()
                val row = if(work) updates.getJSONObject(i-pages.length()) else pages.getJSONObject(i)
                val id = row.getString("id")
                val severity = row.optString("severity")
                if(!work && (severity=="P1" || severity=="P2")) {
                    if(id==silenced && now<silenceUntil) quiet=true
                    else if(urgent==null) {
                        urgent=id
                        level=severity
                        if(level=="P1") deadline=row.getString("deadline")
                    }
                    if (severity=="P1" || urgent==id) continue
                }
                // Waiting and locally silenced P2 pages get separate, quiet actions.
                current.add(id)
                if(!seen.contains(id)) {
                    val channel = if(work) "work" else if(severity=="P3") "updates" else "quiet"
                    val notification = Notification.Builder(this,channel)
                        .setSmallIcon(R.drawable.ic_ops).setAutoCancel(true)
                        .setVisibility(Notification.VISIBILITY_PRIVATE)
                        .setContentTitle(if(work) "New work update" else "$severity incident · ${id.take(8)}")
                        .setContentIntent(open(this, id, work))
                    if(!work && severity in quickLevels) notification.addAction(ackAction(id,severity,session))
                    nm.notify(id,1,notification.build())
                }
            }
            if (!quiet && !(silenced==activeDrill && now<silenceUntil)) {
                silenced=null
                silenceUntil=0
            }
            // Android can retain notifications across a service process restart.
            if (firstSync) {
                for (posted in nm.activeNotifications) {
                    if (posted.id==1) posted.tag?.let { seen.add(it) }
                    if (posted.id==ALARM && urgent==null) nm.cancel(ALARM)
                }
                firstSync=false
            }
            for(old in seen-current) nm.cancel(old,1)
            seen.clear()
            seen.addAll(current)
            pageId = urgent
            criticalPage = if (urgent != null && deadline != null) CriticalPage(urgent, deadline) else null
            if(urgent==null) {
                if (ringing != null) stopSound()
            }
            else {
                val repeat = canLoop(level)
                if (ringing != "$level:$urgent" || repeat != servicePlayback ||
                    (!repeat && nm.activeNotifications.none { it.id == ALARM })) {
                    nm.cancel(SAMPLE)
                    stopSound()
                    alarm(urgent,level,session)
                } else if (repeat) {
                    renewSound()
                }
            }
            if(test && enabled && urgent==null) {
                tested = now
                alarm(null,"P1",session)
            }
            updateStatus(when {
                !enabled -> "Workspace notifications off"
                urgent?.startsWith("drill:")==true -> "DRILL · Waiting for acknowledgement"
                urgent!=null -> "Incident · Waiting for acknowledgement"
                quiet -> if(silenced?.startsWith("drill:")==true) "DRILL silenced · Tap to acknowledge" else "Silenced · Tap to acknowledge"
                else -> "Connected · Incident alerts active"
            },urgent ?: silenced)
            watch(device)
            registered = registered && device.prefs.getBoolean("registered",false)
            if(!registered) runCatching {
                val messaging=FirebaseMessaging.getInstance()
                messaging.isAutoInitEnabled=true
                val token = Tasks.await(messaging.token,8,TimeUnit.SECONDS)
                if(!worker.isShutdown && device.connected()){
                    val data=JSONObject().put("token",token).toString().toByteArray()
                    device.send(device.request("android/push","PUT",data))
                    device.prefs.edit().putBoolean("registered",true).apply()
                    registered=true
                }
            }
            if (worker.isShutdown) return
            val active = urgent != null || quiet
            retryDelay=15000L
            val interval = if (active) 8000L else 60000L
            scheduleSync(if (quiet) minOf(interval,(silenceUntil-System.currentTimeMillis()).coerceAtLeast(0L)) else interval)
        } catch(e:Exception) {
            if(worker.isShutdown) return
            if(e is Expired || e is Denied || e is Review) {
                nm.notify(104,Notification.Builder(this,"work").setSmallIcon(R.drawable.ic_ops)
                    .setContentTitle("Pager stopped").setContentText("Open Orbitail to reconnect")
                    .setContentIntent(open(this)).setAutoCancel(true).build())
                stopSelf()
            } else {
                scheduleSync(if (pageId!=null || silenced!=null) 15000L else retryDelay)
                retryDelay=minOf(60000L,retryDelay*2)
                updateStatus("Connection lost · Retrying")
            }
        }
    }
    override fun onDestroy() {
        socket?.let { disconnect(it) }
        worker.shutdownNow()
        claims.shutdownNow()
        unregisterReceiver(statusDismissed)
        socket?.cancel()
        stopSound()
        nm.cancel(SAMPLE)
        pageId = null
        criticalPage = null
        activeDrill = null
        pendingPages = false
        silenced = null
        silenceUntil = 0L
        running = false
        enabled = false
        registered = false
        tested = 0L
        lastSync = 0
        super.onDestroy()
    }
}
