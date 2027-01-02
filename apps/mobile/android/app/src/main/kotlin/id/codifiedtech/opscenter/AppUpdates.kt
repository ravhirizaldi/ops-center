package id.codifiedtech.opscenter

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import androidx.core.content.FileProvider
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequest
import androidx.work.PeriodicWorkRequest
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONObject
import java.io.File
import java.security.MessageDigest
import java.util.concurrent.TimeUnit

class UpdateFiles : FileProvider()

class ReleaseCheck(context: Context, params: WorkerParameters) : Worker(context, params) {
    override fun doWork(): Result {
        return try {
            if (Device.get(applicationContext).connected()) {
                AppUpdates.check(applicationContext, true)
                applicationContext.mainExecutor.execute { AppUpdates.onChecked?.invoke() }
            }
            Result.success()
        } catch (_: Exception) {
            // Leave retries to the next scheduled or foreground check.
            Result.failure()
        }
    }
}

object AppUpdates {
    var onChecked: (() -> Unit)? = null
    private const val CHANNEL = "app_releases"
    private const val NOTICE = 301
    private fun prefs(c: Context) = c.getSharedPreferences(CHANNEL, Context.MODE_PRIVATE)
    private fun directory(c: Context) = File(c.cacheDir, "orbitail-update")
    private fun apk(c: Context, hash: String) = File(directory(c), "$hash.apk")

    fun schedule(c: Context) {
        val job = PeriodicWorkRequest.Builder(ReleaseCheck::class.java, 6, TimeUnit.HOURS)
            .setInitialDelay(6, TimeUnit.HOURS)
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .build()
        WorkManager.getInstance(c).enqueueUniquePeriodicWork(CHANNEL, ExistingPeriodicWorkPolicy.KEEP, job)
    }
    fun requestCheck(c: Context) {
        WorkManager.getInstance(c).enqueue(OneTimeWorkRequest.Builder(ReleaseCheck::class.java).build())
    }

    fun installed(c: Context) {
        c.getSystemService(NotificationManager::class.java).cancel(NOTICE)
        prefs(c).edit().clear().apply()
        directory(c).deleteRecursively()
    }

    private fun announce(c: Context, release: JSONObject?) {
        val manager = c.getSystemService(NotificationManager::class.java)
        if (release == null) return manager.cancel(NOTICE)
        val code = release.getInt("versionCode")
        if (prefs(c).getInt("notified", 0) >= code || !manager.areNotificationsEnabled()) return
        manager.createNotificationChannel(NotificationChannel(CHANNEL, "App updates", NotificationManager.IMPORTANCE_LOW)
            .apply { setSound(null, null); enableVibration(false) })
        if (manager.getNotificationChannel(CHANNEL).importance == NotificationManager.IMPORTANCE_NONE) return
        val open = Intent(c, MainActivity::class.java).setAction("${c.packageName}.update")
        val tap = PendingIntent.getActivity(c, NOTICE, open, PendingIntent.FLAG_IMMUTABLE)
        manager.notify(NOTICE, Notification.Builder(c, CHANNEL)
            .setSmallIcon(R.drawable.ic_ops).setContentTitle("Orbitail ${release.getString("versionName")} available")
            .setContentText("Review changes and update the app.").setContentIntent(tap)
            .setVisibility(Notification.VISIBILITY_PRIVATE).setOnlyAlertOnce(true).setAutoCancel(true).build())
        prefs(c).edit().putInt("notified", code).apply()
    }

    @Synchronized fun check(c: Context, force: Boolean): JSONObject? {
        val device = Device.get(c)
        if (!device.connected()) throw Expired()
        val settings = prefs(c)
        val now = System.currentTimeMillis()
        val cached = settings.getString("latest", null)?.let { JSONObject(it) }
        val fresh = now - settings.getLong("checked", 0) in 0L until TimeUnit.HOURS.toMillis(6)
        val data = if (!force && fresh && cached != null) cached else {
            try {
                val result = JSONObject(device.send(device.request("android/update")))
                if (!result.getBoolean("paused")) {
                    require(result.getString("versionName").matches(Regex("""\d{1,5}\.\d{1,5}\.\d{1,5}""")))
                    require(result.getLong("versionCode") in 1L..2100000000L)
                    require(result.getLong("size") in 1L..134217728L)
                    require(result.getString("sha256").matches(Regex("[0-9a-f]{64}")))
                }
                settings.edit().putLong("checked", now).putString("latest", result.toString()).apply()
                result
            } catch (e: Exception) {
                if (force || cached == null || !device.connected()) throw e
                cached
            }
        }
        val release = data.takeIf { !it.getBoolean("paused") && it.getInt("versionCode") > BuildConfig.VERSION_CODE }
        if (!device.connected()) throw Expired()
        runCatching { announce(c, release) }
        return release?.apply {
            put("downloaded", apk(c, getString("sha256")).length() == getLong("size"))
            put("required", optInt("minimumVersionCode") > BuildConfig.VERSION_CODE)
        }
    }

