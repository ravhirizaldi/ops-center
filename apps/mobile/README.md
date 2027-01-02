# Orbitail for Android

The Android launcher, themed icon, splash, sign-in and pager use the permanent Orbitail identity. After authentication the app bar shows the workspace name, logo and company from `/api/me`. Tap the header or open **Settings → About Orbitail** to see the full names, Enterprise edition, developer and installed version. “Licensed to” displays the configured company, not an independent license check. Workspace identity is not persisted on the lock screen or added to alarm notifications.

Keep the existing Android application ID, Firebase registration, signing identity and channel IDs when updating the branding. This allows in-place upgrades and preserves notification channel preferences.

Signed ARM64 sideload, Android 13 or newer. Enable a secure screen lock. Use a locked, verified factory OS with a security patch within the last 12 months and Google-trusted hardware key attestation. RootBeer, build, debugger and signing checks run locally. The server verifies attestation at sign-in. These are independent checks, not Play Integrity certification or a guarantee that all modifications are detectable.

## Security review and pager health

New sessions last seven days. The one-minute unlock rule, immediate session revocation and earlier exception deadlines still apply. Root findings, custom builds, unlocked or non-stock boot and old patches may request temporary pager-only access when Android can still prove hardware key ownership and the official app identity. The request includes a reason and account verification. Approval never unlocks the full workspace. Failed signer, missing secure lock, debugging, invalid attestation, revocation and unsupported Android versions cannot be approved.

Health reports include app and device versions, model, battery, charging, notification and alarm settings, socket and push registration. The existing pager samples at most once a minute (five minutes on low battery off charger), reporting changes, requested checks and periodic reconciliation. Release builds enable Firebase Crashlytics for Android and report Flutter error types and stacks from both engines without adding account data or exception messages. Preserve the matching private symbol files for obfuscated builds.

## In-app updates (Enterprise sideload)

The first APK containing the updater must be installed manually. Once signed in, unlock the workspace to check for releases. Android schedules network-connected background checks about every six hours; battery restrictions may delay them. **Settings → About Orbitail → Check for updates** bypasses the phone's six-hour metadata cache. Each higher build gets one quiet notification and a workspace banner. Tapping a notice opens release details after unlock; an existing editor or incoming incident takes priority.

Choose **Download update** to fetch the ARM64 APK from GitHub. The download runs separately from the pager. Reopen the sheet to see progress or install a verified download. **Install update** rechecks release availability, SHA-256, package ID, version, signer and pending pager work. Finish any pages or drills first. On first use allow **Install unknown apps → Orbitail** if enterprise policy permits, return and choose **Install update** again. Android asks for confirmation. Cancelling leaves the current installation intact. A new alarm can still arrive while Android owns the installer; cancel in that case.

Package replacement restarts the process, clears the staged APK and requests pager reconnection and push re-registration. Open Orbitail and confirm the pager is connected after installation. If device policy prohibits installs from this source, use the signing-host installation procedure.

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

## Meeting minutes

Open an event and tap **Minutes of Meeting** for a read-only preview. Web edits refresh the matching document without interrupting the pager. Creation, editing, exports and revisions are web-only. Task status, checklist and Inbox read state use signed WebSocket commands. Consecutive task changes and Event or Project date moves update the local view directly. Missing versions trigger a signed workspace read. Alert signals bring the next pager read forward independently.

## Home preview with hot reload

