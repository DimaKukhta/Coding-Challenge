# Proposal

## Why

The web app and API have automated tests, but the repository has no pull request checks for code quality, secrets, or vulnerable dependencies. The API accepts extra fields in request bodies, and sign-in attempts have no rate limit.

## What Changes

- Add staged-file checks and full CI checks for formatting, lint, types, production builds, and unused code.
- Run the existing suite against PostgreSQL 17 and Chromium in CI. Generate and verify the OpenAPI contract for the web app.
- Scan for committed secrets, audit production dependencies, run static security analysis, and configure Dependabot.
- Reject undeclared fields in JSON requests, limit sign-in attempts, revoke sessions at sign-out, and add security headers to the API and production web entry point.
- Document GitHub merge checks, review expectations, deployment settings, and security finding remediation.
- **BREAKING** Requests with undeclared JSON fields will receive HTTP 400. Excessive sign-in attempts will receive HTTP 429.

## Capabilities

### New Capabilities

- `web-api-safeguards` defines JSON validation, sign-in rate limiting, session revocation, and HTTP security headers.
- `repository-quality-gates` defines local checks, CI jobs, and the conditions for merging web and backend changes.

### Modified Capabilities

## Impact

- Root npm scripts and tooling, React and NestJS source, Playwright and PostgreSQL test setup, API contract artifacts, and GitHub Actions.
- Applies to the browser web app and NestJS backend. Deployment and GitHub Ruleset verification require the target environment and repository access.
