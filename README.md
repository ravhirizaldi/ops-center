# OPS CENTER

Internal project, task, field coverage and scheduling workspace. One React application and one Cloudflare Worker share Zod contracts. See [architecture](ARCHITECTURE.md), [database](DATABASE.md), [deployment and recovery](DEPLOYMENT.md) and [contributor conventions](AGENTS.md).

Open **Projects → a project → Tasks → Board** to drag cards between statuses or reorder columns. On touchscreens, press and hold before dragging. Click a column name to collapse or expand it. Empty Backlog, Blocked and Cancelled columns stay hidden unless you select **Customize → Show all columns**. The card menu can move tasks to hidden columns. Status changes are shared; board order, collapsed columns and card preferences are saved per account in this browser. The standalone Tasks menu offers Table and Calendar.

**Assign people and teams:** In projects, recurring services, tasks, events and onsite visits, search for a person or a Directory team. Select one or more teams, then add or remove individual names. A team selects its current active members. Selecting a fully included team again removes those members. Saving records the people shown, so later Directory changes do not reassign work. For tasks, choose the primary assignee for due-date reminders; everyone else is a collaborator. A new task with no selection defaults to you.

## Engineering Labs

**Desktop → Engineering Labs → SSH Console** (`/labs/ssh`): unlock with your Orbitail password, add a password or OpenSSH/PuTTY key under **My credentials**, then assign it to one or more hosts. Groups and tags are searchable. Leave **Jump host** empty for a direct connection or chain up to three saved jump hosts before the destination. Each address must resolve to public IPv4. Verify each fingerprint independently before saving; a changed key blocks reconnect until the owner verifies the replacement.

Hosts start private. Share with the workspace or any combination of teams and members. Viewers see the profile, not the secret. **Allow terminal sessions** grants a shell as the configured SSH account via the owner's route. Shared users cannot edit it or attach its credential to a different host.

Choose **Connect** to open a terminal tab. **Alt H** switches between hosts and terminal, **Alt Enter** toggles fullscreen and **Alt 1–9** switches tabs. Use the SSH menu in the top bar to return from another page. **Terminal preferences** applies to your account. Individual hosts can override these defaults. Optional project links on hosts and credentials organize entries without granting access.

Reload or **Resume** restores the same shell when available, with up to five minutes to recover a detached session. **Reconnect** starts a new shell. Closing a terminal tab or signing out ends the session. After five minutes out of focus, unlock with your Orbitail password. Defaults: one minute of warning before a 15-minute idle timeout and a two-hour maximum. Keep-alives never count as input.

Recording is off by default. Enable it per host or use the record button in the terminal footer. **REC** captures output received by the browser, including echoed commands, not raw keystrokes. Recordings are saved in segments; stop recording before closing the browser to finish uploading. **Session logs** supports TXT and Asciicast v2 import/export, text playback and editing. Logs are private for 30 days by default (1–90 days). **Share original** shares the full segment with the workspace. Use **Review & redact** to keep selected text or attach a separate TXT file to an Activity, Task or Event. The attachment follows the destination's permissions and survives log expiration.

Planned feature: [Engineering Reports and customer infrastructure inventory](ENGINEERING_REPORTS.md). This decision record covers maintenance, incidents, consolidated reports and upstream handover.

On desktop or tablet, open **Workspace → Engineering Labs** (`/labs`). Star a tool to move it to the front of the catalog. Open **Command Cookbook → New command** to create a command or **Calculators → Quick picks** for common calculations. Starred calculators also appear on the Labs home page. Search by tool, author, platform, tag or linked record. **Team** shows work shared with your current Directory team.

On desktop or tablet, **Search workspace** (Ctrl/Cmd + K or the magnifying glass) opens menus, Directory tabs, settings sections, calculators, starter commands and accessible saved work directly.

**All calculators** covers storage and backup, networking, compute and virtualization, and data center planning. Thousands are grouped automatically; use a comma for decimals, e.g. `1.024,5`. Choose **Compare** before changing the inputs to keep the first estimate alongside the new one. Export the comparison as PDF or Excel. Saving stores the current configuration. **Command Cookbook** includes starter commands and editable runbooks. Fill `{{parameter}}` fields to preview and copy text. Filled values stay in the browser.

