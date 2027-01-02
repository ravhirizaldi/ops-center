<p align="center">
  <img src="apps/web/public/icon-192.png" width="96" height="96" alt="Orbitail planet-cat logo">
</p>

<h1 align="center">Orbitail Enterprise</h1>
<p align="center"><strong>One workspace for IT operations, from project kickoff to on-call handover.</strong></p>
<p align="center">
  <a href="https://office.codifiedtech.id/">Open workspace</a> ·
  <a href="docs/USER_GUIDE.md">User guide</a> ·
  <a href="docs/README.md">Documentation</a>
</p>

## Orbitail at a glance

| Question  | Orbitail                                                                                                                                                     |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **What**  | An internal workspace for projects, field work, incidents, and service renewals.                                                                             |
| **Who**   | Engineers, project leads, on-call responders, and workspace administrators.                                                                                  |
| **Why**   | Keep the owner, deadline, discussion, and evidence together so the next person can pick up the work.                                                         |
| **When**  | Plan a shift, coordinate a visit, respond to an alert, submit a daily report, or renew a service.                                                            |
| **Where** | Desktop and mobile web, plus a [native Android app](apps/mobile/README.md) for field work and paging. SSH Console is desktop-only.                           |
| **How**   | Start in **My Workspace**. Assign work in **Tasks** or **Calendar**, record the outcome in **Daily activities**, then hand it off with its history attached. |

## What’s inside

| Area                           | Use it for                                                                           |
| ------------------------------ | ------------------------------------------------------------------------------------ |
| **Projects & Services**        | Delivery plans, recurring contracts, tasks, versioned documents, and meeting minutes |
| **Field Operations**           | Calendar, onsite visits, standby coverage, daily submissions, and activity reports   |
| **Alert Center**               | Endpoint monitoring, incident acknowledgement, and on-call escalation                |
| **Renewal Tracker**            | Expiry reminders, service costs, and renewal history                                 |
| **Engineering Labs**           | Calculators, reusable command runbooks, and the SSH Console                          |
| **Directory & Administration** | People, teams, clients, upstream companies, permissions, and audit history           |

## Run locally

Requires **Node 22.23+** and **pnpm 10.30.3**. From the repo root:

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open [localhost:5174](http://localhost:5174). For a local login and fictional data, see [Development](docs/DEVELOPMENT.md#first-local-sign-in).

[Architecture](docs/ARCHITECTURE.md) · [Database](docs/DATABASE.md) · [Deployment & recovery](docs/DEPLOYMENT.md) · [Contributor guide](AGENTS.md)
