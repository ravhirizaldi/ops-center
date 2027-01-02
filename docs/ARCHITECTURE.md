# Architecture

Orbitail is a single-organization workspace. The React web app and the Flutter/Kotlin Android app use one Hono API on Cloudflare Workers. D1 holds records and access metadata; private file bytes live in R2. The desktop SSH console uses a separate, Access-protected gateway.

```mermaid
flowchart LR
    Web["Web · React and Ant Design"]
    Android["Android · Flutter and Kotlin"]
    Worker["Cloudflare Worker · Hono API and web assets"]
    D1[("D1 · workspace records and audit")]
    R2[("R2 · private files")]
    KV[("KV · caches and job state")]
    Room["Workspace Durable Object · live updates"]
    Gateway["Access-protected SSH gateway"]
    Hosts["Authorized SSH hosts"]

    Web -- "Same-origin HTTPS and terminal WebSocket" --> Worker
    Android -- "Signed HTTPS" --> Worker
    Worker --> D1
    Worker --> R2
    Worker --> KV
    Worker --> Room
    Room -- "Live updates" --> Web
    Room -- "Live updates" --> Android
    Worker -- "Signed prepare and terminal proxy" --> Gateway
    Gateway -- "SSH" --> Hosts
```

| Code                                           | Responsibility                                                            |
| ---------------------------------------------- | ------------------------------------------------------------------------- |
| [`apps/web`](../apps/web/)                     | Workspace UI, activity reports, document previews and desktop SSH console |
| [`apps/api`](../apps/api/)                     | Sessions, authorization, versioned writes, file access and scheduled jobs |
| [`apps/mobile`](../apps/mobile/)               | Android field workflow, device enrollment, pager and signed updates       |
| [`packages/shared`](../packages/shared/)       | Zod contracts and business rules shared by the web app and Worker         |
| [`deploy/ssh-gateway`](../deploy/ssh-gateway/) | SSH connections, host-key checks and terminal lifecycle                   |

## Workspace workflows

Below 700px, shared pickers use bottom sheets. Parent drawers disable push so nested choices leave the editor in place. Record details use up to four visible navigation buttons, with extra sections in More. Project links, including desktop view URLs, use mobile cards and a chronological agenda. Both timelines use `timelineEntries.ts` for contract periods, related tasks, milestones and events in workspace time.

`AssignmentPicker` expands Directory teams into active user IDs in the editor. The Worker validates new assignments and stores the same project members, task collaborators and event participants as individual selection. The first task selection is the primary assignee for reminders; `people()` includes collaborators in queues and workload counts.

`Collection.tsx` shares project cards, task status choices, priorities and deadlines across the work queues. `AgendaItem` formats event intervals in workspace time for both the phone agenda and the desktop dashboard. Personal dashboard events and onsite assignments share a chronological queue. The activity detail and day confirmation share their content across modal, sheet and popover layouts.

`/tasks` carries the Mine/Team scope; `/mine` redirects to the personal queue by default. Project schedule links resolve to the shared Calendar with the project filter. The timeline uses the workspace date for its initial position and Today button, extending Frappe's date range when the visible records lie outside today.

`/directory?tab=users|teams|clients|upstreams` keeps the toolbar mounted. Tab selection uses the workspace snapshot for immediate display, fetches the selected collection by member and tab, and sorts by name before pagination. Legacy list paths redirect; record detail paths still resolve directly. The Teams tab is for administrators.

Company saves accept JSON or multipart `data` and `logo`. The Worker validates the 384 × 384 PNG, stages it in private R2, then batches attachment metadata with the versioned write and audit. `POST /api/clients/:id/promote` takes the client version and atomically creates an upstream, links the client and logs both changes. Only administrators can write companies or promote.

Meeting descriptions and locations are split into text and recognized room links in the editor and by shared record parsing. Zoom scheduling hints apply only on extraction, so subsequent picker edits survive saving. The Worker validates the provider and HTTPS destination before saving. The client renders provider logos locally and only contacts a provider when someone follows Join. New schedule audit snapshots use provider names in place of room URLs and redact recognized passcode fields and signed query parameters.