New work and copies default to **Only me**. Choose **My team** to share with your Directory team, or **All workspace members** to share with every signed-in member, including those without a team. The **Workspace** filter lists workspace-wide items. Members can view and copy shared work. Only the author can edit, see history, archive or change visibility. Team entries stay with the selected team when an author moves teams, until the author changes visibility or archives them.

Use the flask on a record to see associated work, create a linked item or select **Link existing work**. When saving, you can also search for records, documents or Labs items, or paste workspace paths and HTTPS URLs. A link neither shares the destination nor changes its permissions.

## Renewal Tracker

New projects require an active end client from the directory. In Renewal Tracker, selecting a customer unlocks only that customer's projects. Changing or clearing the customer resets the optional project.

Leave Customer empty for internal services. Select IDR or USD and enter costs using Indonesian separators, for example `1.250.000` or `1.250,50`. Changing currency does not convert the amount. Administrators can customize billing cycles and renewal types in **Settings → Renewal Tracker**. The first option in each list is the default for new records.

**Workspace → Renewal Tracker** opens directly to **Records**. Use **All renewals** to see counts and filter by expiry, workflow or renewal history. Search and export the filtered list, or switch to **Calendar** to see expiry dates. **Start renewal** marks work in progress. **Renew** records new dates, vendor, cost, reference, notes and documents; History keeps the earlier period. A service is valid through its expiry date in the workspace time zone.

Members can create and read records. The assigned PIC or an administrator can edit and renew; only administrators can archive, restore or soft-delete. Configure categories, reminder days, expiry alerts, Web Push and daily check time in **Settings → Renewal Tracker**. Inbox alerts go to every active member, including those without a push subscription.

**Work context** starts closed when adding an activity. Expand it to select a client, then a project and task. Closing it keeps your choices. Changing the client or project clears dependent choices and any pending task status change. Leave the context empty for independent work.

## Start locally

**On a phone:** Home has **Activities** and **Events** tabs. Activities combines the daily log with scheduled meetings and visits. Events lets you search upcoming and past events without leaving Home. Use the bottom bar for Home, Alerts, Tasks, On duty and Schedule. Tap a day or the date in the week strip to jump to a date. Schedule groups the selected day's events, coverage and task deadlines. Tap **Add → Activity → Add evidence** to use the camera, photo library or file browser. Files upload when you save.

**Alerts** shows ten incidents per page. Acknowledge directly on a card or open Details for the timeline and work notes. Project Overview links to its active alerts. Use desktop Alert Center for integrations, routing and documentation.

Under **Monitoring integrations**, choose **Mute notifications** for one source. Checks continue and muted incidents remain visible without contributing to active counters. **Unmute** ends that source’s mute early; a project-wide mute still applies. **Pause check** stops HTTP checks instead.

In **Email alerts**, use **Restore default template** to load the formatted event name and incident reference, or add `{{event}}` and `{{id}}` to a custom template. Review the preview and save routing.

In desktop **Routing & coverage**, **Who gets paged now?** shows the saved escalation order for the current workspace time. Use **Schedule standby coverage** to assign an after-hours responder to the project, then configure a project backup and final escalation contact.

