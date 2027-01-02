# D1 data model

See the [architecture overview](ARCHITECTURE.md) for how D1, R2 and the Worker fit together.

The Drizzle schema lives in `apps/api/src/db/schema.ts`. SQL migrations and Drizzle snapshots are committed under `migrations/`. Generate with `pnpm db:generate`, inspect, then apply locally with `pnpm db:migrate:local`. Use `pnpm --filter api exec drizzle-kit generate --custom --name <name>` for SQLite-specific invariants. Test from both empty and previously migrated databases before an authorized remote migration.

## Relations

- `0044` adds versioned `ssh_preferences` keyed by account. Host-specific overrides, project ID, network settings and recording defaults live in the validated host profile.
- `0043` adds an optional credential project FK and `ssh_logs` metadata with owner, version, expiry, title and explicit workspace sharing. Private R2 objects under `ssh-logs/<id>` use the vault key with owner and ID as associated data. Reads exclude expired rows immediately. Hourly cleanup removes expired objects then rows; general attachment cleanup excludes this prefix.
- `0042` adds owner/version-scoped `ssh_credentials` (AES-256-GCM ciphertext, per-record random IV, owner and ID as associated data) and `ssh_hosts` (profile JSON, credential FK, optional jump FK and pinned SHA-256 host key). Both are outside the generic record and workspace projections. Selected access is a union of member IDs and live Directory team memberships. Archiving an unused credential clears its sealed value. Mutations and private audit entries are batched. Back up the vault key independently of D1; replacing it without re-encryption makes existing credentials unreadable.

`0039_milky_doctor_spectrum.sql` adds `meeting_minutes` keyed by event and revision. The document stores meeting details, branding references, parties, notes, actions and signature layout. The latest draft is updated with an observed version guard. Finalization locks it; revision creation inserts a copy and continues the version sequence. Every save batches a metadata-only audit. Existing `schedules.minutes` remains the seed for events without a document. Document writes never update the event version or attendance.

`schedules.status` uses UTC start-inclusive, end-exclusive intervals. Each minute the Worker advances active Scheduled/Confirmed rows to In Progress or directly to Completed if the end has passed. In Progress also closes at the end. One D1 transaction records the system audit and increments each changed version. Archived, Completed and Cancelled rows are skipped. No Daily entries or task changes are generated.

- `0037` indexes `daily_activities(event, member, date)`. `0038` prevents a second unarchived log for that key on insert, relink or restore, without rewriting historical split logs. Archiving releases the slot. Task links remain many-to-one. Task resolution is projected from the latest transition to Done in `activity_logs`, only while Done.

- `0036_http_confirmation.sql` adds nullable `alert_sources.pendingChecks`. This private JSON array holds up to two consecutive HTTP failures (UTC timestamp and result only) before confirmation. A 200, pause, resume or confirmation clears it. The integrations API returns only the count. Pending failures have private audit entries; confirmed samples also appear in `alert_events`.
- `0029_alert_history.sql` indexes recovered incidents by recovery time descending and ID so a history page can stop at its limit without sorting the entire table.
- `0028_rich_alert_mail.sql` adds nullable `html` to queued email. Plain text remains available for legacy messages and text-only clients.
- `0027_integration_mute.sql` adds nullable UTC `muteUntil` to `alert_sources`. The later of the source and project expiry controls paging and active counters.
- `0026_http_checks.sql` extends `alert_sources` with the configured check URL and severity, indexed next check (epoch milliseconds), last check time and result. Paused checks and incoming webhooks have no next check. No response bodies or redirect URLs are stored.
- `0025_alert_email_template.sql` adds the rendered `body` to `alert_mail`. Existing pending messages with a null body use the original subject and alert link. Project templates are part of the versioned policy JSON.
- `0024_alert_push.sql` routes alert inbox inserts to the per-device `push_deliveries` queue. Acknowledgement or recovery removes queued pushes and mail in the same transaction. Inbox history remains.
- `0023_alert_center.sql` adds versioned project `alert_policies`, `alert_sources` (unique token digest and disable flag), administrator-managed `alert_contacts` (unique Telegram user ID), `alerts`, `alert_events` and pending `alert_mail`. A partial unique index allows one unrecovered row per integration and sensor. UTC deadline, backup time, next check, responder, recovery and confirmed closure are separate. The timeline retains task and Daily Activity references. Telegram delivery state lives on the alert so edits target the original message.

- `0022_grey_rick_jones.sql` adds `lab_entries.workspace`, defaulting to false for existing entries and new private copies. Workspace-wide visibility requires a null `team`. Archived items remain author-only.
- `0021_vengeful_rockslide.sql` adds `lab_entries` (author, optional sharing team, title, version, archive state, timestamp and validated JSON containing inputs or command, notes and tags). `lab_links` stores workspace paths and HTTPS URLs per entry. `lab_history` stores prior snapshots keyed by entry and version. `lab_stars` keys personal favorites by user and tool slug or entry UUID. Archiving hides the entry from teammates without removing its history.
- `0020_wealthy_human_fly.sql` adds nullable `clients.logo` and `upstreams.logo` attachment references and a `clients.promotedTo` upstream reference. Promotion leaves the client active and shares its current logo. Replacing or clearing a logo retires the attachment only after the last company reference is gone, including archived companies.

