package id.codifiedtech.opscenter

import android.content.Intent
import android.content.BroadcastReceiver
import android.content.Context
import android.app.NotificationManager
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

class RestorePager : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_BOOT_COMPLETED && intent.action != Intent.ACTION_MY_PACKAGE_REPLACED) return
        val pending = goAsync()
        kotlin.concurrent.thread {
            try {
                if (intent.action == Intent.ACTION_MY_PACKAGE_REPLACED) {
                    AppUpdates.installed(context)
                    Device.get(context).prefs.edit().remove("registered").apply()
                }
                Pager.connect(context.applicationContext)
            } finally { pending.finish() }
        }
    }
}

class Wake : FirebaseMessagingService() {
    override fun onNewToken(token: String) {
        val device = Device.get(this)
        device.prefs.edit().remove("registered").apply()
        if(Pager.running) startService(Intent(this, Pager::class.java).setAction(Pager.REFRESH))
    }

    override fun onMessageReceived(message: RemoteMessage) {
        val device = Device.get(this)
        if(!device.connected() || !getSystemService(NotificationManager::class.java).areNotificationsEnabled()) return
        val action = when(message.data["wake"]) {
            "page" -> Pager.REFRESH
            "test" -> if(BuildConfig.DEBUG) Pager.TEST else return
            else -> return
        }
        val intent = Intent(this,Pager::class.java).setAction(action)
        runCatching {
            if(Pager.running) startService(intent)
            else if(message.priority == RemoteMessage.PRIORITY_HIGH) startForegroundService(intent)
        }
    }
}
