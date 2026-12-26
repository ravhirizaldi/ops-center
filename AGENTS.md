# OPS CENTER contributor guide

- Use Node 22.23+ and pnpm 10.30.3 from the root. Start both local processes with `pnpm dev`. Vite uses 5174, Wrangler 8787. Keep local-only data in `apps/api/.wrangler`.
- `packages/shared/src/index.ts` owns the public record contracts, pure business rules and settings defaults. Change those alongside the Drizzle schema, handlers, UI and relevant tests. Keep authentication material out of record projections, settings, logs and socket messages.
- Validate untrusted input in the Worker. Check the **existing** owner and version before changing a record. Batch the write, normalized children, notifications and audit entry. Never concatenate request-controlled identifiers into SQL.
- Preserve history: archive, cancel or deactivate. Never rewrite applied migrations. Run `pnpm db:generate` for schema changes and review the SQL. Use custom Drizzle migrations for SQLite triggers. Regenerate `apps/api/worker-configuration.d.ts` with `pnpm --filter api bindings` after binding changes.
- Use Ant Design tokens, existing work-queue components and relative `/api` URLs. Keep page actions outside scroll regions. Check light/dark themes and tablet widths. Keep scheduling, chart and Gantt dependencies lazy.
- Before handing off, run `pnpm format:check`, `pnpm lint`, `pnpm test`, `pnpm build` (includes typecheck and local packaging), and `pnpm e2e` against a seeded development database for UI changes. Maintain architecture, database and operations docs alongside significant changes.
- Never seed remote data, commit credentials or deploy without explicit authorization.