    private fun current(c: Context, hash: String): JSONObject {
        val release = check(c, true)
        if (release == null || release.getString("sha256") != hash)
            throw Rejected("This release has changed. Check for updates again.")
        return release
    }

    // Dedicated unsigned client: neither the office bearer nor signed headers leave the workspace.
    private val downloads = OkHttpClient.Builder().followRedirects(false)
        .callTimeout(5, TimeUnit.MINUTES).build()

    fun download(c: Context, hash: String, progress: (Int) -> Unit) {
        val release = current(c, hash)
        val version = "${release.getString("versionName")}-${release.getInt("versionCode")}"
        val url = "https://github.com/ravhirizaldi/ops-center/releases/download/android-v$version/Orbitail-$version-arm64.apk"
        val initial = Request.Builder().url(url).build()
        val request = downloads.newCall(initial).execute().use { response ->
            val target = response.header("Location")?.let { initial.url.resolve(it) }
            require(response.isRedirect && target != null && target.isHttps && target.port == 443 &&
                target.host == "release-assets.githubusercontent.com" && target.username.isEmpty() && target.password.isEmpty())
            Request.Builder().url(target).build()
        }
        val size = release.getLong("size")
        val folder = directory(c)
        folder.mkdirs()
        folder.listFiles()?.forEach { it.delete() }
        val temp = File.createTempFile("download-", ".apk", folder)
        try {
            downloads.newCall(request).execute().use { response ->
                require(response.code == 200)
                val body = response.body ?: error("Empty APK")
                require(body.contentLength() == -1L || body.contentLength() == size)
                val input = body.byteStream()
                val buffer = ByteArray(65536)
                var total = 0L
                var last = -1
                temp.outputStream().use { out ->
                    while (true) {
                        val n = input.read(buffer)
                        if (n < 0) break
                        total += n
                        require(total <= size)
                        out.write(buffer, 0, n)
                        val percent = (100 * total / size).toInt()
                        if (percent != last) progress(percent)
                        last = percent
                    }
                }
                require(total == size)
            }
            verify(c, temp, release)
            require(temp.renameTo(apk(c, hash)))
        } finally {
            temp.delete()
        }
    }

    private fun verify(c: Context, file: File, release: JSONObject) {
        val valid = runCatching {
            val digest = MessageDigest.getInstance("SHA-256")
            file.forEachBlock(65536) { bytes, count -> digest.update(bytes, 0, count) }
            fun hex(bytes: ByteArray) = bytes.joinToString("") { "%02x".format(it) }
            require(hex(digest.digest()) == release.getString("sha256"))
            val info = c.packageManager.getPackageArchiveInfo(file.absolutePath,
                PackageManager.PackageInfoFlags.of(PackageManager.GET_SIGNING_CERTIFICATES.toLong()))!!
            val signer = info.signingInfo!!.apkContentsSigners.single().toByteArray()
            info.packageName == c.packageName && info.versionName == release.getString("versionName") &&
                info.longVersionCode == release.getLong("versionCode") && info.longVersionCode > BuildConfig.VERSION_CODE &&
                hex(digest.digest(signer)) == Device.SIGNER
        }.getOrDefault(false)
        if (!valid) {
            file.delete()
            throw Rejected("APK verification failed. Download the update again.")
        }
    }

    fun prepare(c: Context, hash: String): Intent {
        val release = current(c, hash)
        val file = apk(c, hash)
        verify(c, file, release)
        val device = Device.get(c)
        val pager = JSONObject(device.send(device.request("android/pager")))
        if (pager.getJSONArray("pages").length() > 0 || pager.optJSONObject("drill") != null)
            throw Rejected("Finish pending pages and drills before installing.")
        val uri = FileProvider.getUriForFile(c, "${c.packageName}.updates", file)
        return Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive")
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    }
}