**Install & alerts:** Phones require notifications. The first time, tap **Allow notifications**, then allow the browser request. Future sign-ins reconnect automatically while permission is granted. On iPhone, use Safari → Share → Add to Home Screen and open the installed app (iOS 16.4 or later). If blocked, enable notifications in site or device settings and tap **Check again**. Desktop users can opt in from the bell. Alerts can arrive with the app closed while your session is valid. The installed app needs a network connection. See [Web Push setup](DEPLOYMENT.md#web-push) for local keys.

**Phone controls:** Tap the date for the system calendar or the time for the scrolling selector, then **Done**. In a project, the floating button creates a record for the current section or uploads documents. Review the date, activity count and hours before confirming **Submit day**.

**Branding:** The application name and cropped workspace logo in **Settings → Workspace** are public on sign-in, browser tabs and app installation metadata. For a JPEG or PNG on white, choose **Crop → Remove white background** and adjust **Tolerance** while checking both previews. This clears near-white areas connected to the crop edges. Choose **Use crop → Save settings**. Installed shortcuts may keep the old name or icon until the operating system refreshes them or you add the shortcut again.

Use Node 22.23+ (with Node's built-in TypeScript stripping) and pnpm 10.30.3. No Cloudflare login or local credentials are required for emulation.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open **http://localhost:5174**. Startup applies outstanding local D1 migrations, then runs Vite with HMR and Wrangler in parallel. Vite proxies `/api`, including `/api/live`, to `127.0.0.1:8787`. Local D1, R2, KV and Durable Object data persist under `apps/api/.wrangler/state`. Restarting development does not reset them. Vite serves source directly; the Worker creates an empty assets directory if necessary.

### Choose initial accounts

On a new local database, run `pnpm db:migrate:local` if `pnpm dev` hasn't run yet. Choose one:

- `pnpm db:seed` inserts fictional demo records only in local D1. Read `apps/api/.wrangler/demo.json` for the generated administrator login. Demo members such as `arif` use the same local-only password. Running again keeps existing records and passwords. Dates use the first seed time.
- `pnpm bootstrap your.username` creates a single administrator only in an empty user table. Save the generated password from the terminal, sign in and change it in the profile menu. No registration endpoint exists.

Administrators manage teams under **Directory → Teams**. Use **Directory → Users** to create accounts, assign teams and roles, set each member's job title (Position) and reporting superior, or deactivate members. Open a member to reset their password. Password and role changes revoke their sessions.

Directory tabs have shareable links such as `/directory?tab=clients`. Each opens in A–Z order. Scroll the table or phone list while the tabs and filters stay in place. Administrators can upload, crop, replace or remove logos when editing clients and upstreams. **Promote to upstream** copies an active client’s details and logo once. Projects and renewals keep their original client. Subsequent edits are independent. On phones, open the client and choose **More actions → Promote to upstream**.

**Administration → System** shows audit events over 7, 14 or 30 days, access, file storage, non-archived record counts and workspace settings. Select a day in the chart to open **Audit log** for that date in the workspace time zone. Filter by category or search for an action, then select **Changes** to compare recorded values. Valid sessions count unexpired sessions, not people currently online. File sizes cover current attachments, excluding thumbnails and removed files.

On desktop, **Administration → Change log** shows shared workspace history. **Audit log** also includes private authentication, account, team and settings events. Open **Changes** for a readable comparison, or select **JSON** to expand nested values and copy the recorded before/after data.

Select your avatar in the top bar and choose **My profile** to see your details, projects, tasks and upcoming visits. Click the photo or initials beside your name to view or update your profile photo.

In **Settings → Personal preferences**, change your password or adjust the theme, table density and sidebar on this device. Display changes take effect immediately. Administrators can also edit **Workspace**, **Work schedule**, **Activities & standby**, **Projects & alerts** and **Files & access**. Use **Save settings** or **Discard** for pending workspace changes. Under **Workspace logo**, upload a PNG or JPEG, position the image, zoom, select **Use crop**, then **Save settings**. The preview shows the square mark used in the sidebar and reports. Restore default to remove custom branding.

## Daily use

Start in **My Workspace** on desktop or **Home** on phones. Use **Add activity** to record what you did. Create a task only for work that needs an owner, a deadline or tracking across sessions. On desktop, use Ctrl/Cmd+K to search and Alt+N for a task. Open a record and select a tab; refresh or share the URL to return to that view, including filters and open previews. Unsaved form contents are not in links.

Use **Tasks → Mine** for your assignments and **Team** for everyone's tasks. On phones, profiles show **Overview**, **Projects**, **Tasks** and **Schedule** directly. A member's **Schedule** lists upcoming events in time order. Select **Onsite visits only** to narrow a mixed schedule.

Use the formatting toolbar for notes, descriptions and comments. Type `@` in a comment, search by name or username, then tap a member or use the arrow keys and Enter. Posted handles link to profiles. With notifications enabled, new mentions in comments, descriptions, checklists, notes and daily work notify active members once per change, excluding the author. Open the bell for **All**, **Unread** or **Mentions**. Comment notifications open the discussion; report submissions link the designated superior to the review.

Times use the configured workspace zone (default Asia/Jakarta, WIB, UTC+7) and 24-hour clock by default. The end of an all-day event is exclusive.

### Onsite duty and Calendar

An event can link to a project and optionally a task within it. Any workspace member can contribute to **Minutes of Meeting** without changing the schedule.

For a **Meeting**, paste a Zoom, Google Meet, Teams or Webex link into Description or Location to create a **Join** button. Pasting an English or Indonesian Zoom invitation into Description fills an empty title and sets Start in workspace time and End one hour later. You can adjust either before saving. Check the times manually for invitations with ambiguous dates or unfamiliar time zones.

Use **Discussion** to post comments and mention members, and **Files** to preview or download event attachments. Organizers and administrators can upload files. In any rich-text editor, select text and use the link button, or insert a web address with an optional label. Saved HTTP and HTTPS links open in a new tab.

Events automatically move from **Scheduled** or **Confirmed** to **In Progress** at the start and **Completed** at the end. If the event did not happen, the organizer or administrator can set **Cancelled** even after completion. Automatic completion does not close a linked task or record attendance.

**Minutes of Meeting:** open an event and choose **Minutes of Meeting** to preview or create its document. Any workspace member can edit a draft. Review the prefilled participants, write the discussion, and optionally add parties, sections, action items and signature lines. Preview to print or download PDF or Word. Finalize to lock a revision. Project, task and client **MoM** tabs link back to the same event documents.

Each participant sees the day's scheduled events in **Daily activities**. **Overlap** marks conflicting reservations; you can review the times or save anyway. Choose **Record results** or select a calendar event in Add activity to prefill the work details. Adjust the actual time before saving. All-day events leave times blank; split overnight work at midnight. Planned events do not add hours to reports. Changing a schedule updates reservations without rewriting recorded work.

Open **Onsite duty** and pick today, tomorrow or a date. In **Plan visit**, select the engineers, choose a client and one of its projects, then optionally link a project task. Type the branch, site or address in **Destination**. Use **Next visit** for the same team or one engineer going elsewhere. The organizer or an administrator can delete a visit for everyone. This archives the visit and keeps recorded work.

Office is assumed on working days for anyone without a visit or absence. Expand **Other assignments** for leave, remote work and on-call coverage. Each engineer records actual work separately.

**Calendar** combines visits, events, task deadlines, project and contract dates, milestones, activities, time away and on-call coverage. Filter by engineer, project or category. On phones, tap the calendar icon in **Schedule** for the full month. Select **+N more** to browse the day's matching items without leaving the month. Select the day cell or **View by hour** to open the hourly schedule with the same filters. The controls stay on screen while the calendar scrolls.

### IT projects and services

Each service has its own PO and quotation number. **Start maintenance** shows the original project PO for reference and leaves both service numbers blank.

Project **Overview** shows delivery progress or service workload, the next tasks and milestones by due date, people and contract details. Task **Overview** shows assignment, dates, effort, checklist, dependencies and recent work. Select the task status to update it when you have edit access.

Administrators manage **Directory → Clients / Upstreams**. Choose the end client and internal sales or upstream subcontract on the project. The latter requires an upstream company. The project owner is the **PM/PIC**. Search the compact project list by quotation number, PO number or customer PIC; open Overview for details. Recurring services also accept service hours such as `24x7`, `8x5` or a custom schedule. These describe the contract and do not generate work hours.

**Operations → Timeline** opens in Day view centered on today in the workspace time zone. Use **Today** to return after scrolling. On phones, today's work appears first and **Earlier** expands past entries. Filter by delivery model or project, expand rows to see tasks, milestones and events, or select Independent tasks. From a project's **Timeline**, open **Calendar** to see or add events for that project. Recurring services with a complete contract use that period; otherwise the project dates apply. Edit contract or visit dates from the record.

Choose **New** → **Project** for one-time delivery or **Recurring service** for contracts. **Save** opens the matching tab. **Save & add another** opens a fresh form of the same type. Each tab keeps separate search, filters and sorting in the URL. Use **Archived only** within either tab.

For a classification mistake, administrators can choose **⋯ → Move to Recurring Services** or **Move to Projects**. The same record keeps its links, references, documents and history. Moving to Projects pauses new service-hour charges and retains service terms. Archived records and linked maintenance pairs cannot move.

For follow-on work, open a completed project and choose **Start maintenance**. Review the suggested team and contract dates and enter a new code. Both records link to each other; the original keeps its tasks, documents and activity history. A project can have several services.

Combine scheduled maintenance, on-demand, hour-based, onsite and remote support. Enter a frequency for scheduled maintenance and a contract allocation for hour-based support. Frequency describes the agreement; plan visits in Calendar. In Daily Activity, select the service and check **Chargeable to service** for work that uses the allocation. Only completed, timed, non-archived entries within the current contract dates count. Existing entries are non-chargeable by default.

Contract dates are optional and independent of implementation. Filter Projects by contract status, type or model. My Workspace shows contract periods, and Team Overview lists renewals. With notifications enabled, the hourly job alerts active owners and members once within the warning window and once after expiry. An expired contract does not close a project. Administrators manage project types, document categories and the warning window (30 days by default) under Settings.

Use **Search workspace** (Ctrl+K or ⌘K) to find projects and recurring services by PO, quotation, client, code or other record fields. Reference searches ignore spaces, hyphens and slashes. Two or more characters also search document metadata, attachment names, discussions, renewals and daily activities. Locked files can be found by filename or category, but their custom titles and descriptions stay private. Search does not index uploaded file contents.

### Project documents

In Projects and Recurring Services, administrators can right-click a file → **Manage access**, or select several cards to replace their sharing together. **Workspace** allows all signed-in users to view; **Project members** includes the owner and assigned members. **Restricted** allows selected viewers and contributors (who may also upload revisions). **Administrators only** gives no permanent access to members, even project owners. Administrators always have access. Settings → Files & access sets defaults for future uploads only. Existing files start at Workspace.

Locked cards show the filename, category, version and size. **Request access** sends a reason to all active administrators. Open the inbox notification or Manage access to approve, reject or revoke. Requests expire in one hour; approval starts a fresh hour of current-version preview only. Saving new permissions cancels pending requests and temporary grants. Previewing requires sending content to the browser; restricting downloads cannot prevent copies of already delivered data.

Browse the scrollable gallery and click a file to preview it. Right-click or use **⋮** for download, details, history and available management actions. Uploading a newer file with the same filename in the same project or service creates a revision and keeps its metadata. Older or equal timestamps and ambiguous matches require explicit **Replace** or a different filename.

PDF and Word previews open fullscreen with continuous vertical scrolling. The footer displays your position as you scroll. Spreadsheets use worksheet selection and presentations retain slide navigation.

Word previews open at natural size, scaled down for narrower windows. In a DOCX preview, switch to **Reading view** if a floating image or complex layout obscures the text. This simplified view puts pictures in the text flow and does not reproduce page positioning. Switch back with **Print layout**.

Documents start with an upload. To change the contents, download the file, edit it locally, then use **Replace**. In project and service previews, open **Version history** to view or download a previous version. Authorized members can restore the file and its metadata as a new version. History begins with the first change after migration 0015.

PDFs open at **Fit width**. Use **Fit page** for an entire page, or zoom relative to the selected fit. Use the arrows beside the filename to browse the current list and the bottom controls to navigate pages, slides or worksheets. Images support rotation. ZIP previews list names and sizes without extracting files. UTF-8 Markdown, TSV, logs, configuration and source files are read-only.

In **Projects → project → Documents**, search by title, description or filename and filter by category. Drop files or click to browse. You can add more in the upload dialog before confirming. Bulk uploads share category and description and use filenames as titles. Edit metadata or replace content without changing the link. Removal requires both project edit access and uploader or administrator rights. Archived projects are read-only.

Select a title to preview PDF, PNG, JPEG, WebP, GIF, UTF-8 text/CSV, Word (DOCX/DOC), Excel (XLSX/XLS) or PowerPoint (PPTX/PPT) in the workspace. The same wide viewer opens task files and activity evidence. Use zoom, fullscreen, file information and page, sheet or slide controls. Binary Office support is experimental; complex layouts and fonts can differ. Modern Office files can fall back to a simplified view. Select Download for the original. No document is sent to an external viewer.

### Daily activities

Use **Add activity** on My Workspace, Calendar, a task, a project or Daily activities. On team pages use the topbar **Create** menu. Start with just a title. Today, the signed-in member and Completed are filled in; you can change the date and status. Optional times use the workspace clock. Leave the end blank for ongoing work and split overnight sessions at the day boundary. Set Work mode explicitly for onsite/remote reporting. Add references as HTTP(S) URLs and drop multiple files onto the evidence area.

**Save and add another** keeps the work context. **Duplicate previous activity** copies your last entry for today without evidence or time. A task can have many reporters and sessions. Linking one never updates it unless you explicitly select a new task status and have task edit rights.

**Daily activities** opens a personal journal grouped by day. Switch to Table on larger screens for column sorting. **Team overview** shows each member's current location, work time, open tasks and submission status. Use **Team activities** to filter by member or group shared entries by reporter, project or date. Members manage their own entries; administrators manage any. Removal archives the work and withdraws access to its files. Use **Record results** on an event or **Log incident** on a standby assignment. Open an unfinished entry to **Continue today**, or create a linked follow-up task from an unlinked issue. Clear the follow-up flag when resolved.

### Submit each working day

Saving activities creates a draft. Select **Submit day** in My Workspace or choose a past day in Daily activities. Submission covers the full day regardless of filters. Work is due by the end of configured hours. Full-day leave, sickness, off duty and nonworking days are exempt unless there is recorded work or primary standby coverage. You can submit coverage alone if no incident occurred. Standby is shown separately, never added to work hours.

**Reports → Daily submissions** shows active members, work time, coverage and submission status. Open **View** to read the entries. Reporting superiors and administrators can mark another member's submitted day reviewed. Corrections, evidence changes and coverage changes reopen the affected day for resubmission. With notifications enabled, hourly processing sends one reminder per member/date for missing and draft reports after the deadline.

### Activity reports

Choose a date in **Weekly Activity Report** (Monday–Sunday) or a month and year in **Monthly Activity Report**. Filter by member, team, project or client. The current directory supplies job titles, teams and supervisors. A blank client inherits the linked project's client. All figures, including the three Excel sheets and PDF, use the same selected records and period. Weekly and monthly buckets are clipped to that period. Reports count each activity once, including cancelled work. Open = In Progress + Pending + Blocked. Completion = Completed / Total. Only paired times contribute duration, including time already worked on cancelled requests. Flagged actions remain outstanding until the flag is cleared. Blocked and pending entries supply the issues list. Evidence references require sign-in for private attachments.

## Checks and maintenance

| Command                                 | Effect                                                                       |
| --------------------------------------- | ---------------------------------------------------------------------------- |
| `pnpm typecheck`                        | Regenerate Wrangler bindings and check strict TypeScript                     |
| `pnpm lint`, `pnpm lint:fix`            | ESLint flat configuration                                                    |
| `pnpm format`, `pnpm format:check`      | Prettier write/check                                                         |
| `pnpm test`                             | Vitest in the Workers runtime using isolated local bindings                  |
| `pnpm exec playwright install chromium` | Install the browser for UI tests                                             |
| `pnpm e2e`                              | Use seeded local accounts; reuse or start the local dev servers              |
| `pnpm build`                            | Typecheck, build Vite assets, package Worker via `wrangler deploy --dry-run` |
| `pnpm db:generate`                      | Generate SQL from the Drizzle schema                                         |
| `pnpm db:migrate:local`                 | Apply committed migrations locally                                           |
| `pnpm db:migrate:remote`, `pnpm deploy` | Explicit remote operations; see deployment guide                             |

Browser tests exercise two authenticated sessions, mentions, project conversion, multi-file upload, previews, replacement, mobile submission, reports, exports, logo cropping, archive propagation and navigation at seven viewport sizes. They create archived test records and associated history in local D1. To exercise hourly jobs manually while developing, request `http://localhost:8787/cdn-cgi/local/scheduled`. Wrangler doesn't automatically run the timer locally.
