# Travel Expenses Architecture

## Context

The web application stores the current state of each report and records its history from the first submission onward. London and Minsk share one accounting queue. The local setup supports development.

## Goals / Non-Goals

The MVP covers recording expenses, reviewing reports, and viewing the approved total. Deployment, payouts, exports, OCR, email, email verification, 2FA, and password recovery are deferred.

## Decisions

| Entity | Relationships and data |
|---|---|
| User | Unique email address, password hash, role, and office with the Europe/London or Europe/Minsk time zone |
| Report | One record per trip, owner, destination, dates, notes, status, assigned accountant, revision number, and submission ID |
| Expense | Belongs to a report. Payment date, description, original amount and currency, creation date in the office time zone, exchange rate, rate publication date, and amount in pence |
| Attachment | Belongs to an expense. Private key, original filename, validated type, and size |
| Comment | Linked to a report and submission, and optionally to an expense. Author, text, publication status, and response. A reference to a deleted expense line retains its ID and description |
| Event | Report, actor, event type, and before and after values. Approval events include the amount in GBP |

An explicit development flag enables account initialization only in a dedicated database. `DEFAULT_EMPLOYEE_EMAIL`, `DEFAULT_EMPLOYEE_PASSWORD`, `DEFAULT_ACCOUNTANT_EMAIL`, and `DEFAULT_ACCOUNTANT_PASSWORD` come from a local `.env` file outside Git. Validate both credential pairs and check for conflicts before writing. Store only password hashes. Regular accounts are created with a separate command.

The server uses the same currency list for both offices (GBP, BYN, EUR, and USD). Original amounts are passed through the API as decimal strings. The server requires positive amounts with up to two decimal places. The API and database schema should agree on the technical limit for the amount field.

Store the exchange rate as a decimal. Frankfurter v2 receives the currency codes and the original calendar date on which the expense was created in the office time zone. Store the requested date and the rate date returned by the service. Cache rates by currency pair and requested date. Return distinct reasons for awaiting a rate when the service fails temporarily or has no data. The server uses decimal arithmetic to calculate GBP amounts, rounds each line to pence using half-up rounding, and sums the resulting integer pence values.

Store trip and payment dates as calendar dates. The server determines the current date in the office time zone to validate the payment date and check whether submission is available.

Storage supports saving a file and returning its key, opening it, and deleting it. The initial implementation uses a private directory. When replacing a file, write the new file first, commit the new reference, and then delete the old file. If the database write fails, remove the new file. Failed cleanup can be retried by key.

The owner can edit draft and returned reports. Withdrawal makes a submitted report editable again. After withdrawal or return, the report leaves the active queue and the server allows only the owner to read the current data and receipts until resubmission. Withdrawal preserves the record of the first submission, so auditing continues. Withdrawal after resubmission preserves published comments and the requirement to address them. Accountants' draft comments are stored separately from published comments.

When a review is completed, a conditional update checks the report ID, status, and expected revision. The same short transaction updates the revision, assignment, audit log, and publication of comments. The revision number prevents stale actions even when the report returns to the same status. Saving a draft comment does not block withdrawal.

### Backend

Organize `backend/src/` around domain modules. Keep `main.ts` for NestJS bootstrap and global HTTP settings and `app.module.ts` for wiring configuration, database access, health checks, and domain modules. Keep the migration CLI DataSource and versioned migrations in `database/`.

| Module | Responsibility |
|---|---|
| `accounts/` | Account creation, developer account initialization, credentials, and account persistence. |
| `access/` | Sign-in, session persistence, authentication guards, and the authenticated account exposed to callers. Use account operations published by the accounts module. |
| `reports/` | Trip reports, expenses, exchange rates, totals, and submission. Keep report and expense persistence, HTTP DTOs, response mapping, and domain types with this module. |
| `health-check/` | Liveness, readiness, and build identity for infrastructure. |

Controllers extract HTTP input, apply authentication guards and request DTO validation, and delegate to services. Services enforce ownership and state rules, coordinate module operations, and set transaction boundaries. Repositories own persistence queries, including the report row locks and exact-decimal SQL calculations. Map persistence results to response DTOs while preserving the existing date, amount, and null representations. Keep module-owned types and helpers next to their consumers.

### TypeORM Persistence

