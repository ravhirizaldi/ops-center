# Alert Center

**First release · 26 December 2026** · [Setup and webhook formats](DEPLOYMENT.md#alert-center-rollout)

Receive monitoring alerts for a project or recurring service, notify the responsible engineers, and let the first responder take ownership. Keep the familiar group-chat workflow. No manual ticket intake, customer portal or new shift scheduler in the first release.

## One alert queue, two entry points

- **Operations → Alert Center** is the dedicated cross-project menu. Show all alerts the signed-in user can access across projects and recurring services. Keep **Active alerts**, **History** and **Integrations** as the main views. Filter by customer, project, severity, acknowledgement status or responder.
- **Project or recurring service → Alerts** opens the same views scoped to that record. Manage monitoring integrations, Telegram destinations, recipients, standby coverage, response targets, escalation and maintenance mutes per project. The central Integrations view links to each project's configuration.

Both entry points use the same alerts, permissions and timeline. Acknowledging an alert in Telegram, the project or Alert Center updates the same record everywhere.

The **Documentation** tab includes copyable PRTG and JSON examples, Telegram and email setup, coverage rules and a verification checklist. Under **Integrations → Routing & coverage → Email alerts**, enable email and customize the subject and plain-text message per contract. Preview the sample before saving. Use `{{severity}}`, `{{route}}`, `{{id}}` and `{{deadline}}` in either field. The authenticated `{{link}}` belongs in the body and is appended if omitted.

## Routing decisions

- Each customer runs its own PRTG server. Start with PRTG and a generic incoming webhook. Bind each integration to a project or service in OPS CENTER. A customer with several contracts can route different PRTG groups to different integrations.
- **HTTP status check:** An administrator can monitor a public website or application directly from OPS CENTER. Choose the URL and failure severity under **Integrations**. The minute job follows up to five redirects and expects a final 200 within eight seconds. A failure opens one alert; a later 200 recovers it. A redirect to a sign-in page returning 200 passes, so prefer a dedicated health endpoint. Pausing a check stops requests and leaves any existing alert open.
- **Office hours:** Post to the project's Telegram group. The first active workspace member to acknowledge owns the alert.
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

References: [SIGNL4 on-call scheduling](https://www.signl4.com/on-call-scheduling/), [SIGNL4 PRTG integration](https://docs.signl4.com/integrations/prtg/), [PRTG notification triggers](https://www.paessler.com/manuals/prtg/notification_triggers_settings).