`documentAccess.ts` resolves permanent and time-limited project document rights for listings, reads and mutations. The gallery redacts restricted titles and descriptions before returning results. A temporary grant permits only the current authenticated preview transfer, never the GET download, thumbnail or history routes. The client uses the server clock, live invalidations and a periodic refresh while open. Request decisions are guarded in D1 and batched with private audit records and inbox notifications, which use the existing subscription push queue.

Project uploads compare the browser-supplied modification time against an active same-name attachment in that project. A single newer match uses the version-guarded replacement batch; the original upload permission check applies. New document inserts check again for concurrent same-name uploads in the write statement.

Project and service files are upload-only. The document write batch saves the previous snapshot alongside the guarded update and audit entry. Authenticated `GET /api/files/:key/versions` lists previous snapshots without storage keys. A revision suffix selects the download or transfer; `PUT /api/files/:key/versions/:revision/restore` checks project edit access, archive state and the current attachment version. Deleted attachments cannot expose their revisions. The storage report counts distinct retained objects, not duplicate metadata snapshots.

Delivery projects and recurring services share project permissions, tasks and document infrastructure. Starting maintenance creates a separate service linked to a completed project with the same client. Ordinary edits cannot change the delivery model. Administrator-only `PUT /api/projects/:id/move` corrects the classification of an unlinked, non-archived record with a version guard, audit entry and team notification. Service terms remain dormant on delivery projects. Service reads derive `usedMinutes` from completed chargeable activity in the current inclusive contract period using the project/date index.

The daily schedule is derived from active events and `people(event)` in workspace time. Onsite dispatchers are excluded when a visit has assigned engineers. Overlap markers compare intervals per participant with exclusive end times. A schedule contributes no hours by itself. After the event starts, participants can confirm actual work or link an existing log for each overlapping local date. New links and date changes validate membership, event state, timing and the supplied event version. Task and event views query the same Daily rows; neither link closes a task. Minutes use the same versioned schedule write, audit and mention delivery as event edits.

The pinned `frappe-gantt` ESM patch accepts an abort signal for the document mouseup listener. `Gantt.tsx` aborts it on unmount and chart rebuild. When updating the package, verify that navigating away from Timeline releases the old SVG tree.

### Engineering Labs

The lazy desktop SSH console uses xterm.js and same-origin `/api/ssh` requests. A fresh password check issues a session-bound 15-minute grant for edits and new connections. The Worker resolves the owner's route, applies sharing to the final host, and sends the credentials only in a signed server-to-server HTTPS prepare request. A shared destination delegates transit, not interactive access to the intermediate hops. A version-bound one-use ticket expires after 30 seconds; the browser has only the nonce and cannot select another destination in terminal frames. The gateway checks the AVIOR Access service identity and a separate request MAC, resolves public IPv4 addresses before dialing and checks every host key before authentication. The owner confirms new keys in a separate versioned write. Browser frames carry terminal I/O, resize events and status only.

The lazy console stays mounted across desktop navigation. Session storage retains only tab IDs, host IDs, start times and recording choices. Reattachment revalidates the session-bound route, replaces the old socket and replays only missing bytes from a RAM window of up to 512 KiB / 4,096 frames. Acknowledgements follow xterm processing; background tabs acknowledge less often. WebGL is active-tab only with a DOM fallback. A five-minute focus lock blocks gateway input and output until a fresh password grant permits reattachment. Detach expires after five minutes regardless of focus lock. SSH probes and WebSocket heartbeats never reset idle time.

An isolated `Workspace` Durable Object per nonce rechecks the browser session, live access and all route/credential versions every 55 seconds, including during detach. Revocation requests immediate closure at that check. The gateway fails closed after two minutes without renewal, at the idle limit (default 15 minutes) or at the lifetime limit (default two hours). Explicit tab close and logout use signed gateway requests. Only random directory invalidations are broadcast through the workspace socket.

