# Orbitail contributor guide

## Start here

- Use Node 22.23+ and pnpm 10.30.3 from the root. `pnpm dev` starts Vite on 5174 and Wrangler on 8787. Keep local data under `apps/api/.wrangler`. See [local development](docs/DEVELOPMENT.md).
- Keep [README.md](README.md) focused on the product and quick start. Put detailed workflows and technical references under [docs/](docs/README.md); keep signing and device procedures with the [Android app](apps/mobile/README.md).

## Implementation

- `packages/shared/src/index.ts` owns the core record contracts, pure business rules, and settings defaults. Update affected contracts, schema, handlers, clients, and relevant checks together. See [architecture](docs/ARCHITECTURE.md).
- Validate inputs in the Worker. Check the **stored** record's authorization and observed version before writing. Batch the record, normalized children, notifications, and audit entry. Never interpolate request-controlled identifiers into SQL.
- Preserve history by archiving, cancelling, or deactivating. Never rewrite applied migrations. Generate and review SQL with `pnpm db:generate`; use custom Drizzle migrations for SQLite triggers. Regenerate `apps/api/worker-configuration.d.ts` with `pnpm --filter api bindings` after binding changes. See [database](docs/DATABASE.md).
- Use Ant Design tokens, existing work-queue components, and relative `/api` URLs. Keep page actions outside scroll regions. Preserve keyboard access and local scrolling; account for light/dark themes, reduced motion, and tablet widths. Keep calendar, chart, and Gantt dependencies lazy. See [design](docs/DESIGN.md).

## Verification and releases

- Use the [verification commands](docs/DEVELOPMENT.md#verification-and-maintenance) appropriate to the change and the requested scope. When the task is coding-only, do not run builds, login tests, full suites, or E2E. Report any verification you did not run.
- Run signed Android builds sequentially on the signing host with the [sideload wrapper](apps/mobile/README.md#build-on-the-signing-host). It limits the build to four CPUs and 2.5 GiB of RAM.
- Update the relevant architecture, database, design, or operations docs with significant changes.
- Keep authentication material out of record projections, settings, logs, socket payloads, and commits. Keep local, demo, and production data and credentials separate. Remote seeding, migrations, deployments, and signed releases require explicit authorization; follow the [deployment guide](docs/DEPLOYMENT.md).
