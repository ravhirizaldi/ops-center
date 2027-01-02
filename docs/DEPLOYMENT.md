# Deployment and recovery

`apps/api/wrangler.jsonc` uses local emulation by default. The `production` environment binds the `ops-center` Worker at `https://office.codifiedtech.id` with workers.dev and preview URLs disabled. The remote migration, bootstrap and deploy scripts select that environment. Run through migration `0006` for the directories and project fields.

## Android Enterprise releases

Apply `0040_dapper_umar.sql` before the Worker, then install Android 1.2.0 (3) or later. The new pager request signature includes health metadata; older Workers cannot verify it. In **Administration → Devices**, review pending requests, choose 24 hours, 7 days or 30 days, and have the member sign in again. Self-approval is prohibited. Sign out ends the session; revoke blocks the enrollment until restored. Recheck and update checks are queued for the next pager read. A test drill targets all registered phones of that engineer. A missing signal for three minutes indicates an unreachable device, not proof it is powered off.

Deploy the signed-session `/api/android/update` route before distributing the first updater-enabled APK. Existing 1.1.0 (2) phones need one manual signed upgrade. For an approved release, increment the Android build number in `apps/mobile/pubspec.yaml`, follow the [signing procedure](../apps/mobile/README.md), and publish the verified ARM64 APK to `ravhirizaldi/ops-center`. For example, version `1.2.0+3` requires tag `android-v1.2.0-3` and asset `Orbitail-1.2.0-3-arm64.apk`. Use a draft until the asset is uploaded and GitHub's SHA-256 digest matches the local file. Use plain `- ` bullets for the in-app change list. Mark the stable Android release **Latest**. Do not reuse a build number or replace a published binary. No GitHub token or separate manifest is required.

The Worker caches metadata for ten minutes in `CACHE` (`android:release:v1`). The optional `android:policy` KV value defaults to `{"paused":false,"recommended":false,"minimumVersionCode":0}`. Set `recommended` for a stronger notice. A higher minimum restricts ordinary workspace tabs on updater-aware devices below the minimum with an available upgrade; Alerts, pager and settings remain accessible. This is client guidance, not API access control. Keep the minimum at or below the available signed build. Set `paused` to stop offering downloads and installations after KV propagation. Manual checks pick up policy changes; automatic checks may take six hours or longer. Android installer dialogs already open are outside this control. Fix a faulty build with a higher version code.

## Web release checks

For the next MoM release only, apply `0039_milky_doctor_spectrum.sql` before deploying the updated Worker, then update web and native clients. Verify two signed-in users editing the same event, stale-version rejection, and the version history of a finalized document. The current production baseline through `0038` does not need `0039` until that release.

Apply migrations through `0038_daily_event_guard.sql` before releasing attendance confirmation. A duplicate event/member/day must return 409; open the existing activity to correct it.

After deployment, verify that a deep link such as `/labs` returns uncached HTML, the new `/assets/Shell-*.js` loads as JavaScript, and a nonexistent `/assets/missing.js` returns `404` with `Cache-Control: no-store`. Check again if different edge locations still serve different builds. Keep Worker-first routing: bypassing it for `/assets/*` also applies the immutable cache policy to misses.

An online tab without unsaved drafts refreshes a failed module URL and reloads at most once per minute. If an old tab still shows `TYPE · Shell-…js`, reload the page after the release has propagated.

## Directory account deletion

Apply migration `0035_user_archive.sql` before deploying the updated Worker. Reassign current work and standby coverage before removing an engineer. In Directory → Users, use Filters → Deleted users only → Restore, then Edit to enable sign-in if appropriate.

## Android sideload

Apply through `0034` before deploying Android sessions, Firebase wake-ups and standby drills. Set `FCM_PRIVATE_KEY` to the PEM private key for `ops-pager@ops-center-codifiedtech.iam.gserviceaccount.com` via Worker secrets. This account only needs `cloudmessaging.messages.create`. Keep sender keys out of the APK. Build with `bash apps/mobile/build-sideload.sh` on the signing host. See [Android instructions](../apps/mobile/README.md) for resource limits, device requirements and pager checks.

