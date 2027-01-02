package id.codifiedtech.opscenter

import android.content.Intent
import android.os.Bundle
import android.view.WindowManager
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import org.json.JSONObject
import kotlin.concurrent.thread

// This engine never registers the workspace channel or exposes private incident data.
class AlarmActivity : FlutterActivity() {
    companion object {
        var visible = false
            private set
    }
    private var shown: Pager.CriticalPage? = null
    private var sending = false
    private val releaseScreen = Runnable {
        window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }
    override fun getDartEntrypointFunctionName() = "alarmMain"

    override fun onCreate(savedInstanceState: Bundle?) {
        volumeControlStream = android.media.AudioManager.STREAM_ALARM
        setShowWhenLocked(true)
        setTurnScreenOn(true)
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        window.setHideOverlayWindows(true)
        super.onCreate(savedInstanceState)
    }

    override fun onDestroy() {
        window.decorView.removeCallbacks(releaseScreen)
        super.onDestroy()
    }

    override fun onStart() {
        super.onStart()
        visible = true
    }
    override fun onStop() {
        visible = false
        super.onStop()
    }

    // The private engine cannot choose an ID or read incident data.
    private fun acknowledge(page: Pager.CriticalPage, result: MethodChannel.Result) {
        sending = true
        thread {
            val sent = runCatching {
                val device = Device.get(this)
                device.checkDevice()
                val drill = page.id.startsWith("drill:")
                val path = if (drill) "drills/${page.id.removePrefix("drill:")}" else "alerts/${page.id}"
                val state = JSONObject(device.send(device.request(if (drill) path else "$path?limit=1")))
                val alert = state.getJSONObject("alert")
                check(state.getBoolean("canClaim") && alert.isNull("responder") && alert.isNull("recoveredAt"))
                check(page == Pager.criticalPage && Pager.running)
                val body = JSONObject().put("action","acknowledge").put("version",alert.getInt("version"))
                device.send(device.request(path,"PUT",body.toString().toByteArray()))
            }.isSuccess
            runCatching {
                val refresh=Intent(this,Pager::class.java).setAction(Pager.REFRESH)
                if (sent) refresh.putExtra("id",page.id)
                startService(refresh)
            }
            runOnUiThread {
                sending = false
                if (!isDestroyed) {
                    result.success(sent)
                    if (sent && (Pager.criticalPage == null || Pager.criticalPage == page)) finishAndRemoveTask()
                }
            }
        }
    }

    override fun configureFlutterEngine(engine: FlutterEngine) {
        if (!BuildConfig.DEBUG) {
            engine.plugins.add(io.flutter.plugins.firebase.core.FlutterFirebaseCorePlugin())
            engine.plugins.add(io.flutter.plugins.firebase.crashlytics.FlutterFirebaseCrashlyticsPlugin())
        }
        MethodChannel(engine.dartExecutor.binaryMessenger, "ops/alarm").setMethodCallHandler { call, result ->
            val page = Pager.criticalPage
            if (page == null || page.id != Pager.pageId || !Pager.running) {
                result.success(null)
                finishAndRemoveTask()
                return@setMethodCallHandler
            }
            when (call.method) {
                "deadline" -> {
                    if (shown != page) {
                        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                        window.decorView.removeCallbacks(releaseScreen)
                        window.decorView.postDelayed(releaseScreen, Pager.ALARM_TIMEOUT)
                    }
                    shown = page
                    Pager.alarmVisible(this,page)
                    result.success(mapOf("deadline" to page.deadline,"drill" to page.id.startsWith("drill:")))
                }
                "acknowledge" -> {
                    if (!sending && shown == page && call.arguments == page.deadline) acknowledge(page,result)
                    else result.success(false)
                }
                "silence", "review" -> {
                    if (shown == page && call.arguments == page.deadline) {
                        if (call.method == "silence") {
                            startService(Intent(this, Pager::class.java).setAction(Pager.SILENCE).putExtra("id", page.id))
                        } else {
                            startActivity(Intent(this, MainActivity::class.java)
                                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK).putExtra("incident", page.id))
                        }
                        finishAndRemoveTask()
                    }
                    result.success(null)
                }
                else -> result.notImplemented()
            }
        }
    }
}
