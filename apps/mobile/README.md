# Orbitail for Android

The Android launcher, themed icon, splash, sign-in and pager use the permanent Orbitail identity. After authentication the app bar shows the workspace name, logo and company from `/api/me`. Tap the header or open **Settings → About Orbitail** to see the full names, Enterprise edition, developer and installed version. “Licensed to” displays the configured company, not an independent license check. Workspace identity is not persisted on the lock screen or added to alarm notifications.

Keep the existing Android application ID, Firebase registration, signing identity and channel IDs when updating the branding. This allows in-place upgrades and preserves notification channel preferences.

Signed ARM64 sideload, Android 13 or newer. Enable a secure screen lock. Use a locked, verified factory OS with a security patch within the last 12 months and Google-trusted hardware key attestation. RootBeer, build, debugger and signing checks run locally. The server verifies attestation at sign-in. These are independent checks, not Play Integrity certification or a guarantee that all modifications are detectable.

## Build on the signing host

1. Download `google-services.json` for `id.codifiedtech.opscenter` from Firebase project `ops-center-codifiedtech` into `apps/mobile/android/app/`. Run `bash apps/mobile/build-sideload.sh` from the workspace root. `limited.sh` requires a Linux systemd user manager with cgroup v2. It caps the build at 2.5 GiB RAM, no swap and four CPUs. It stops if caps are unavailable and prevents concurrent builds under the same unit name. Direct Flutter commands do not enforce this process-tree cap.
2. Verify `apps/mobile/build/app/outputs/flutter-apk/app-release.apk` with `apksigner verify --print-certs`. The SHA-256 signer must match both `Device.kt` and `apps/api/src/android.ts`. Keep `~/.config/opscenter-signing` private, outside the workspace. Losing the keystore prevents signed updates.
3. Install using `adb -s DEVICE install -r PATH_TO_APK`. On WSL with Windows ADB use `adb.exe` with a Windows-readable path.

Use the signing wrapper for releases. It obfuscates Dart and stores the ARM64 symbols, R8 mapping and APK SHA-256 in a unique private directory under `~/.config/opscenter-signing/`. Retain these together for crash analysis. Match the APK hash before using `flutter symbolize` or R8 Retrace. Never distribute symbols with the APK. Obfuscation makes code harder to read; it does not protect embedded secrets.

The workspace and alarm block screenshots by default and hide non-system overlay windows. Local app data is excluded from Android cloud backup and device transfer. Sign in again on a replacement phone.

For visual review, an authorized ADB host can allow screenshots and screen recording of the foreground workspace. The Android user setting takes effect immediately and persists across updates and reboots. The separate alarm activity and Recents previews stay protected. Delete the setting after review:

```sh
adb shell settings put secure orbitail_allow_screenshots 1
adb shell settings delete secure orbitail_allow_screenshots
```

## Sign in and page

1. Enter your username and password directly in the Flutter app. Android uses a hardware-backed challenge instead of a browser or CAPTCHA. After a restart or 60 seconds away, tap **Unlock workspace** to use strong Android biometrics or the device credential. The welcome screen shows the cached first name when available. Cancelling leaves the workspace locked. Expired sessions require a new login. Debug builds are blocked.
2. Complete **Pager setup** after signing in. The workspace checks notification access, P1/P2 channels, full-screen access, display over other apps, battery optimization and background restrictions. Return from each settings screen to recheck. Some manufacturer settings require one-time manual confirmation because Android cannot read them. **On duty → Manage pager** shows current health, including alarm volume and Do Not Disturb.
3. On HyperOS, go to **Settings → Apps → Manage apps → Orbitail → Other permissions**. Allow **Show on Lock screen**, **Open new windows while running in the background** and **Display pop-up windows**. Enable background autostart where available. The pager starts automatically and attempts to reconnect after reboot or updates. If Android blocks the direct alarm screen, tap the fallback alert. The quiet service notification stays visible.
4. **Acknowledge** and **Acknowledge drill** work in one tap from the P1 alarm, including while locked. Anyone holding the phone can accept the displayed page under the signed-in account. **Unlock for details** opens the protected workspace. **Silence 1 min** only quiets this phone. Tap the in-app reminder or pager notification to acknowledge during silence. An outstanding page rings again after the minute. Five-minute rehearsals say **DRILL**. Local previews are debug-only. Keep independent escalation enabled: power restrictions, Do Not Disturb, offline and force-stop can interrupt delivery.
5. Tap your avatar for **Settings**. **Dark OLED** uses true black behind the workspace. **System** uses the same colors when Android switches to dark mode. Theme and motion preferences stay on this phone. Pager settings open Android’s notification and full-screen controls.