With the updated APK installed, administrators can use **Alert Center → Standby drills** to page one registered engineer. The five-minute window starts when the drill is queued. A registration is not proof of delivery. The drawer shows acknowledgement time, expiry and cancellation. **Cancel drill** stops the rehearsal on the next signed sync. Real urgent incidents take priority.

## Alert Center rollout

With release approval, apply through `0036_http_confirmation.sql` before deploying the Worker and web assets. The new nullable column needs no backfill. Verify the `0 * * * *` and `1-59 * * * *` triggers. They run Alert Center every minute, renewals every five minutes and cleanup hourly. Use `pnpm dev` and seeded local D1 for development. Wrangler's local scheduler can be invoked manually at `http://localhost:8787/__scheduled?cron=1-59+*+*+*+*`.

1. Keep workspace notifications and Web Push enabled. Use Worker secrets for `TELEGRAM_BOT_TOKEN` (company bot from BotFather) and a separate random `TELEGRAM_WEBHOOK_SECRET`. Register `https://office.codifiedtech.id/api/hooks/telegram` via Telegram `setWebhook` with the same `secret_token` and `allowed_updates: ["callback_query"]`. Set `ALERT_ORIGIN` to the HTTPS origin without a trailing slash for another host. Add the bot to the authorized groups and verify it can send and edit messages. Group messages and mentions are visible to the whole group.
2. For email, set `ALERT_FROM` to a verified sender address. Choose one workspace transport via Worker secrets: `SMTP_HOST` (hostname only), `SMTP_USER` and `SMTP_PASSWORD` for a public SMTP relay with implicit TLS on port 465 and PLAIN or LOGIN authentication; or `RESEND_API_KEY` for Resend. Setting `SMTP_HOST` selects SMTP even when Resend is configured. Incomplete SMTP settings leave mail queued. For local provider tests use only test credentials in ignored `apps/api/.dev.vars`. Pending deliveries can be sent once configured. Customize and preview templates under **Project → Alerts → Integrations → Email alerts**. Check a test recipient's inbox and the private delivery audit before enabling a contract.
3. In **Operations → Alert Center → Integrations**, an administrator verifies each responder's numeric Telegram ID and email and links them to the right account. Open a project or service to set the two negative group IDs. Owners or admins choose recipients, backup, PM/PIC, targets, optional email and mute expiry. Assign standby to this project and select an active project member. Empty office recipients means all active project members and the owner.
4. Add one integration per monitoring route. Copy its token once. For PRTG, use HTTP POST to `/api/hooks/prtg`, `application/x-www-form-urlencoded`. Map notification templates to the correct group and send `token=<token>&sensorId=%sensorid&status=Down&severity=P1&title=%sensor&message=%message` with URL-encoded values. Use `status=Up` for the recovery template with the same token and sensor ID. For generic POST `/api/hooks/json`, use `Content-Type: application/json`, `Authorization: Bearer <token>` and e.g. `{"sensorId":"42","status":"down","severity":"P2","title":"WAN link unavailable"}`. Status accepts Down, Problem, Warning, Up or Recovery, case-insensitive. Severity defaults to P2. Keep tokens out of URLs and message fields. Rotate lost tokens and update both templates; disable retired integrations after recovery.
5. Verify a test problem, repeat, first claim and recovery. Check that the group button disappears, the owner and time appear, and History supports separate closure. Inspect private audit entries for provider errors. Test uncovered and muted shifts using local data before enabling live paging.
6. For direct monitoring, an administrator chooses **HTTP status check** in the project's **Alerts → Integrations**. Enter an identifiable name, public HTTP(S) URL and failure severity. Use a public domain on its default port without credentials, query strings or fragments. Verify the last checked time and status. A final 200 after up to five redirects is healthy. The job checks at most 20 endpoints per minute across the workspace; additional endpoints wait for subsequent ticks. Use only trusted test destinations locally, where deployed Worker DNS protections do not apply.
7. On a controlled local P2 check, verify a single failure shows pending confirmation without a page. A second consecutive failure should page once. ACK, return 200 and verify recovery. Repeat two failures within 15 minutes of the original opening and verify the same ID and ACK. See [HTTP routing rules](ALERT_CENTER.md#routing-decisions).

## Engineering Labs rollout

Back up D1 and apply migrations through `0022` before deploying the calculators and Cookbook. Workspace search also references the visibility column. No additional bindings or seed data are required for those tools. Keep the additive schema if rolling back the Worker.

### Desktop SSH Console

**Local development:** `pnpm dev` applies local migrations and targets `ssh-dev.avior.id`. Use an independent AVIOR Service Auth application, token, bridge and vault key. Follow the setup below using `/srv/stacks/orbitail-ssh-dev` on Saruman, `SSH_GATEWAY_HOST=ssh-dev.avior.id` and tunnel origin `http://orbitail-ssh-dev:8080`. Compose uses the project directory name as the network alias. Store the four Worker secrets in ignored `apps/api/.dev.vars` (mode 0600), then restart `pnpm dev`. Preserve the local vault key across token rotations. Only host records and credentials are local; **Connect** opens a real SSH session from Saruman.

**Production:**

1. Use a separate AVIOR Access application for `ssh-gateway.avior.id`. Allow **Service Auth** with only a dedicated Orbitail service token. No browser or bypass policy. The existing OTP test site `terminal.avior.id` is not the Worker endpoint.
2. Place `deploy/ssh-gateway` on Saruman at `/srv/stacks/orbitail-ssh`. Set `SSH_GATEWAY_HOST=ssh-gateway.avior.id`, `ACCESS_DOMAIN` (team hostname without scheme), `ACCESS_AUD`, `ACCESS_ID` (service client ID) and `SSH_BRIDGE_SECRET` in its private mode-0600 `.env`. Use independent random 32-byte base64 secrets for bridge and vault. `docker compose up -d --build` uses pnpm and the existing `cloudflare-ingress` network with no published ports. Configure the AVIOR tunnel for `http://orbitail-ssh:8080`, require Access validation for the same audience and preserve the hostname. Use one replica: tickets and leases are in memory.
3. In the default production Worker set `SSH_ACCESS_ID`, `SSH_ACCESS_SECRET`, `SSH_BRIDGE_SECRET` (same as gateway) and `SSH_VAULT_KEY` (Worker only). Keep vault backup separate. Apply migrations `0042` through `0044` before deploying web/API. Keep `ROOM` alarms, private `FILES` and the hourly trigger enabled. Upgrade gateway and Worker together after draining active and detached sessions: the prepare protocol changed and restarting loses in-memory shells. Never use production secrets in demo or local development.
4. Verify anonymous denial, then use a disposable authorized SSH profile to check first-use fingerprint verification, a second connection, view-only sharing and revocation. To disable sessions, stop this gateway and revoke its service token. Preserve the database and vault key.

## Renewal Tracker rollout

With release approval, back up D1, run `pnpm db:migrate:remote` through at least `0010`, then `pnpm deploy`. Keep the existing Workspace Durable Object, R2 bucket, subscriptions and VAPID pair. Verify both Cron Triggers as described above. The first eligible tick from 00:05 Asia/Jakarta by default checks the workspace day. Choose a check time no later than 23:55. Expired records are caught on the next run; reminder offsets are exact calendar days.

For local verification, use `pnpm dev` with seeded local D1. Enable notifications on a development browser, add an open record that expired yesterday and another expiring tomorrow before the day's first check. After the configured time, invoke `curl 'http://localhost:8787/__scheduled?cron=5-59%2F5+*+*+*+*'` twice. Check the inbox in two active accounts, the record audit log and the subscribed browser's deep link. Use `pnpm test` for isolated simulated dates, batch failures and device retries. Never use production subscriptions for tests.

## Provisioning

Back up D1 and apply through `0019` before publishing the Worker with online meeting links. For document permissions (`0018`), review existing files manually. After restricting documents, do not roll back to a Worker without file access checks: it would serve those files to any signed-in member.

Production sign-in requires the Turnstile widget configured by `TURNSTILE_SITEKEY`. Before deployment, confirm the widget allows `office.codifiedtech.id` and set its matching `TURNSTILE_SECRET` as an encrypted Worker secret on `ops-center`. The Worker checks the `login` action and the exact production hostname. Local development does not require Turnstile.

Keep `IMAGES` enabled for image uploads, including logos, avatars, documents and evidence. Local Wrangler uses its offline Sharp simulator. Production uses the [Cloudflare Images binding](https://developers.cloudflare.com/images/optimization/binding/); verify transformation availability and quota before rollout. Back up the `thumb/` prefix with originals. Apply migration `0004` before activating daily sign-offs and check the workspace time zone, working days, hours and reporting superiors.

1. Use an approved Cloudflare account and a Workers plan with sufficient CPU for password verification, D1, R2, KV, SQLite Durable Objects, scheduled jobs and observability. Measure sign-in CPU against the target plan; do not reduce the password work factor to fit a free quota. Configure an appropriate Worker CPU limit if needed.
2. Authenticate using `pnpm --filter api exec wrangler login`, then confirm the intended account with `pnpm --filter api exec wrangler whoami`. CI should use the platform's secret store and a narrowly scoped Wrangler API token. Never put it in Vite or D1.
3. Only for a fresh installation in a separate account, create the resources once:

```sh
pnpm --filter api exec wrangler d1 create ops-center
pnpm --filter api exec wrangler r2 bucket create ops-center-files
pnpm --filter api exec wrangler kv namespace create ops-center-cache
```

4. For that new installation, update `env.production` with the returned D1 and KV IDs and intended hostname. Keep the existing binding names, migrations directory and bucket name. Keep R2 private with no public URL. Regenerate types and recheck local state.
5. Run the checks in the README. Take a backup before a migration. Apply `pnpm db:migrate:remote`. On an **empty** production database only, run `pnpm bootstrap your.username --remote` from a private terminal. The script submits a salted password hash and displays a random credential once. Do not copy demo state or seed remotely.
6. Run `pnpm deploy` only with approval. This builds assets and deploys the Worker, Durable Object migration and hourly trigger. Use HTTPS, enforce HTTPS at the edge, and configure the intended hostname. Verify `/api/health`, deep links, session cookie attributes, a password change, two-tab live updates, private upload/download and the scheduled-job logs. No `.dev.vars` is necessary. Use Wrangler Secrets for any future runtime credentials.

## Orbitail demo

`orbitail.codifiedtech.id` runs the `demo` Wrangler environment on the separate `orbitail-demo` Worker with its own D1, KV, R2, Durable Object, rate limits, and Turnstile widget. There are no scheduled jobs or production delivery credentials. Demo fixtures use Indonesian fictional organizations, no files, and disabled uploads and notifications.

Use `wrangler d1 migrations apply DB --env demo --remote` from `apps/api` before deploying schema changes. `node scripts/seed.mjs demo` provisions fixtures only in that environment and stores the shared Member credentials in `apps/api/.wrangler/orbitail-demo-login.json` with owner-only permissions. Share the credentials privately. Password changes are blocked on the demo host so visitors cannot lock out the shared account.

To backfill example alert timelines, discussions, and integrations in an existing demo without changing credentials, run `node scripts/seed.mjs demo-discussion`. Monitoring integrations are read-only on the demo host.

Use `pnpm run deploy:demo` for demo and `pnpm run deploy` for production. Each builds first and includes hashed assets from up to three previous successful releases on this host so open tabs can still load lazy pages. Keep `apps/api/.wrangler/releases` between deployments; direct Wrangler deploys bypass retention. The demo Worker needs its own `TURNSTILE_SECRET`; use Wrangler Secrets rather than placing the value in Git.

## App branding

Apply D1 migration `0020` before releasing directory logos and client promotion. Company logos use authenticated attachments and the existing Images and R2 bindings. They are separate from the public workspace icon.

Keep the Worker in front of `/manifest.webmanifest`, page HTML and `/api/brand/icon.png`. These read current settings and must bypass shared caches. The icon endpoint serves only the active branding PNG or redirects to the default icon. Legacy logos linked to regular documents stay private; upload a dedicated crop in Settings for public branding. Keep R2 private.

## Web Push

Back up D1 and apply through `0008` before releasing push support. As an administrator, open **Settings → Projects & alerts → Generate VAPID keys** once per environment. The Workspace Durable Object stores the pair privately, signs deliveries and returns only the public key. Preserve its storage when migrating. Key creation takes effect immediately. The button becomes **Configured** when keys already exist.

Alternatively, provision `VAPID_KEYS` before first use. This binding takes precedence over generated keys. For local development, run `node scripts/vapid.mjs --local` from the root and restart Wrangler. For an authorized production rollout with externally managed keys, check `wrangler secret list` first. Only if no keys are configured, run from the root:

```sh
node scripts/vapid.mjs | pnpm --filter api exec wrangler secret put VAPID_KEYS --env production
```

Keep this encrypted Worker secret stable across releases. Rotation requires browsers to resubscribe. The public half is delivered via authenticated `GET /api/push`. **Phones cannot enter the workspace without push.** Keep workspace notifications enabled and a VAPID pair configured. If either is missing, restore it from desktop settings. Use HTTPS with a supported browser; iPhone requires installation to the Home Screen. Confirm delivery with a second member and verify that sign-out stops new deliveries.

## Request limits and browser policy

Keep the three [Cloudflare rate limit bindings](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) in both Wrangler configurations. Reserve namespace IDs `612301`–`612303` for OPS CENTER in the account. These limits are approximate per Cloudflare location:

- `API_BURST`: 1,200 requests per 10 seconds per source IP to allow for shared office networks.
- `ACTION_LIMIT`: 40 login requests per minute per source IP. Each member also has separate 40/minute allowances for uploads, preview transfers and live connection attempts.
- `MEMBER_LIMIT`: 600 units per minute per member across sessions. Reads cost one, writes cost five. Sign-out is exempt from the member budget.

D1 enforces ten-minute windows across locations: 100 verified login attempts per IP, 10 per IP/username pair, 25 per username. Success clears the pair and username counters. Password changes allow five attempts per member; administrator resets allow 20 per administrator. On HTTP 429 respect `Retry-After` in seconds. Monitor 429s and sign-in verification outages (503) separately.

Keep HTTPS enabled: HSTS lasts one year on this hostname. If moving domains, update the custom domain, Turnstile allowlist and hostname in `auth.ts`, and `connect-src` for the WebSocket in `apps/web/public/_headers`. Keep the widget secret in Worker secrets only. Replace any remaining predictable initial passwords with unique credentials; changing a password revokes existing sessions.

## Backup and incident recovery

Apply `0003` before serving the daily activities release. Preserve the `.wasm` assets, `wasm-unsafe-eval` script policy and `worker-src 'self' blob:` directive for local Office rendering. Verify the authenticated transfer route, logo update, role-based daily edits and both export formats after release. No additional services or bindings are needed.

For the project/document upgrade apply migration `0002` before deploying the new Worker. There are no new bindings or environment variables. Use a coordinated rollout: the old cleanup job does not understand replacement object keys. Do not roll back to a pre-0002 Worker after replacements without first suspending cleanup and restoring compatible object mappings.

- Before releases, record the deployed Worker version and D1 Time Travel bookmark (`pnpm --filter api exec wrangler d1 time-travel info ops-center`). Create an encrypted, access-controlled export outside the repository with `pnpm --filter api exec wrangler d1 export ops-center --remote --output <protected-path>`. It includes password hashes and internal records.
- Keep independent, dated copies of private R2 objects using an approved backup job with scoped credentials. Preserve UUID keys, verify object counts and hashes, and align snapshots with D1 backups. R2 cleanup can purge removed files; metadata alone cannot recover bytes.
- For incidents, suspend writes and scheduled cleanup, preserve the current database and objects, and restore to an isolated environment first. Test an export with `wrangler d1 execute <recovery-database> --remote --file <protected-path>` or use D1 Time Travel within its retention window. Restore matching R2 bytes before re-enabling cleanup.
- After authorization, cut over to the verified bindings or use `pnpm --filter api exec wrangler d1 time-travel restore ops-center --bookmark <bookmark>`. Revoke restored sessions by clearing `sessions`, reconcile changed account roles, check foreign keys, attachment access and notification state, then resume service. KV can be rebuilt and socket connections re-established.
- For code-only failures use `pnpm --filter api exec wrangler rollback <version-id>` after checking schema compatibility. Worker rollback does not undo database or object changes. Prefer forward-compatible migrations and rehearse recovery regularly.