Optional recording captures live output only in the browser. It skips replay, detached output and keyboard frames. Segments flush every five minutes, at the size limit or on stop; unload delivery is best effort. The Worker accepts ordered output events, encrypts them and stores them separately from attachments. Log reads require an unlocked session and owner or explicit workspace visibility, independent of role or project. A reviewed transcript uses the existing destination upload and file-access checks.

The lazy `/labs` route loads a member's library from paginated `GET /api/labs` separately from the workspace snapshot. Calculator inputs and cookbook commands share the validation contracts in `packages/shared/src/labs.ts`. Estimates, scenario comparison, exports and parameter substitution run in the browser. Commands are copy-only. `/labs/items/:id` resolves only within the authorized library.

The library, favorite selection and opt-in workspace search (`labs=1`) use the same access rule: authors can read their own work, and active entries may be shared with one active Directory team or all authenticated members. Search only returns title and platform or tool metadata for active items. `POST /api/labs` and `PUT /api/labs/:id` validate the audience and batch the entry, prior revision, links and private audit metadata. `GET /api/labs/:id/history` is author-only. `GET` and `PUT /api/labs/stars` are personal and do not trigger workspace broadcasts.

### Team work

Onsite assignments create one task per local day (exclusive end) in the assignment write batch. Changes preserve tasks with recorded work or progress. Assignees and collaborators receive individual confirmation invitations, independent of the creator. Service cards count active task records overlapping the month or having a log that month, plus a separate count of unlinked daily entries. Calendar grouping prefers a visible event over a task; activity-only views retain individual times.

### Android field app

Enrollment binds the first attested key to the account. Later sign-ins prove possession over the fresh challenge, security profile and newly attested session key. Reviewable findings never authorize a full session. Approved exceptions require fresh sign-in, matching findings and an unexpired grant. Restricted sessions use FCM and fallback paging without a workspace socket. Only the pager snapshot, assigned page verification and ACK, assigned drills, registration, update checks and logout are available. Health changes ride the signed pager GET; no second heartbeat, socket or wake lock. Health signals are client reports, not independent delivery receipts.

`apps/mobile` uses Flutter for sign-in and the five work views, and Kotlin for device checks, Android Keystore, signed HTTPS and a foreground pager. `/api/android/challenge` issues a single-use 120-second challenge. `/api/android/login` verifies Google-rooted key attestation, revocation status, app signing digest, boot state, OS age and key possession before running the existing rate-limited password checks. Browser login still requires Turnstile in production. Requests sign the session digest, time, method, path including query, and body digest. Signing keys and session tokens do not enter Dart or the workspace projection. Android BiometricPrompt protects the interactive UI while the pager retains signed access in the background.

The pager starts automatically with a valid device session and notification permission, independent of the workspace task. Boot completion, package replacement, foreground resume and high-priority Firebase messages can restore it. Sign-out stops the service. For a signed P1 page, the foreground app or a device with display-over-apps access can launch the private alarm activity directly. A full-screen notification is the fallback if the alarm does not appear. Default channels request transient alarm focus and loop one two-second PCM buffer. Only while ringing, the service checks playback progress each second. It releases and replaces the track after four cycles or a stall because HyperOS can report progress during audible silence. Confirmed pending reads renew the 90-second offline cutoff. Customized channels retain system playback.

Android launcher shortcuts pass only an action name. Flutter consumes it after session verification, workspace unlock, pager setup and initial data load. Work notifications open the inbox; incoming P1 pages take priority. Task, event and handover edits use existing versioned records. Search combines the workspace snapshot with authorized server matches. Android's document picker grants access to individual files; signed image previews stay in memory and explicit saves stream to a chosen destination.

Signed `/api/android/update` reads return validated GitHub Latest metadata and the deployment's KV policy. WorkManager checks metadata only. An isolated Kotlin executor downloads a user-selected build using a separate client without workspace credentials, restricted to the repository's ARM64 release and GitHub asset host. Only a verified higher build with the pinned signer can reach the Android installer via a read-only FileProvider grant. A fresh signed pager read and foreground checks precede handoff. Flutter never gets an arbitrary URL, installer intent or APK path.

