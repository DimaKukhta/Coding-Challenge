# Implementation Plan

## Automated Acceptance Tests

Add tests to the repository as part of the corresponding task. When preparing the local setup (1.1), document one command in the README to run the entire suite. For each critical scenario, follow the workflow in the root `AGENTS.md`. QA derives the expected result from the requirements before implementation, and the reviewer identifies the fault the test catches. Required MVP coverage includes the following scenarios.

- **Access (1.2–1.3, 3.2).** Verify repeated account initialization, role permissions, and denied access when requesting another employee's draft or receipt via a direct link. For the same receipt, verify that the owner receives the file and another employee is denied access.
- **Calculations (2.1–2.3).** Verify the currency list, that the original amount is positive and has the allowed precision, weekend rate selection, temporary service failure, and missing data for the requested date. Use fixed responses from the exchange rate service. Two lines of 40.50 BYN at a rate of 0.25 must yield £10.13 each and a total of £20.26.
- **Receipts (3.1–3.2).** Verify limits on file size, type, and count, preservation of the previous receipt when replacement fails, and file cleanup after deletion.
- **Decisions and history (4.1–4.4).** Verify status transitions, comment visibility, resubmission conditions, and the history of approved amounts. In a database-backed test, submit two decisions for the same revision concurrently and verify that one decision and its corresponding audit log entry are committed. Verify that a stale revision is rejected.

For task 4.4, add an end-to-end Playwright test with NestJS and a test PostgreSQL database. During acceptance testing, QA also runs the scenario specified in the task in a browser using the appropriate roles.

## 1. Access and Data

- [x] 1.1 Prepare the local setup and schema described in design.md. Verify that an empty database can be created and that the relationships between owners, expenses, and attachments work.
- [x] 1.1a Move the `GET /api/health` controller into a dedicated `HealthModule` and import it into `AppModule`. Verify HTTP 200 with `{"status":"ok"}` when PostgreSQL is available and HTTP 503 when a database query fails after the API starts.
- [x] 1.1b Move API, TypeORM migration, and test PostgreSQL configuration to `ConfigService`. Preserve separate `DB_*` and `TEST_DB_*` settings, precedence of environment variables over `.env`, and validation of required fields and ports. Verify local startup, migrations, and the full test suite.
- [x] 1.2 Implement the account creation command and development account initialization. Verify repeated startup, missing settings, and email and role conflicts.
- [x] 1.3 Implement sign-in and server-side access checks. Test with two employees from different offices and two accountants, and verify that access to another employee's draft is denied.

## 2. Trips and GBP

- [x] 2.1 Implement trip and expense forms. Verify that incomplete drafts and future trips can be saved, an empty report can be submitted starting on the end date in the employee's office time zone, a future payment date is rejected, and a valid payment date outside the trip triggers a warning. Verify the available currencies and rejection of zero amounts and amounts with too many decimal places.
- [x] 2.2 Integrate Frankfurter v2 and the cache. Verify that the requested date and the rate date are stored for a weekend lookup, that changing the currency updates the rate, and that submission retries missing rates. For a temporary failure and missing data, verify distinct messages, retention of attachments, and blocked submission until conversion is complete.

## Priority Refactors

Complete these tasks in the listed order before resuming feature work. Task IDs remain stable. **Complete 2.7 before 2.3, 2.6, receipts, and review.**

- [x] 2.5 Reorganize `backend/src/` according to the Backend section of `design.md`. Extract the report scenarios and transactions from `ReportsController` into a service and move persistence queries into a repository. Use class-based HTTP DTOs and map responses to the existing API shapes. Give `accounts/` ownership of account operations and `access/` ownership of sessions and authentication. Verify API contracts, migrations, the full test suite, report access by role and owner, per-line rounding, and report submission.
- [x] 2.4 Reorganize `frontend/src/` according to the Frontend section of `design.md`. Keep bootstrap and providers in `main.tsx`. Move routing and navigation guards to `routes/` and split the existing screens, forms, and session logic across `features/auth`, `features/shell`, and `features/trips` according to their responsibilities. Move reusable controls to `ui/`, shared tokens and base styles to `styles/`, and typed endpoint requests to `api/`. Run the full test suite, web build, and frontend lint. In a browser, verify sign-in, allowed and denied access through direct report links, and editing a trip and its expenses as the owner.
- [x] 2.7 Refactor backend persistence according to the TypeORM Persistence section of `design.md`. Model the existing tables in their owning modules and register the entities with NestJS and the migration CLI. Move accounts and sessions first, then reports, expenses, and the exchange rate cache to Repository and QueryBuilder operations using the transaction-scoped EntityManager where applicable. Preserve database and HTTP behavior, including the existing cascade rules and historical references. Apply the existing migrations to an empty PostgreSQL database and verify that the TypeORM schema diff proposes no unexpected DDL. Verify reads and writes against data created with the existing migrations before the refactor. Run the full suite, including repeated and concurrent account initialization, session expiry, owner and role access, rate cache and retries, exact GBP rounding (£10.13 per line and £20.26 in total for two lines of £10.125 before rounding), and rollback when recording a submission event fails.

## Trips and GBP (continued)

- [x] 2.3 Display line amounts and the total. Verify a partial refund, £0.00, and the calculation for two lines of £10.125 each before rounding.

## Service Health

- [x] 2.6 Implement the liveness, readiness, and build version routes in the `health-check/` module according to `specs/service-health/spec.md`. Keep `/api/health` compatible. Add HTTP tests with PostgreSQL available and with a simulated connection failure after startup. Verify HTTP 503 on both readiness routes, continued liveness and version responses, and the reported build identity. Document the routes in the README and run the full suite.

## 3. Receipts

- [x] 3.1 Implement image selection and compression and PDF uploads. Verify the 20 MB and 5 MB limits, content type validation, and an attempt to upload a sixth file.
- [x] 3.2 Connect local storage through an interface and provide a protected route for reading files. Verify access via a direct link, a failed replacement, and cleanup after deletion.

## 4. Review and History

- [x] 4.1 Implement the queue, assignment, withdrawal, and approval. Use a concurrency test to verify that only one of two decisions is saved.
- [x] 4.2 Implement draft and published comments, returning a report with all comments in one action, and responses. Verify returning an empty report, the count of unresolved comments, and blocked resubmission when a comment is unaddressed.
- [x] 4.3 Implement the audit log from the first submission onward and reopening of approved reports. Verify before and after values, file replacement, and both approved totals.
- [x] 4.4 Run an end-to-end scenario that covers withdrawal, return, correction, resubmission, and approval by a different accountant. After withdrawal and after return, verify that the report disappears from the active queue, the owner retains access, and accountants are denied access via direct links to the report and receipt. After resubmission, verify that access is restored, that draft comment visibility follows the access rules, and that an action against an old revision is rejected.