- `0019_calm_iron_man.sql` adds `schedules.meetingLinks`, a JSON string array defaulting to `[]`. Existing meeting descriptions are interpreted on workspace load and normalized on the next save. Older clients omitting this field retain saved room links.

- `0017_abnormal_vision.sql` adds attachment visibility (existing rows: Workspace), a separate access revision, normalized user shares and request history. Request and grant deadlines are Unix milliseconds checked on read and decision; expired rows remain for audit. Access belongs to the attachment, independent of restored content. `0018_document_categories.sql` adds Quotation and Invoice only to the original uncustomized category list.

- `0016_fancy_shooting_star.sql` adds nullable `attachments.modifiedAt` (source file modification time in Unix milliseconds). Older uploads use the last recorded update time when comparing incoming revisions.

- `0014_square_karnak.sql` adds an indexed nullable `projects.originProject` reference, JSON `coverage`, `frequency`, `allocatedHours` and a `daily_activities.chargeable` flag defaulting to false. Existing delivery models and activity history are preserved.

- `0013_cheerful_dazzler.sql` links event discussions and private attachments to `schedules` through nullable `schedule` references on `task_comments` and `attachments`. Indexes support event-specific chronological pages. Meeting minutes remain on the event.

- `0012_robust_rogue.sql` makes `renewals.customer` nullable for internal services. It copies existing rows, rebuilds the table with deferred foreign keys, and restores the expiry indexes and pending-push cancellation trigger. Billing cycles and renewal types use workspace settings; removed choices remain readable in old records and period snapshots.

- `0011_cooing_james_howlett.sql` adds `schedules.minutes` for formatted meeting notes and `daily_activities.event` as an optional schedule reference. Existing entries remain unlinked. The participant list drives planned time; recorded hours stay with each engineer's activity.

- `0009_loose_venus.sql` adds `renewals` with versioned ownership, workspace dates, workflow and validated JSON details. `renewal_periods` records before/after snapshots and the actor. Attachments refer to the record and period. Deletion hides the record and its files without erasing period history.
- `renewal_checks` marks completed local dates. `renewal_events` is unique by renewal, expiry and event (expired or reminder offset). `0010_renewal_push.sql` queues renewal notifications separately per subscription in `push_deliveries`, preserving ordinary push coalescing. Expiry changes, cancellation, archival and deletion drop queued deliveries.

- `teams` groups `users`. `sessions` stores hashed tokens and expiry in Unix milliseconds. `login_windows` contains digest-keyed, ten-minute counters for sign-ins, self-service password changes and administrator resets. Expired counters reset on use and are purged by the hourly job.
- `0035_user_archive.sql` adds `users.archived`. Account deletion sets `archived=1, active=0` and revokes sessions in the audit batch. The user ID, username and project links remain reserved. Core record projections use the stored creator or the original `Created` / `Created from client` audit actor, never an assignee or editor.
- `0030_android_sessions.sql` adds a nullable attested public key to `sessions`. Browser sessions have no key. `0033` removes the obsolete browser-pairing table introduced by `0030`. Native challenges and signed writes use expiring, single-use digests in `login_windows`.
- `GET /api/me/devices` exposes only the current member's session types, expiry times and current-session flag. `DELETE` revokes that member's other sessions, cascading to their push registrations. `PUT /api/me` accepts only name, contact and profile version. Both writes are audited.
- `0031` stores one `android_push` registration per session; `0032` queues a coalesced wake-up on notification insert. Alert notifications take precedence over everyday work. Registration tokens are private and removed with the session.
- `0034` stores targeted standby rehearsals in `pager_drills`, separate from monitoring history. `android_push.pending` can reference a drill ID for a high-priority wake. Sender, assigned engineer, deadline, version and response or cancellation timestamps are retained. Expiry is derived from the deadline.
- `0007` adds one private push subscription per session, deleted on session revocation. Treat endpoints, subscription keys and backups as sensitive. `0008` queues the latest notification ID for each recipient device on insert. `retryAt` is the earliest retry in Unix milliseconds. The inbox remains the full history.
- `projects` has a unique code and user owner. `project_members` maps additional users. `tasks` may reference a project; each has a creator and assignee. `task_collaborators`, `task_checklists` and `task_dependencies` hold the task graph. `milestones` belong to projects.
- `availability` holds user intervals. `schedules` links organizers, optional tasks and projects; `schedule_participants` maps invitees. For Onsite Visit, participants are the assigned engineers; only a legacy visit without participants falls back to the organizer. `standby_assignments` records primary, optional backup and coverage category independently of availability.
- Migration `0005` backfills distinct `clients` from project client text and adds `upstreams`. Projects reference end client and optional upstream by ID. Legacy sales channels may be null. Archived companies retain existing links. `0006` adds optional text fields `quotationNumber`, `poNumber`, `customerPic` and `serviceHours`. The existing `owner` is the PM/PIC. Service hours are retained but hidden on conversion to project-based delivery.
- `task_comments` supports either project or task discussions. `attachments` points to a user avatar, task, project, activity or dedicated branding asset. Resolve the private R2 key with `COALESCE(objectKey,id)`. `notifications` is per recipient. `activity_logs` stores actor, entity, action and before/after JSON; authentication logs contain no password or token fields.
- `PUT /api/users/:id/avatar` lets the member or an administrator select an existing, undeleted profile image belonging to that account. Selection updates the attachment timestamp and both versions in the same batch as the audit entry. The current avatar uses the latest `COALESCE(updatedAt,createdAt)`; the library retains original upload order and R2 objects.
- UUID keys identify records. Join tables use composite keys. Times are UTC ISO strings unless explicitly date-only. Indexed relationships support projections and timeline queries.