The private lock-screen activity exposes urgency, drill status, deadline, temporary silence and acknowledgement. A tap can acknowledge the currently displayed P1 page without unlocking. Kotlin verifies the current device, page and server version, then sends the signed request. The private Flutter engine cannot choose an ID or access incident data. External launch intents cannot acknowledge a page. Silence preserves the pending page for manual acknowledgement.

Each P2–P4 notification has a separate immutable ACK intent targeting the non-exported pager service. Queued and silenced P2s have quiet notifications while only the highest-priority eligible page rings. The service verifies the device, session, current routing, severity, assignment and claimability, then sends the existing signed, versioned alert update. Concurrent taps for one ID are deduplicated. ACK requests run outside the alarm worker. A failed write cannot stop the alarm; a confirmed ACK or signed pager reconciliation removes the pending notification.

After sign-in and on resume, the workspace checks Android notification channels, full-screen and display-over-apps permissions, background restrictions and battery exemption. OEM-only controls use a local, one-time manual review. Authentication still gates workspace details; permission changes do not sign out the device or erase edits.

The running pager keeps a signed `/api/live` connection to the same room as the web client, including between incidents. Connection, reconnection and invalidation trigger signed reads. Only an alerts-only flag crosses the foreground method channel. Unlocked Flutter views coalesce bursts, reread alerts and unread counts first, and use `/api/workspace` for general changes. FCM carries only a wake signal, never incident content. The pager verifies state at `/api/android/pager` on wake and schedules a fallback read after 60 seconds idle or 8 seconds during a P1, P2 or drill, including local silence. Flutter UI timers pause in the background. The alarm releases its screen hold after 90 seconds per displayed page even if connectivity fails. Only unclaimed, unrecovered, unmuted incidents routed to this member on active projects are eligible. A local silence does not claim an incident. The service depends on connectivity, Android power policies, notification permissions and the session lifetime.

`/api/drills` lets administrators page one engineer with a registered Android session. An active rehearsal is returned separately in that engineer’s signed pager snapshot. The lock screen identifies the drill without exposing private details. Only the assigned engineer’s signed Android session can acknowledge; administrators can cancel. Neither action creates a monitoring incident or sends an escalation.

### Alert Center

Scheduled checks, monitor hooks, incident actions and drills broadcast an `alerts:` prefix plus a random ID, without incident data. Android schedules an immediate signed pager read. Web groups local HTTP confirmations and socket signals over 100 ms and refreshes alert, drill, search, project count and inbox queries. Reconnection still refreshes the full workspace. The shell fetches only `GET /api/notifications?view=count` for the unread badge; the inbox fetches the actual messages when opened.

The later of the integration and project mute expiries suppresses paging, retries and active badges. Monitoring, recovery, timeline updates and edits to existing Telegram messages continue. Both counters use the same SQL predicate. The email editor stores Tiptap Markdown with the existing `!md` marker. Preview and delivery use the same allowlisted renderer, substituting event data as text. The queue snapshots HTML and plain text together for retries.

The lazy `/alerts` queue and `/projects/:id?tab=alerts` use the same paginated `GET /api/alerts` filters, `/api/alerts/:id` timeline and versioned actions. Alerts, history, the active incident count (`view=count`) and claims are workspace-wide. Project membership controls notes and closure. Owners and administrators manage `/api/projects/:project/alerts` and its `/sources` integrations; only administrators change group IDs and `/api/alerts/contacts`. The central Integrations view links to the scoped settings. Only an opaque invalidation is broadcast.

The three bounded machine POSTs under `/api/hooks` use their own credentials instead of a browser session and `X-Ops`. `alerts.ts` authenticates the source, correlates the sensor, batches the timeline, private audit and initial routing, and retries conflicting monitor updates. Acknowledgement in the app and Telegram uses one guarded write. Telegram additionally checks the webhook secret, linked sender, current group and bot message ID. Shared messages contain a short reference, severity, timing, routing or acknowledgement and an authenticated link, never the sensor payload.

