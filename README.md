<p align="center">
  <img src="apps/web/public/icon-192.png" width="96" height="96" alt="Orbitail planet-cat logo">
</p>

<h1 align="center">Orbitail Enterprise</h1>
<p align="center"><strong>Run IT projects, field work, and on-call from one workspace.</strong></p>
<p align="center">
  <a href="https://orbitail.codifiedtech.id/">Try the demo</a> ·
  <a href="docs/USER_GUIDE.md">User guide</a> ·
  <a href="docs/README.md">Documentation</a>
</p>

Orbitail gives engineers, project leads, and on-call teams a shared view of who owns the work, what’s due, and what happened last. Assign a task, schedule a visit, and log the outcome with evidence so the next person can pick it up without chasing context.

Open **My Workspace** in your browser to see what’s next. In the field, use mobile web or the [Android app](apps/mobile/README.md), which includes the on-call pager.

The demo uses fictional records. Notifications and uploads are disabled.

## Feature map

| Feature                         | What you can do                                                                                            | Where to start                                                                                                                           |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| **Projects & services**         | Plan milestones, track delivery, and manage recurring service contracts.                                   | [Projects & services](docs/USER_GUIDE.md#it-projects-and-services) → open a project                                                      |
| **Tasks**                       | Assign owners and collaborators, set deadlines, update status, or move cards on a project board.           | [Tasks](docs/USER_GUIDE.md#tasks-and-assignment) → **Mine** or **Team**                                                                  |
| **Calendar & onsite duty**      | Schedule meetings, dispatch engineers to a site, and plan standby coverage.                                | [Onsite duty](docs/USER_GUIDE.md#onsite-duty-and-calendar) → **Plan visit**                                                              |
| **Daily activities & reports**  | Log actual work with evidence, submit the day for review, and export weekly or monthly reports.            | [Daily activities](docs/USER_GUIDE.md#daily-activities) → **Add activity**                                                               |
| **Documents & meeting minutes** | Share versioned files with controlled access, or draft, finalize, and export meeting minutes.              | [Project → Documents](docs/USER_GUIDE.md#project-documents) or [Event → Minutes of Meeting](docs/USER_GUIDE.md#onsite-duty-and-calendar) |
| **Alert Center**                | Monitor endpoints, acknowledge incidents, and escalate to the next on-call responder.                      | [Alert Center](docs/USER_GUIDE.md#alert-center) → **Active alerts**                                                                      |
| **Renewal Tracker**             | Set expiry reminders, record costs, renew a service, and review earlier periods.                           | [Renewal Tracker](docs/USER_GUIDE.md#renewal-tracker) → **Records**                                                                      |
| **Engineering Labs**            | Compare estimates, reuse commands and runbooks, or open a desktop SSH session.                             | [Engineering Labs](docs/USER_GUIDE.md#engineering-labs) → **Calculators**, **Command Cookbook**, or **SSH Console**                      |
| **Directory & administration**  | Manage people, teams, clients, upstream partners, and workspace access. Review account and change history. | [Directory or Administration](docs/USER_GUIDE.md#settings-and-administration)                                                            |

**A typical handover:** schedule an onsite visit, link it to a project task, then record the outcome from the event. The next engineer can open the task and see what was done and what still needs attention.

## Run locally

Requires **Node 22.23+** and **pnpm 10.30.3**. From the repo root:

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open [localhost:5174](http://localhost:5174). For a local login and fictional data, see [Development](docs/DEVELOPMENT.md#first-local-sign-in).

[Architecture](docs/ARCHITECTURE.md) · [Database](docs/DATABASE.md) · [Deployment & recovery](docs/DEPLOYMENT.md) · [Contributor guide](AGENTS.md)
