# Travel Expenses

Local setup for the travel expenses API.

## Run

Requires Node.js 24 LTS (24.15 or later in the 24.x line) and PostgreSQL 17. Docker Compose starts a local database with settings from `.env.example`.

```sh
cp .env.example .env
npm ci
docker compose up -d --wait db
npm run build
npm run db:migrate
npm start
```

Set the API port with `PORT`.

The API and migrations read `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, and `DB_PASSWORD`. To use an existing PostgreSQL server, provide your values and skip starting the container. If you have an older `.env` containing a connection URL, split its parameters into separate fields as shown in `.env.example`. Provide the password as-is without URL encoding.

Node.js loads `.env` at startup. The API, migrations, and tests read settings through `ConfigService`. Environment variables override `.env`. An empty required field produces an error naming the setting. Ports must be integers from 1 to 65535.

`npm run db:migrate` applies new migrations to the built code. Subsequent runs skip migrations that have already been applied.

## API health

| Route                     | Response                                                                                                     |
| ------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `GET /api/health/live`    | HTTP 200 with `{"status":"ok"}` while the HTTP server is running.                                            |
| `GET /api/health/ready`   | HTTP 200 with `{"status":"ok"}` when PostgreSQL responds to `SELECT 1`. Returns HTTP 503 if the query fails. |
| `GET /api/health`         | Compatibility route with the same response as `/api/health/ready`.                                           |
| `GET /api/health/version` | HTTP 200 with the build identity in the `version` field.                                                     |

Liveness and version remain available if PostgreSQL fails after startup. Set `BUILD_VERSION` to the release version or Git SHA when starting a deployed build. If the setting is empty or omitted, the API reports the version from `package.json`. The API reads the version once at startup.

## Create accounts

After building and running migrations, an operator with access to the target database can create a production account:

```sh
npm run account:create -- --email person@example.com --role employee --office Europe/Minsk
```

Supported roles are `employee` and `accountant`. Supported offices are `Europe/London` and `Europe/Minsk`. The command prompts for a password without displaying it in the terminal. For automation, a password can be passed as a single line on standard input from a secure source. The database stores a password hash. Email addresses are stored in lowercase with surrounding whitespace removed.

Local development accounts are created at API startup only when `ENABLE_DEV_ACCOUNTS=true`. Use a separate PostgreSQL database for development, such as `travel_expenses` from the Compose `db` service. Set `DEV_ACCOUNTS_DB_HOST`, `DEV_ACCOUNTS_DB_PORT`, and `DEV_ACCOUNTS_DB_NAME` to the host, port, and name of that database. All three values must match `DB_HOST`, `DB_PORT`, and `DB_NAME`. In the local `.env`, configure both pairs: `DEFAULT_EMPLOYEE_EMAIL` / `DEFAULT_EMPLOYEE_PASSWORD` and `DEFAULT_ACCOUNTANT_EMAIL` / `DEFAULT_ACCOUNTANT_PASSWORD`. Both accounts default to `Europe/London`. Subsequent startups create only missing records and preserve existing passwords. Enabling this initialization with `NODE_ENV=production` prevents the API from starting.

## Sign-in rate limit

`POST /api/auth/sign-in` allows 10 attempts per client in a rolling 60-second window by default. Successful and failed attempts both count. IPv4 clients are tracked by address and IPv6 clients by /64 subnet. Excess attempts return HTTP 429 before credential lookup, with `Retry-After` in seconds. Rejected attempts leave the window unchanged.

Set `SIGN_IN_RATE_LIMIT` to change the number of attempts and `SIGN_IN_RATE_WINDOW_MS` to change the window in milliseconds. Both settings take positive integers. The counters live in the API process and reset when it restarts. Deploy a single API replica. Before running multiple replicas, configure a shared throttler store with atomic counters and expiry across replicas.

Leave `TRUSTED_PROXY_IPS` empty for direct access. The API uses the socket peer address in that mode. Behind a reverse proxy, list the exact IPv4 or IPv6 addresses of the trusted proxy hops, separated by commas. For a single same-host reverse proxy connecting over IPv4 loopback, use `TRUSTED_PROXY_IPS=127.0.0.1` and restrict access to the API listener to that proxy. Express walks the chain from the socket peer to the first untrusted address. Configure the public edge to discard inbound forwarding headers and set `X-Forwarded-For` from the client connection. Each subsequent trusted hop appends its immediate peer. Keep the API listener private so requests cannot bypass the trusted edge.

## Automated tests

Start a separate test PostgreSQL database with `docker compose up -d --wait db-test`, or configure an existing test database using `TEST_DB_HOST`, `TEST_DB_PORT`, `TEST_DB_NAME`, `TEST_DB_USER`, and `TEST_DB_PASSWORD`. All five fields are required for tests. The test database user must be allowed to create schemas. The migration test creates and drops its own temporary schema.

Install the Playwright browser once with `npx playwright install chromium`. To use an existing Google Chrome installation, set `PLAYWRIGHT_CHANNEL=chrome`.

Run the complete test suite with one command:

```sh
npm test
```

Tests apply a migration to an empty schema, verify that reapplying it is safe, read the relation chain from a receipt to its report owner, and check that PostgreSQL rejects a missing parent record. HTTP tests check all four health routes with PostgreSQL available and with a simulated connection failure after startup.

Configuration tests verify that environment variables override `.env`, required-field and port errors are reported, and test-database settings remain independent.

Account tests verify password hashing, initialization restrictions, preservation of existing passwords, rollback on conflicts, and concurrent initialization.

The Playwright test starts Vite and NestJS with a temporary PostgreSQL schema and receipt directory. It exercises withdrawal, return, correction, and resubmission as an employee and two accountants. It also checks direct report and receipt access, draft comment visibility, and stale approval rejection. To run just this scenario, use `npm run build && npm run test:e2e`.

With Caddy on `PATH` and ports 8080 and 8443 free, repeat the browser suite against the production build and the example HTTPS proxy:

```sh
npm run build && npm run build:web
PLAYWRIGHT_PRODUCTION=1 npm run test:e2e -- --workers=1
```

This run uses a temporary local certificate and accepts it in the test browser. It checks the HTTP redirect, CSP enforcement, and photo and PDF receipt flows over the shared HTTPS origin.

## Local quality checks

Run `npm run quality` from the repository root to verify formatting, lint, TypeScript, import boundaries, unused code, and both production builds. This command needs no running database or browser.

| Command                    | What it does                                                                                                     |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `npm run format`           | Applies Prettier to application and test files, project configs, and this README.                                |
| `npm run format:check`     | Checks the same files without writing changes.                                                                   |
| `npm run lint`             | Runs type-aware Oxlint and the web ESLint checks, including React Hooks rules.                                   |
| `npm run lint:web`         | Runs the web ESLint checks on their own.                                                                         |
| `npm run typecheck`        | Checks the backend and web TypeScript projects without emitting build output.                                    |
| `npm run check:boundaries` | Checks that the web and backend avoid cross-imports and that repositories stay private to their backend domains. |
| `npm run check:unused`     | Checks for unused files, exports, and dependencies with Knip.                                                    |
| `npm run build`            | Compiles the backend into `dist/`.                                                                               |
| `npm run build:web`        | Type-checks the web project and builds it into `frontend/dist/`.                                                 |

### Pre-commit hook

Run `npm ci`, install [Gitleaks 8.30.1 or later](https://github.com/gitleaks/gitleaks/releases/tag/v8.30.1) on your `PATH`, then enable the repository hook once per clone.

```sh
git config --local core.hooksPath .githooks
```

The hook scans staged changes with Gitleaks and redacts secret values in its output. It then uses lint-staged to check formatting, type-aware Oxlint, and the web ESLint rules on matching staged files. Unstaged edits in partially staged files are restored after the checks. Fix any reported issues, stage the intended changes, and retry the commit. Run `npm run check:staged` to repeat the staged formatting and lint checks independently of Gitleaks.

## Web application

With the API running, start the Vite development server with `npm run dev:web`.
Open the local address printed by Vite and sign in with an account created above.
When using a custom API port, export the same `PORT` in the shell that starts Vite.

Add a receipt from an existing expense in an editable report. The browser compresses JPEG and PNG photos up to 20 MB and uploads PDFs up to 5 MB as selected. The API accepts up to five files per expense and 5 MB per file. Uploads go to the private directory configured by `RECEIPT_STORAGE_DIR`, which defaults to `.receipts` under the API working directory.

Users who can view a report can download its receipts. The download endpoint
`GET /api/reports/:reportId/expenses/:expenseId/receipts/:receiptId` requires a
bearer session and checks access to the report. The owner can replace or remove
receipts on editable reports. Replacement keeps the same receipt link.

If file cleanup fails, the API logs the private storage key. To retry cleanup,
verify that the key has no reference in `attachments.storage_key`, then remove
the corresponding file from `RECEIPT_STORAGE_DIR`.

## Production HTTPS deployment

Build the API and web app with `npm run build` and `npm run build:web`. Apply `npm run db:migrate` as a separate deployment step. Run the API on the same host as Caddy with `NODE_ENV=production`, `ENABLE_DEV_ACCOUNTS=false`, and `TRUSTED_PROXY_IPS=127.0.0.1`. Set `RECEIPT_STORAGE_DIR` to a persistent private directory writable by the API service account.

Use [the example Caddyfile](deploy/Caddyfile) with a DNS name pointing at the server and ports 80 and 443 reachable for automatic certificate provisioning and HTTP redirects. Set `TRAVEL_WEB_HOST` to the hostname, `TRAVEL_WEB_ROOT` to the absolute path of `frontend/dist`, and `TRAVEL_API_PORT` to the API's loopback port if it differs from 3000. Validate with `caddy validate --config deploy/Caddyfile` and load that file in the Caddy service with the same environment. Caddy serves the built app and forwards `/api` on the same HTTPS origin. It sends CSP for the web app, sets HSTS on the HTTPS origin, and supplies the client IP to the API from the connection at the public edge.

Supply `DB_PASSWORD` and the database connection settings to the API and migration runner through the deployment platform's secret injection or a service-manager environment file outside the checkout with owner-only access. Keep the Caddy service environment limited to its proxy and web-root settings. Provision account passwords through the interactive CLI prompt or a secure stdin source. Keep request bodies and `Authorization` headers out of API and proxy diagnostics.

### Report audit history

Open the **Report history** section of a report you can view, or request `GET /api/reports/:id/history` with an authorized bearer session. History shows the action, actor, and timestamp. It records submission and review actions, records before and after values for applicable changes after the first submission, and includes the approved GBP total on approval. The API applies report access rules to history. Operators with database access can inspect stored events in `report_events` by `report_id`.
