# Alert Center

**Status as of 28 December 2026** · [Setup and webhook formats](DEPLOYMENT.md#alert-center-rollout) · [Remaining work](#remaining-work)

Receive monitoring alerts for a project or recurring service, notify the responsible engineers, and let the first responder take ownership.

## Implemented

The local web dashboard uses `GET /api/alerts?view=overview` with optional customer and project scope. Active incidents exclude muted sources and projects. Overdue incidents are a subset of Needs ACK. Severity counts include muted incidents. The 24-hour chart counts incident openings and recoveries, not repeated events. Selecting a dashboard count filters the queue within that scope.

| Area           | Available today                                                                                           | Current limit                                                                                                                         |
| -------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Monitoring     | PRTG, JSON webhooks, HTTP checks, deduplication, maintenance mutes and recovery history                   | Each integration belongs to one project or service.                                                                                   |
| Routing        | Project settings, office hours, standby lookup, backup, final contact and **Who gets paged now?** preview | Office hours can page multiple people. After hours, routing selects **one** eligible standby assignment, not every overlapping shift. |
| Escalation     | Severity-based acknowledgement targets, backup and final escalation                                       | Fixed stages, not independently scheduled levels.                                                                                     |
| Delivery       | Telegram, email, Web Push and the [Android pager](../apps/mobile/README.md)                               | Registration alone does not prove that a phone received or sounded an alarm.                                                          |
| Standby drills | Administrator-triggered drills, cancellation, response times and the latest 50 records                    | One registered engineer per drill, one pending drill per engineer, fixed five-minute window.                                          |

### Standby drills today

Under **Alert Center → Standby drills**, an administrator selects an active engineer with a registered Android session. The phone displays a clearly labeled **DRILL** using the P1 alarm flow. **Acknowledge drill** works from the lock screen. **Silence 1 min** does not count as acknowledgement. Real urgent pages take priority. Drills never create incidents, trigger production escalation or count toward incident response targets.

### Android verification

- **Confirmed on the test Xiaomi:** a drill woke the locked, sleeping phone. Paging worked after swiping the app away. Background Autostart was subsequently enabled and verified, and the pager reported **Connected**.
- **Known limitation:** Android **Force Stop** interrupted paging. Reopen OPS CENTER and check for **Connected**. Autostart does not guarantee recovery from Force Stop.
- **Still to verify:** uninterrupted audible ringing for 30–60 seconds, ringing after a one-minute silence, lock-screen acknowledgement during silence, and automatic reconnection after reboot or an app update without manually opening the app. Playback metrics alone cannot confirm audible sound.

## One alert queue, two entry points

- **Operations → Alert Center** is the dedicated cross-project menu. Show all alerts the signed-in user can access across projects and recurring services. Keep **Active alerts**, **History** and **Integrations** as the main views. Filter by customer, project, severity, acknowledgement status or responder.
- **Project or recurring service → Alerts** opens the same views scoped to that record. Manage monitoring integrations, Telegram destinations, recipients, standby coverage, response targets, escalation and maintenance mutes per project. The central Integrations view links to each project's configuration.

Both entry points use the same alerts, permissions and timeline. Acknowledging an alert in Telegram, the project or Alert Center updates the same record everywhere.

The **Documentation** tab includes copyable PRTG and JSON examples, Telegram and email setup, coverage rules and a verification checklist. Under **Integrations → Routing & coverage → Email alerts**, enable email and customize the subject and plain-text message per contract. Preview the sample before saving. Use `{{severity}}`, `{{route}}`, `{{id}}` and `{{deadline}}` in either field. The authenticated `{{link}}` belongs in the body and is appended if omitted.

## Routing decisions

- Each customer runs its own PRTG server. Start with PRTG and a generic incoming webhook. Bind each integration to a project or service in OPS CENTER. A customer with several contracts can route different PRTG groups to different integrations.
- **HTTP status check:** An administrator chooses the URL and failure severity under **Integrations**. The minute job follows up to five redirects and expects a final 200 within eight seconds. A redirect to a sign-in page returning 200 passes, so prefer a dedicated health endpoint. P1 opens on the first failure, P2 on the second consecutive failure and P3/P4 on the third. The response clock starts at the first failed check. Integrations shows pending failures. Pausing resets that count and leaves existing incidents open.
- **HTTP recovery and repeats:** A 200 clears pending failures or recovers the incident and stops paging. A confirmed P2–P4 recurrence that starts within 15 minutes of the original opening reuses the same incident, ACK, deadline and timeline. Unclaimed incidents resume escalation. The window never extends. After manual closure, outside the window or for P1, the next confirmed outage opens a new incident. PRTG and JSON webhooks still act immediately.
- **Office hours:** Post to the project's Telegram group and page the configured office recipients. The first active workspace member to acknowledge owns the alert.
- **Night coverage:** Use the existing project standby assignment to identify the L1 engineer. Post to the designated L1 Telegram group and mention that engineer. Send a direct Web Push to the scheduled responder. Group messages are visible to everyone in the group; a mention does not make the alert private.
- Telegram groups are the preferred shared channel. Create the company bot through BotFather. Link each group to an authorized destination and each responder to their OPS CENTER account. Check authorization when accepting an acknowledgement. Email and existing Web Push provide additional notification channels.

## Severity-based response targets

Each alert has one acknowledgement deadline based on severity. These are targets for an engineer to take ownership, not successive escalation intervals or deadlines to fix the problem.

| Priority    | Example                      | Acknowledge within          |
| ----------- | ---------------------------- | --------------------------- |
| P1 Critical | Customer service unavailable | 15 minutes                  |
| P2 High     | Major degradation            | 30 minutes                  |
| P3 Medium   | Partial impairment           | 3 hours                     |
| P4 Low      | Non-urgent warning           | 6 or 12 hours, per contract |

If the L1 shift is uncovered, contact the configured backup immediately, then the PM/PIC if no backup is available. If nobody acknowledges an active alert, escalate to the backup before the deadline (default: 60% of the target) and the PM/PIC by the deadline. A sent notification or a read message is not an acknowledgement.

Targets use elapsed time. Active workspace members can view alerts and history and claim any active alert on an unarchived project. Only assigned project members and owners can annotate or close. Administrators can configure all projects. A standby shift selects the night recipient from the assigned team. The shift backup takes precedence over the project fallback. The PM/PIC defaults to the project owner.

## Alert handling

1. PRTG sends an [HTTP notification](https://www.paessler.com/manuals/prtg/notification_templates) on a problem and on recovery. Accept PRTG's form-encoded POST and generic JSON separately. Match the configured integration and sensor ID, since IDs can repeat across customers.
2. Keep one open alert per matching problem. Repeated events update its occurrence count without restarting the response clock. A timed maintenance mute records events and rechecks unresolved conditions at expiry.
3. Offer **Acknowledge** and **Open alert** in Telegram. Record the first authorized acknowledgement once, update the group message with the owner and time, and stop unanswered-alert escalation. Keep sensitive details in the authenticated app, especially for a shared L1 group.
4. An Up event marks the alert recovered, updates Telegram and stops paging even if nobody acknowledged. Keep recovery distinct from engineer-confirmed closure. Preserve the timeline, notes, related tasks and Daily Activities.

Future [Engineering Reports](ENGINEERING_REPORTS.md) can reference these timelines. Several alerts may relate to one incident; an alert alone does not establish customer impact or root cause.

## Remaining work

The following is planned, not available today. The next implementation targets the **backend and web console**. Reuse the existing Android page, acknowledge and silence actions. Confirmed device receipt or alarm-start timestamps may require an Android update.

### 1. Flexible project routing

- [ ] Support a workspace default, reusable named policies, project or service overrides and independent copies. Preserve existing routing when migrating projects.
- [ ] Make **all project members, 24/7, no escalation** a one-level policy that requires no schedule.
- [ ] Allow any level to combine individuals, teams, project roles and all eligible active standby engineers. Each rule can be **Always**, **Scheduled** or **On-call**. Deduplicate responders across matching rules.
- [ ] Configure escalation offsets by severity, measured from incident opening. Keep the acknowledgement target separate from escalation timing. Skip empty levels immediately and show uncovered routes explicitly.
- [ ] Page each level in parallel. Keep earlier responders eligible when another level starts. The first authorized acknowledgement wins, stops outstanding pages and cancels pending escalation. Recovery also stops paging. Test concurrent acknowledgements and retries.

### 2. Shift coverage and routing preview

- [ ] Give each level its own weekdays, time ranges, time zone and overnight windows. Resolve recipients **when that level fires**. For example, an incident at 16:58 with L2 at +5 minutes uses the 17:03 L2 shift.
- [ ] Support recurring rotations, temporary replacements, holidays and fallback contacts. Define precedence for overlapping schedules and overrides.
- [ ] Extend **Who gets paged now?** to simulate a selected date, time and severity. Show each level's trigger time, all recipients, why each matched, skipped levels and coverage gaps. Use the same routing rules for preview and delivery.

### 3. Group drills and standby readiness

- [ ] Target selected engineers, a team, a project, active standby coverage or a project's routing policy. Record who was eligible at dispatch.
- [ ] **Everyone must acknowledge** (default for readiness): track each engineer independently. One acknowledgement must not silence another engineer's alarm.
- [ ] **First acknowledgement wins** (optional team exercise): record one winner and stop the other pages. Do not score the remaining participants as missed.
- [ ] Schedule randomized checks within selected days and shift windows, with frequency limits, cooldowns and excluded dates. Resolve the active roster at dispatch. Skip drills during a live P1 and let real incidents preempt drills.
- [ ] Separate the response target from drill expiry so a late acknowledgement can still be recorded. Show live results, response times and optional rankings. Exclude cancelled or preempted drills from performance scoring.
- [ ] Send supervisors a separate Telegram summary for failed checks. Report monthly response rate, median and P95 response times, late and missed responses, and delivery issues by engineer and shift. Audit configuration changes and drill outcomes.

### 4. Device availability

- [ ] Track the last authenticated pager check per device. Define a stale threshold that accounts for normal polling, sleep and retries. Show last contact and warn supervisors when on-duty coverage goes offline. Support a configurable fallback responder.
- [ ] Distinguish dispatch, confirmed device receipt and human acknowledgement. Until receipt is measurable, label timing **dispatch to acknowledgement**. A stale heartbeat cannot establish Force Stop, and an unanswered drill alone cannot establish that an engineer slept through it.

References: [SIGNL4 on-call scheduling](https://www.signl4.com/on-call-scheduling/), [SIGNL4 PRTG integration](https://docs.signl4.com/integrations/prtg/), [PRTG notification triggers](https://www.paessler.com/manuals/prtg/notification_triggers_settings).