**Focus Stack** is the default Home. The debug layout menu also contains **Orbit Progress** and **Agenda First**. Preview submissions and Inbox read status are simulated in memory until hot restart. Today has personal logs, yesterday includes a ticket and an untimed entry, and two days ago has standby coverage only. Inbox includes sample mentions and Alerts includes a recovered DNS incident. Other server writes are disabled. The four placeholder portraits in `tool/avatars/` are preview-only crops from Unsplash ([1](https://images.unsplash.com/photo-1500648767791-00dcc994a43e), [2](https://images.unsplash.com/photo-1534528741775-53994a69daeb), [3](https://images.unsplash.com/photo-1506794778202-cad84cf45f1d), [4](https://images.unsplash.com/photo-1494790108377-be9c29b29330)).

With Flutter dependencies cached and the device listed by the Android SDK's `adb devices`, run `node apps/mobile/tool/preview.mjs DEVICE` from the repository root. Orbitail Preview (`id.codifiedtech.orbitail_preview`) uses a disposable Android host in `apps/mobile/build/orbitail_preview` and sample data. It has no production account, API or pager. Keep the device connected and save a Dart file in `apps/mobile/lib/` to reload. Restart the command for asset, dependency or initialization changes. Stop the session before a signed build: both use the same limited build unit. Release APKs require a separate build and install.

## Sign in and page

1. Enter your username and password directly in the Flutter app. Android uses a hardware-backed challenge instead of a browser or CAPTCHA. After a restart or 60 seconds away, tap **Unlock workspace** to use strong Android biometrics or the device credential. The welcome screen shows the cached first name when available. Cancelling leaves the workspace locked. Expired sessions require a new login. Debug builds are blocked.
2. Complete **Pager setup** after signing in. The workspace checks notification access, P1/P2 channels, full-screen access, display over other apps, battery optimization and background restrictions. Return from each settings screen to recheck. Some manufacturer settings require one-time manual confirmation because Android cannot read them. The pager status button in the app bar shows current health, including alarm volume and Do Not Disturb.
3. On HyperOS, go to **Settings → Apps → Manage apps → Orbitail → Other permissions**. Allow **Show on Lock screen**, **Open new windows while running in the background** and **Display pop-up windows**. Enable background autostart where available. The pager starts automatically and attempts to reconnect after reboot or updates. If Android blocks the direct alarm screen, tap the fallback alert. The quiet service notification stays visible.

After sign-in and unlock, Orbitail shows a full-screen launch while it loads the workspace. When loading succeeds, Orbi's rocket lifts off with smoke before revealing the completed workspace. A failed load skips the launch and shows the retry state. Reduced motion skips the takeoff.
4. **Acknowledge** and **Acknowledge drill** work in one tap from the P1 alarm, including while locked. Anyone holding the phone can accept the displayed page under the signed-in account. **Unlock for details** opens the protected workspace. **Silence 1 min** only quiets this phone. Tap the in-app reminder or pager notification to acknowledge during silence. An outstanding page rings again after the minute. Five-minute rehearsals say **DRILL**. Local previews are debug-only. Keep independent escalation enabled: power restrictions, Do Not Disturb, offline and force-stop can interrupt delivery.
5. Tap your avatar for **Settings**. **Dark OLED** uses true black behind the workspace. **System** uses the same colors when Android switches to dark mode. Theme and motion preferences stay on this phone. Pager settings open Android’s notification and full-screen controls.

The bundled P1 and P2 sounds are trimmed and filtered loops from [PagerBeeps.wav by snardin42](https://freesound.org/people/snardin42/sounds/72561/), [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The service uses the first two seconds of `ops_critical.ogg` and `ops_high.ogg` decoded as 48 kHz, mono, signed 16-bit little-endian PCM (`critical_loop.pcm` and `high_loop.pcm`). The default alarm follows Android's alarm volume. Android channel sound and importance overrides take precedence.

Expand a **P2, P3 or P4** notification and tap **ACK** to claim just that incident without opening or unlocking Orbitail. The short ID distinguishes simultaneous pages. Anyone with access to the notification action can claim it as the signed-in account. Android lock-screen settings control whether actions are visible. A queued or silenced P2 has its own quiet notification. If ACK fails, check connectivity and retry. Tapping the notification body opens protected details.

The pager uses Firebase Cloud Messaging (requires Google Play services), a visible foreground service, WebSocket and signed reads. While connected, web and Android changes refresh the running pager and unlocked app, including an open incident, Inbox or Discussion. Acknowledgement clears the pending page on other connected phones; the incident remains active until recovery. Reconnect triggers a fresh read. Android 14 and newer allow individual swipes on ongoing notifications while unlocked. The running pager reposts its current status when Android reports a dismissal. Swiping does not disconnect the pager. Sideloading does not require Play Store distribution.

Swipe between **Home**, **Tasks**, **Timeline**, **On duty** and **Alerts** or tap a dock icon. Adjacent docks slide; distant jumps such as Home to Alerts switch directly without crossing intermediate pages. On a distant jump the sky and header morph straight to the destination palette, the old dock pill shrinks while the target blooms, and the incoming page uses a short shared-axis fade. Start on the page outside horizontal controls: the stack, task cards, week strip and member columns keep their own gestures.

Tap **+** beside the dock to create an **Activity**, **Task** or **Event**. The button is hidden on Alerts. Open a saved record to edit it. Activity text drafts can be saved on-device and reopened for the same member, starting day and related record. Submission, evidence upload and incident actions require a connection.

In Activity, use **Camera** or select multiple photos from **Gallery** beside **Save activity**. Swipe the thumbnail row and tap **×** to remove a photo before saving. **Retry upload** sends only the remaining photos. Manage reference URLs on the web; editing on Android keeps existing links.

**Home** shows personal Daily Activity entries, total logged time and report status. Swipe Focus Stack in either direction to cycle through categories, then tap a card for its entries. Built-in categories keep their colors across dates. Custom categories share a slate color. An empty day shows a **Ready when you are** card with Orbi and a **Log activity** shortcut; past dates use **A quiet day.** The journal shows times, titles, context, status, evidence counts and follow-ups. A task, project or ticket is optional. Scheduled events and onsite visits have striped edges and show overlapping photos for multiple participants; their time is only logged through an activity. Swipe the date strip by day or use the arrows to move by week. **All events** searches the full event list. Tasks due and upcoming deadlines appear when relevant.

Tap a **Work log** entry for its time, duration, result and follow-up. **Edit activity** opens the full editor. Tap an event under **Schedule** for dates, participants and discussion. Actions remain at the bottom while you scroll. **Submit day** beside the logged time opens a recap for the selected day. Review the date, time worked, follow-ups and any standby coverage before confirming. A report with standby alone can be submitted. Later changes reopen the report.

Tap Orbi on Focus Stack or a picker for a flip. Pick a calendar day or use the keyboard icon to enter a date. Scroll the 24-hour clock and tap **Done**, use **Now**, or choose **Type time**. End times offer shortcuts from the start time when they fit on the same day.

**Timeline** opens on the compact workspace agenda. Choose **Mine** for your records or **Onsite** for field assignments on the selected date. Tap stacked avatars for the crew list and the card for visit details. In **Workspace**, switch to the hourly grid and tap **Combined** to switch to member columns. Swipe across columns and tap a name to isolate that member. The filter supports multiple members, record types and a project. Tap the calendar icon or pull down to expand the selected week into a month. Tap the rows icon or swipe up to fold it back. Swipe the week by day and use its arrows to move a week. Tap **Today** to return.

**Fit day** shows the first start through the last end of visible activities, events and onsite visits in workspace time. Standby, all-day items and untimed activities sit above the grid. **24 h** shows the full day including timed shifts. Overlaps appear side by side; short entries retain a minimum touch target. Pinch or use the zoom buttons to change the time scale. Find deadlines in **Home** and **Tasks**.

In **Collaborators**, **Participants** or **Engineers**, check or uncheck several names before tapping **Done**. Searching keeps the current selection. Closing the sheet without tapping **Done** discards those changes.

In **Tasks**, switch between **Mine** and **Team**. Scroll the count filters horizontally to reach individual statuses. Expand checklist progress on a card or swipe left for discussion and right to log eligible work.

Open a task to see the date range, assignee, effort and checklist progress. If you can edit the task, changing its status or checking an item saves that change immediately. The buttons below the checklist open the discussion, editor and activity log.

**Discussion** uses themed chat bubbles with your comments on the right and teammates on the left, showing profile photos when available. Type `@` to see other active members immediately; choosing one inserts `@username` so the server sends the mention. Shared files sit in a card above the conversation, with saved attachments and older messages available by scrolling or loading earlier comments.

Returning from another app keeps your open screen, scroll position and draft. After unlock (60 seconds away), Orbitail refreshes silently: workspace data, alerts, pager status, active Discussions and Incidents update in place; offline keeps the last synced view with a small offline banner. Unsaved Activity, Task, Event and Discussion drafts are stored in device secure storage when you leave an editor and restored next time; saving or discarding removes the draft. After a cold restart, Orbitail reopens the last dock tab.

**Pager health** shows the last server check, Android alarm volume and Do Not Disturb. Tap the volume meter to open sound settings. Expand either phone settings group to review individual permissions. Groups with missing permissions open automatically.

Under **Alerts**, tap an incident to see its status, elapsed time and timeline. Use **Add note** to record work. For a recovered incident, **Confirm closure** closes the record.

## Daily shortcuts

Long-press the launcher icon for **Log activity**, **New task**, **New event** or **Inbox**. Unlock and pager setup still apply. Search and Inbox are available from every tab. Inbox supports unread messages and mentions. The avatar opens profile, password and signed-in device controls. Changing your password signs out every session, including the pager.

- **Search:** browse your open work, upcoming events, projects, people and the selected day's entries before typing. Use the shortcuts to log work, create a task or plan an event. Typing also searches active incidents, activities and discussions. Use **Alerts → History** for recovered incidents.
- **Home:** expand **Upcoming & overdue** to open a task. Select a previous day to see its journal, or use the web for full activity history. Tap image evidence to zoom, or save a copy with Android’s file chooser.
- **Inbox:** All, Unread and Mentions stay at the bottom while notifications scroll. Read all stays in the header.
- **Alerts:** filter active or recovered incidents by text, severity, project, responder and claim status. When the queue is clear, check pager status, recent recoveries and current shifts. The volume buttons on the private alarm screen control alarm volume.
- **Tasks:** switch between **Mine** and **Team**, scroll through status filters or tap a progress bar to expand a checklist. Swipe left for **Discuss** or right for **Log work** on your open assignments. Tap the revealed action or use its button directly. **Discussion & files** on saved tasks and events supports comments, `@username` mentions and image or PDF attachments up to 5 MB, subject to workspace permissions and limits.
- **On duty:** **Team onsite** shows the day's stops, grouped by destination and time, with every assigned engineer named on the card. The live count includes only engineers onsite now. Tap a stop for details or **Team availability** for individual schedules. Use **Open event** to view a linked schedule. The shift creator, primary engineer or an administrator can edit handover notes.
- **Timeline:** tap an empty half-hour slot or an hour label to start an event. Check for conflicting commitments before saving; warnings reflect the last synchronized schedule.