The bundled P1 and P2 sounds are trimmed and filtered loops from [PagerBeeps.wav by snardin42](https://freesound.org/people/snardin42/sounds/72561/), [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The service uses the first two seconds of `ops_critical.ogg` and `ops_high.ogg` decoded as 48 kHz, mono, signed 16-bit little-endian PCM (`critical_loop.pcm` and `high_loop.pcm`). The default alarm follows Android's alarm volume. Android channel sound and importance overrides take precedence.

The pager uses Firebase Cloud Messaging (requires Google Play services), a visible foreground service, WebSocket and signed reads. Android 14 and newer allow individual swipes on ongoing notifications while unlocked. The running pager reposts its current status when Android reports a dismissal. Swiping does not disconnect the pager. Sideloading does not require Play Store distribution.

On **Home** or **Schedule**, tap the floating **+** and choose **Activity** or **Event**. Drag it up or down or across to the other edge. The last row scrolls clear of its default position. Open a saved record to edit it. Activity text drafts can be saved on-device and reopened for the same member, starting day and related record. Submission, evidence upload and incident actions require a connection.

**Home** opens the daily log. Tap the date to jump to an earlier day, or swipe the illustrated week to browse. **All events** searches the full event list. The open task count takes you to your active assignments.

**Schedule** opens in **Month** view. Dots mark your events, primary or backup coverage, and open task deadlines in the workspace time zone. Tap a date to read its agenda, swipe to another month or week, or tap **Today** to return. Switching between **Month** and **Week** keeps the selected date. New events start from that date.

In **Collaborators**, **Participants** or **Engineers**, check or uncheck several names before tapping **Done**. Searching keeps the current selection. Closing the sheet without tapping **Done** discards those changes.

Open a task to see the date range, assignee, effort and checklist progress. If you can edit the task, changing its status or checking an item saves that change immediately. The buttons below the checklist open the discussion, editor and activity log.

**Pager health** shows the last server check, Android alarm volume and Do Not Disturb. Tap the volume meter to open sound settings. Expand either phone settings group to review individual permissions. Groups with missing permissions open automatically.

Under **Alerts**, tap an incident to see its status, elapsed time and timeline. Use **Add note** to record work. For a recovered incident, **Confirm closure** closes the record.

## Daily shortcuts

Long-press the launcher icon for **Log activity**, **New task**, **New event** or **Inbox**. Unlock and pager setup still apply. Search and Inbox are available from every tab. Inbox supports unread messages and mentions. The avatar opens profile, password and signed-in device controls. Changing your password signs out every session, including the pager.

- **Search:** browse your open work, upcoming events, projects, people and the selected day's entries before typing. Use the shortcuts to log work, create a task, plan an event or check activity history. Typing also searches active incidents, activities and discussions. Use **Alerts → History** for recovered incidents.
- **Home:** tap a deadline to open the task, or **History** beside Daily work to browse activity history. Tap image evidence to zoom, or save a copy with Android’s file chooser.
- **Alerts:** filter active or recovered incidents by text, severity, project, responder and claim status. When the queue is clear, check pager status, recent recoveries and current shifts. The volume buttons on the private alarm screen control alarm volume.
- **Tasks:** switch between **Mine** and **Team**, assign work and edit checklists. Tap **Log work** or **Discuss** on your open tasks. **Discussion & files** on saved tasks and events supports comments, `@username` mentions and image or PDF attachments up to 5 MB, subject to workspace permissions and limits.
- **On duty:** check current scheduled availability and the team roster. The shift creator, primary engineer or an administrator can edit handover notes.
- **Schedule:** switch to team or hourly views and filter by project. Tap an hour to start an event. Check for conflicting commitments before saving; warnings reflect the last synchronized schedule.