The same minute tick claims up to 20 due HTTP checks, oldest first, in groups of five concurrent GETs. Only administrators can add, pause or resume these sources. `httpCheck.ts` validates the domain and default port at every hop, follows up to five HTTP(S) redirects under one eight-second timeout, and discards bodies. It uses public Worker fetch with `global_fetch_strictly_public` so same-zone checks also traverse the public route. Cloudflare blocks private DNS targets on deployed Workers; local tests mock outbound calls.

HTTP checks commit the result and pending samples or incident writes together under a version and lease guard. Consecutive non-200 responses and request errors confirm P1/P2/P3/P4 at 1/2/3/3 samples. Confirmation uses the first failure for the response clock and the current time for routing. Identical ongoing failures increment the count without flooding the timeline. A 200 recovers immediately. For P2–P4 only, another confirmed run starting within 15 minutes of the original opening can reactivate the latest recovered, unclosed incident. It retains routing, ACK and SLA, records the return and reuses notifications without duplicating the first page. The usual live invalidation makes connected pagers reconcile eligible IDs. Webhooks bypass confirmation and grouping.

Routing uses workspace hours, active project standby and the latest starting matching shift. A minute tick takes up to 40 due alerts; escalation times round down to a minute and do not move the original deadline. Maintenance holds paging, not the clock. At expiry the Worker checks whether recovery has arrived; it does not poll the monitoring server. `alertDelivery.ts` claims Telegram updates and email for two minutes and retries pending work. Provider acceptance cannot prove acknowledgement. Delivery already in flight may finish after recovery, and a crash after Telegram accepts a send but before its ID is saved may duplicate that message.

The Worker and preview use the same allowlisted email substitutions. At each routing stage, the Worker snapshots subject and plain-text body in the mail queue. Dispatch rechecks access, contact details and notification preferences. Worker secrets select SMTP (implicit TLS on 465) or Resend for the workspace. Project configuration exposes only the transport name. Resend uses the queue ID as an idempotency key; SMTP retries can duplicate delivery if confirmation is lost.

### Renewal Tracker

`GET /api/renewals?view=count` counts non-deleted renewals expiring from the workspace's current date through day 30 inclusive, excluding cancelled and archived records. The navigation badge refreshes on workspace changes and local date rollover. The tracker separates expired items from the upcoming queue.

The lazy `/renewals` route aggregates paged `GET /api/renewals` results for dashboard, filtering, CSV and calendar. `POST /api/renewals` creates a record. `GET /api/renewals/:id` includes periods and private documents. PUT and DELETE use the observed version, as do POST `/:id/renew` and multipart POST `/:id/files` under the same prefix. Reads and removals use `/api/files/:key`. The Worker checks the existing PIC or administrator before mutation. Shared date rules calculate expiry independently of workflow.

The scheduler processes 25 eligible records per transaction, inserting unique events, audit entries and active-member inbox rows together. Restarting after an interrupted batch skips committed events. Workspace uses the existing VAPID keys and subscriptions to claim up to 24 renewal deliveries at a time, with six concurrent requests. Each notification has its own topic and `/renewals/:id` destination. HTTP success records provider acceptance; it cannot establish that a person saw the alert. A failed claim becomes eligible again after two minutes. A crash between provider acceptance and D1 acknowledgement can cause a retry.

### Notification flow before Renewal Tracker

Authenticated writes batch recipient rows in `notifications` with their records and audit logs. Hourly jobs insert reminders directly using unique `dedup` values. The inbox reads by signed-in user; Workspace broadcasts invalidate React Query caches. Migration 0008 sets each session subscription’s single `pending` slot to the latest notification. Workspace claims unread work, signs with its existing VAPID pair, retries failures and removes gone endpoints. The service worker opens the inbox. This coalescing works for generic alerts but cannot preserve multiple actionable renewal links for one device.

`PushGate` requires browser notification permission, a local Web Push subscription and session registration before opening the workspace below 700px and on phones in landscape. With permission already granted, the gate reconnects the browser subscription to the new session at sign-in and rechecks it when returning to the app. This is a client-side requirement; server authorization is session-based. Desktop prompts are dismissible. Only an explicit user action requests permission. `/api/push` manages the signed-in browser's subscription. D1 queues pushes with the notification insert. The Worker claims unread alerts for active sessions after writes and on the hourly job, sends encrypted VAPID-authenticated alerts to approved push hosts, and removes expired endpoints. The service worker opens `/notifications` through the SPA router or a new window and does not cache authenticated pages or API responses.

