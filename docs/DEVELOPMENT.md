# Local development

Run commands from the repository root with Node 22.23+ and pnpm 10.30.3. Local emulation does not require a Cloudflare login or production credentials.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Vite serves [localhost:5174](http://localhost:5174) and proxies `/api` (including `/api/live`) to Wrangler at `127.0.0.1:8787`. Startup applies outstanding local D1 migrations. Local D1, R2, KV, and Durable Object state persist under `apps/api/.wrangler/state` across restarts.

## First local sign-in

After the local migrations have run, open a second terminal and choose one:

- **Sample workspace:** `pnpm db:seed` adds fictional records to local D1. Read `apps/api/.wrangler/demo.json` locally for the generated administrator login. Demo members such as `arif` share the local password. Re-running the seed retains existing records and passwords.
- **Empty workspace:** `pnpm bootstrap your.username` creates an administrator only if the user table is empty. Save the generated password securely and change it after signing in. There is no self-registration endpoint.

If the dev servers have not started yet, run `pnpm db:migrate:local` before either command. Do not reuse local passwords or share the login file.

## Verification and maintenance

Use the checks relevant to the change and the approved scope.

| Command                                      | Purpose                                                                              |
| -------------------------------------------- | ------------------------------------------------------------------------------------ |
| `pnpm format:check` / `pnpm format`          | Check or apply Prettier formatting                                                   |
| `pnpm lint` / `pnpm lint:fix`                | Check or apply ESLint fixes                                                          |
| `pnpm typecheck`                             | Regenerate Wrangler bindings and check TypeScript                                    |
| `pnpm test`                                  | Run Vitest with isolated Workers bindings                                            |
| `pnpm exec playwright install chromium`      | Install the browser for UI tests                                                     |
| `pnpm e2e`                                   | Exercise the browser against seeded local D1; tests create local records and history |
| `pnpm build`                                 | Typecheck, build Vite assets, and package the Worker with Wrangler's dry run         |
| `pnpm db:generate` / `pnpm db:migrate:local` | Generate SQL or apply committed migrations locally                                   |

Local dev does not run the scheduled timer automatically. Request `http://localhost:8787/cdn-cgi/local/scheduled` to invoke it against local bindings.

Production migrations and releases follow the [deployment guide](DEPLOYMENT.md) and require explicit approval.
