<p align="center">
  <img src="apps/web/public/icon-192.png" width="96" height="96" alt="Orbitail planet-cat logo">
</p>

<h1 align="center">Orbitail Enterprise</h1>
<p align="center"><strong>Run IT projects, field work, and on-call from one workspace.</strong></p>
<p align="center">
  <a href="https://office.codifiedtech.id/">Open workspace</a> ·
  <a href="docs/USER_GUIDE.md">User guide</a> ·
  <a href="docs/README.md">Documentation</a>
</p>

Orbitail gives engineers, project leads, and on-call teams a shared view of who owns the work, what’s due, and what happened last. Assign a task, schedule a visit, and log the outcome with evidence so the next person can pick it up without chasing context.

Open **My Workspace** in your browser to see what’s next. In the field, use mobile web or the [Android app](apps/mobile/README.md), which includes the on-call pager.

## Inside the workspace

- **Projects & Services** — Plan delivery and manage recurring contracts, tasks, documents, and meeting minutes.
- **Daily Operations** — Schedule visits and standby coverage, log work, and submit activity reports.
- **Alert Center** — Monitor endpoints, acknowledge incidents, and escalate to the next responder.
- **Renewal Tracker** — Track expiries, costs, and renewal history.
- **Engineering Labs** — Run calculators, reuse command runbooks, and connect through the desktop SSH Console.
- **Directory & Administration** — Manage people, teams, clients, upstream companies, and access; review the audit history.

## Run locally

Requires **Node 22.23+** and **pnpm 10.30.3**. From the repo root:

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open [localhost:5174](http://localhost:5174). For a local login and fictional data, see [Development](docs/DEVELOPMENT.md#first-local-sign-in).

[Architecture](docs/ARCHITECTURE.md) · [Database](docs/DATABASE.md) · [Deployment & recovery](docs/DEPLOYMENT.md) · [Contributor guide](AGENTS.md)