## Request flow

In production, the Worker routes `/api` and `/api/*` to Hono and serves the SPA through the `ASSETS` binding. HTML receives a fresh CSP nonce for Cloudflare JavaScript Detections and is never cached. Existing hashed `/assets/*` files are immutable; missing chunks return a non-cacheable 404. In [local development](DEVELOPMENT.md), Vite serves the SPA and proxies `/api` to Wrangler.

```mermaid
sequenceDiagram
    participant Client as Editing session
    participant API as Worker API
    participant DB as D1
    participant Room as Workspace room
    participant Peers as Other sessions

    Client->>API: Submit task edit with observed version
    API->>DB: Load existing task and check access
    alt Unauthorized or stale version
        API-->>Client: Authorization error or conflict
    else Authorized with current version
        API->>DB: Commit edit, children, notifications and audit together
        API-->>Client: Return updated record
        API-->>Room: Publish change
        Room-->>Peers: Reconcile affected data
    end
```

- `reports.ts` handles `GET /api/day-reports?date=YYYY-MM-DD` and signed `POST` actions (`member`, `version`, `action`: `submit` or `review`). It joins active members with sign-offs, tests absence across configured working hours, and merges overlapping primary coverage clipped to workspace midnight. The hourly timer examines the most recently due date. A follow-up task can carry `followUpOf` (activity ID and version); the task, activity link and sign-off invalidation are atomic.
- The `IMAGES` binding decodes each new image and writes a still WebP thumbnail up to 384 × 384 in private R2. Wrangler's offline Images emulator uses Sharp. Authenticated `GET /api/files/:key?thumbnail=1` resolves through live attachment metadata, with fallback to the original for older uploads. Full previews and downloads use the original.