## Invariants

Updates require the observed `version`. A stale concurrent update violates the non-null version guard and rolls back the entire batch. Database triggers reject dependency cycles, removing the last active administrator and conflicting availability (unless enabled). Half-open intervals permit consecutive assignments. Schedule and standby conflicts are advisory. Weighted progress is completed weight divided by total non-archived, non-cancelled weight; no eligible tasks means 0%.

## Settings

`app_settings` is the sole business configuration table. Keys, defaults and validation are defined in `packages/shared/src/index.ts`. Each row has JSON `value`, `data_type`, `category`, description, public flag and update metadata. Unset keys use their validated defaults. Only the app name and active dedicated branding logo are projected publicly. All other settings require sign-in. No secrets belong here. Use the administrator interface to preserve audit history and notify open clients.

`timezone` defaults to `Asia/Jakarta`. Other settings cover branding, date/time format, business hours, working days, project defaults, priorities, reminder offsets, overlap policy, standby categories, notifications and uploads. Web sessions last 1–72 hours. New Android sessions last seven days, capped by exception expiry. Files have a configurable 1–20 MB limit.

`0040_dapper_umar.sql` links Android sessions to `phones` and adds `pagerOnly`. Each phone is a member-specific enrollment, not a permanent hardware identifier. Keep its verification key private. Health snapshots are replaced in place; receipt times, approvals, pending commands and audit history are distinct. Legacy sessions keep their expiry and are enrolled by existing key. Reinstallation with new keys creates a new enrollment.

`0041_quick_millenium_guard.sql` maps each onsite assignment and workspace date to one task (`duty_tasks`). `team_work` stores shared invitations, unique per task, engineer and date. Only saving an actual Daily Activity consumes a matching invitation and contributes to reports. No historical backfill.

## Project and document migration

Migration `0002` uses additive columns and indexes and seeds `projectTypes`, `documentCategories` and `contractExpiryDays` without overriding existing keys. Old projects default to `Other` and `Project-based`. Retired configuration choices are retained on historical records. Delivery models are fixed at creation.

`contractStart` and `contractEnd` are nullable calendar dates. Both missing means Not Specified. A future start is Upcoming. A past end is Expired. An end within the configured 0–3650 day window, including today, is Expiring Soon. All other specified periods are Active. Start-only periods remain active indefinitely after their start. End-only periods have no lower bound. The workspace timezone determines today. Notices deduplicate on project, recipient, contract end and warning/expired phase. Archived and cancelled projects are excluded.

Migration `0015_silent_shooting_star.sql` adds `attachments.updatedBy` and `document_versions`, keyed by attachment and version. Metadata changes, replacements and restores preserve the previous metadata snapshot and private object key. Replacements retain the ID, original uploader and upload date. Restores reuse saved bytes, advance the version and record the acting member. Cleanup retains every referenced object and thumbnail while the attachment is active. No earlier revisions are reconstructed.

## Daily work and branding

Migration `0004` adds `daily_reports`, keyed by `(date, member)`. Existing activities are drafts until signed; no backfill or task conversion is needed. Submission and review timestamps and reviewer are nullable. An absent row has version zero. Changes advance the affected day versions and clear sign-offs in the same D1 batch. The change log retains sign-off events. Pending reminders use notification kind `daily`, the local date as entity and a member/date deduplication key.

R2 thumbnails use `thumb/<resolved object key>` and follow the original object's cleanup rules. Replacing content selects a new pair of objects; no thumbnail ID or public URL is stored in D1.

Migration `0003` adds `daily_activities`, indexed by date and member/project/task with date, and `daily_references` keyed by activity and URL. `member` is set at creation and immutable. Optional foreign keys preserve the project and task associated with that session. `date` is a workspace calendar date and the optional times are same-day `HH:mm` wall times. Duration is derived in minutes, never stored twice. Archived sessions are excluded from all totals. `required` is the outstanding follow-up flag. `app_settings.requestSources` and `activityCategories` are seeded with `INSERT OR IGNORE`; existing retired names can be retained when editing.

`attachments.activity` links multiple evidence files to one activity. `attachments.branding` identifies dedicated workspace logos. Replacing a logo never deletes a historical project or task attachment used as a logo. `users.superior` optionally references another user. Reports use the current directory and live project/task labels rather than copied names or separate summary tables.