Describe the existing PostgreSQL schema in module-owned `entity/*.entity.ts` files. Accounts own users, access owns sessions, and reports owns reports, expenses, attachments, review comments, report events, and the exchange rate cache. Register the same entity metadata in the application and migration CLI. Preserve existing column names, data types, defaults, indexes, constraints, and deletion rules. Review comments retain the expense ID and description as historical data after the expense row is deleted.

Use TypeORM repositories for simple reads and writes and QueryBuilder for joins, aggregates, row locks, and conditional writes. Obtain repositories and query builders from the supplied transaction manager for every operation in a transaction. Preserve the visibility predicates, submission locks, rollback of submission when audit logging fails, and atomic development account initialization. Keep amount and exchange rate arithmetic in PostgreSQL `numeric`, round each line before summing, and preserve the API representations for amounts and dates. Use parameterized PostgreSQL expressions inside QueryBuilder where needed. Keep any raw SQL that TypeORM cannot express adequately beside the operation, with a reason.

Set `synchronize: false` and `migrationsRun: false`. Apply existing migrations in a separate step. This refactor models the deployed schema and preserves migration history. After applying the existing migrations to a fresh PostgreSQL database, the TypeORM schema diff should produce no unexpected DDL. For later schema changes, update the entity, generate and review the migration, and verify both directions locally.

### API and Database Configuration

NestJS loads settings through `ConfigService` from `@nestjs/config`. The API port and PostgreSQL settings are validated when read. The API and migration CLI share a TypeORM configuration function using `DB_*`, and tests use a separate set of `TEST_DB_*` settings. The migration CLI reads settings via `ConfigService` without starting the HTTP server. Environment variables take precedence over values in `.env`.

### API Health Checks

The health-check module exposes `GET /api/health/live`, `GET /api/health/ready`, and `GET /api/health/version`. Liveness depends on the running HTTP process alone. Readiness uses the shared TypeORM connection to check PostgreSQL with `SELECT 1`. Keep `GET /api/health` as a compatibility route backed by the same readiness check. Resolve the build version or Git SHA once at startup and return it from the version endpoint.

### Frontend

- **React 19, TypeScript in strict mode, and Vite.** Build a client-side SPA for the private application with a separate NestJS REST API. Client-side rendering is sufficient for the MVP. Build with a Node.js LTS release compatible with the selected Vite version. Pin dependency versions in the lockfile.
- **React Router and TanStack Query.** React Router handles navigation and direct links to reports. TanStack Query handles loading, caching, and refreshing API data. Store queue filters in the URL and keep UI state in components. Refresh report data and related lists after a report changes.
- **React Hook Form and Zod.** Use them for trip and expense forms. Client-side validation provides early feedback. The server validates data and permissions and calculates and returns the GBP total. Use a shared typed REST API client with error handling.
- **CSS Modules and semantic HTML.** Use shared CSS variables for colors, spacing, and typography. Provide field labels, visible focus, keyboard controls, and clear error messages for forms and primary actions.
- **Development and checks.** Vite proxies `/api` requests to NestJS. The checks include ESLint with React Hooks rules and type checking. Vitest and React Testing Library verify form and component behavior. Playwright verifies end-to-end scenario 4.4 in a browser with NestJS and a test PostgreSQL database.

Organize `frontend/src/` by responsibility.

| Path | Responsibility |
|---|---|
| `main.tsx` | Start the application and set up root providers. |
| `routes/` | Connect URLs and route parameters to screens and apply navigation guards using the current session and role. The API enforces access to reports and files. |
| `features/` | Keep screens, forms, validation, and feature-specific hooks together. Start with `auth/`, `shell/`, and `trips/`. The shell owns the application layout, menu, and notifications. Keep CSS Modules next to their components. |
| `ui/` | Keep reusable controls such as buttons, fields, tables, and dialogs here. A shared text field accepts its value and change handler from the caller. The feature form owns its fields, validation, and submission. |
| `styles/` | Define shared design tokens and base styles. |
| `api/` | Own the HTTP client, request and response types, and endpoint functions. Feature hooks call these functions and handle screen-specific filtering and table data. |

## Risks / Trade-offs

- Employees can still enter expenses when Frankfurter is unavailable. Users initiate retries, with no background connectivity checks.
- Storing only current files limits reconstruction of earlier submissions. The audit log retains the approved amount and subsequent changes.
- If writing to the audit log fails, the entire decision transaction rolls back. Concurrent attachment operations must respect the total limit of five files.