- `apps/api/src/index.ts` applies the origin and Fetch Metadata policy to reads and writes. Mutations require `X-Ops: 1` and WebSocket upgrades require a matching Origin. Cloudflare rate bindings cap bursts before D1, then apply member and action budgets. Authentication precedes parsing private uploads. API errors, JSON and file responses share a no-store, same-origin, sandboxed response policy; only image previews are served inline. Workers Static Assets reads the separate SPA policy from `apps/web/public/_headers`.
- `auth.ts` verifies production sign-ins with Turnstile Siteverify (action `login`, exact hostname) before charging atomic D1 counters by IP, normalized username and pair. Password changes and administrator resets have separate actor counters. Passwords use PBKDF2-SHA256 (600,000 iterations, random salt). Where the hosted runtime rejects that iteration count, `@noble/hashes` implements the same derivation as Node crypto. Session tokens are 256 random bits; D1 retains only a SHA-256 digest. Session creation and its audit record commit together only if the account is still active and unchanged. Cookies are HttpOnly, SameSite Strict, path `/`, and `__Host-` Secure on HTTPS. Plain HTTP is limited to loopback.
- `core.ts` reads `app_settings` using Drizzle. No business settings or permissions are cached in KV. Settings validate on read and write. Invalid or missing rows fall back per key. Changes use compare-and-set plus history.
- `records.ts` manages operational writes. Normalized relations use `json_each` and indexed subqueries. Shared permission checks run on the server using the persisted record before applying edits. SQL identifiers come only from predefined schemas and maps. All operational metadata, child records, notifications and audit entries for an edit commit together via `D1Database.batch`.
- `collaboration.ts` serves paginated audit/activity, comments, notifications and authenticated files. R2 holds private bytes keyed by UUID. D1 metadata controls access. Task files, daily evidence and project documents share file validation. Avatars accept JPEG and PNG. Soft removal revokes application access immediately.
- `branding.ts` projects only the app name and active branding PNG for sign-in, HTML metadata, `/manifest.webmanifest` and device icons. `/api/brand/icon.png` ignores request IDs and resolves only the configured, non-deleted branding upload. Normal file routes remain authenticated.
- `reports.ts` serves administrator-only `GET /api/system`. One D1 batch counts valid sessions and their distinct active users, groups undeleted attachment sizes by purpose and aggregates 30 workspace days of audit events. Only aggregate counts and sizes leave the Worker. Sign-in metrics count logged outcomes, excluding requests rejected before password verification. `GET /api/activity?audit=true&date=YYYY-MM-DD` uses the same local midnight boundaries for drill-down.
- `daily.ts` handles `GET /api/daily` (inclusive `from`, `to`, `member`, `project`, `task`, `limit`, `before` cursor), `POST /api/daily`, and versioned `PUT` or `DELETE /api/daily/:id`. Only the authenticated reporter and administrators can modify existing work or attach evidence (`POST /api/daily/:id/files`). All active users may read. A supplied task status requires independent task authorization and version; the task update, assignment notifications and both histories commit with the activity. Evidence uploads follow the save, so a retry needs only the remaining files.
- The web application fetches daily records separately by scope, resolves directory/project/task references and uses `summarize` for both dashboards and lazy client-side exports. ExcelJS and pdfmake run only on export. Company branding uses a dedicated cropped PNG attachment staged in R2 during the administrator's multipart settings save.
- `documents.ts` extends project attachments. `GET /api/projects/:id/files` supports `q`, `category`, `page` and `limit`. `POST` to the same URL takes one multipart `file` plus metadata. The browser sends a request per file with upload progress. `PUT /api/files/:key` updates metadata; `PUT /api/files/:key/content` replaces the bytes. Both require the observed version. New content is written under a fresh R2 key before the D1 batch atomically changes the pointer and records activity. A stale write cannot overwrite the live object. Soft deletion uses the existing authenticated `DELETE /api/files/:key`.
- `Preview.tsx` uses an authenticated `POST /api/files/:key/transfer` with `X-Ops: 1` and `{}` for PDF and Office. R2 streams as bounded JSON-line base64 packets (`application/vnd.ops.transfer`); the viewer verifies the decoded length. No attachment header or raw PDF signature is sent when viewing. This reduces download-manager interception but cannot control installed extensions. Explicit downloads retain the authenticated GET. PDF.js uses a local worker. Lazy `@silurus/ooxml` renderers use same-origin WebAssembly and canvas with links disabled. The legacy Office add-on handles supported binary documents. Modern Office packages are limited to 3,000 entries and 64 MiB expanded, with a text/table fallback via fflate. No hosted viewer or source HTML is used. CSV uses Papa Parse.
- `jobs.ts` handles expiry, deduplicated deadline and contract notices and orphan reconciliation. KV is a disposable R2 listing cursor. A missing cursor simply restarts the scan. The scan processes up to 200 objects per invocation and skips very new objects. There is no distributed transaction between D1 and R2. If metadata insertion fails, a later pass removes the unreferenced object. Notifications are small enough to insert synchronously; no queue or separate service is required.

## Collaboration

Core record links open a local preview stack in the workspace shell. Closing a related record returns to the previous preview; Open full page enters the routable detail view. Explicit tab links and direct URLs still address full pages.

Weekly and monthly activity reports use `reportTrend` for both the dashboard and PDF. Daily buckets run Monday through Sunday. Monthly buckets begin on the first of the month and each subsequent Monday. Exports use the filtered activities and current workspace branding. PDF and Excel generators load only on demand.

All authenticated members can read operational information. Task creators, primary assignees, collaborators and the parent project's owner can edit tasks. Project owners and assigned members maintain the project and its milestones. Organizers manage and may cancel their existing events, members manage their availability, and creators or primary responders maintain standby records. Administrators control archive, restore, other cancellations, account management, global settings and private logs. Scheduled visits derive the client from the project and store the destination separately in `location`. Any active member can comment. Uploads require edit rights; authors may remove their own files while authorized, and administrators may remove any.

For core records, Delete requires both existing edit rights and original authorship. Reassignment does not transfer authorship. The Worker archives the stored version, ignoring simultaneous edits and retaining associations. Administrators can still archive other non-user records. Only the creating administrator can delete an account, never their own. Restoring an account leaves login disabled until separately enabled. An account without attributable creation history can be deactivated but not deleted.

One hibernating Durable Object represents the single team room. The authenticated upgrade binds a server-only session hash and member tag to the socket. For every `move`, `minutes`, `notice` or `star` command the private dispatcher reloads the session, active member and configuration and applies the write budget. A move accepts the observed version and task status, checklist, dates or renewal status; the existing handlers enforce ownership, validation, audit and notifications. Android signs the exact request body, method and route with the device key before sending over the pager socket. The dispatcher verifies the signature and rejects replays just as for signed HTTP. Explicit forms, uploads and pager ACK retain their normal HTTP paths. Do not send credentials, attachment contents or record payloads in broadcasts.

Each command has a random correlation ID. Only the caller gets its acknowledgement. Task quick edits and date moves return a `moveDelta` and publish it under `move:` to other active sessions after a single recipient check. The projection contains kind, ID, version, dates and, where relevant, status, all-day flag and checklist booleans. Checklist labels and order can change only through the full form. Web and Android apply consecutive versions directly, ignore older ones and reconcile missing versions, incompatible snapshots and in-flight reads. Android does not keep a milestone list. Opaque `move:` invalidations remain a fallback for older clients.

`minutes:<event>:<version>` refreshes the matching document after a socket write and its index on creation. `renewal:` refreshes renewals, and `alerts:` retains separate pager handling. The sender's member tag restricts `notice:` and `star:` to their other sessions. Connection loss never silently retries a possibly committed command. TanStack Query refreshes on reconnect, drops duplicate IDs and polls every 90 seconds as a fallback. Board cards move immediately and roll back on failure without overwriting newer versions. Private device drafts and unsubmitted comments stay private.

`/schedules/:id/minutes` opens the shared document preview. Project, Task and Client references use the event identity, not separate document copies. Android has a live read-only preview from Event; the server rejects native minutes edits. In the web editor a 650 ms pause sends the next draft; edits typed while saving remain pending. Remote changes to untouched fields are reflected immediately. A conflicting section stops autosave and offers a local copy instead of overwriting the other contributor. Finalized snapshots are immutable; a new revision starts from the preceding snapshot.

## Client and scale

React Router query parameters in `navigation.ts` represent tabs, view selections, filters, sort order, calendar dates, record drawers and document preview controls. URL selections are resolved against authenticated data. Zustand retains local appearance preferences. Lazy TipTap editors preserve plain text and store explicitly formatted content as Markdown prefixed with `!md` and a newline. Read views allow only text formatting elements; reports use text. Comment mentions serialize as `@username` for the existing notification path.

`apps/web/src/store.ts` coordinates the session, queries, live updates and Zustand preferences. The initial workspace snapshot batches the first 250 rows per operational type, then follows additional pages as needed. This intentionally keeps a complete operational working set in the browser for immediate cross-record filtering, progress and board interactions at this team's scale. Historical activity, comments, files and notifications are separately paged. For large multi-year workloads, move dashboard aggregates and additional filters to D1 and fetch calendar windows by date before expanding usage.

Calendar controls use workspace wall time mapped to FullCalendar's UTC display axis. Persisted instants are UTC. Project and task dates are date-only. The calendar joins the operational snapshot with activities in the visible date range. The `agenda` date opens a summary of the filtered events. Onsite duty reads the same scheduled visits plus existing onsite availability. Office assumptions are derived, never written. Pages use window scrolling with sticky navigation and actions, except Calendar, where only the grid or agenda scrolls vertically. Wide tables, timeline and document viewers retain their own viewports.

`WorkOverview` presents project delivery and task execution from the existing workspace and activity queries. `FileDrop` is the shared file picker and drop target for project documents, task files, evidence, avatars and logos. Each workflow retains its own save behavior. `Preview` uses a shared responsive dialog for private files, with the spreadsheet renderer sized to its viewport.
