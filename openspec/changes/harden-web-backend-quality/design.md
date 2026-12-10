# Design

## Context

The root npm lockfile serves both the React/Vite web app and NestJS API. The project already uses Node's test runner with real PostgreSQL schemas, Vitest with Testing Library, and Playwright. The browser sends bearer tokens through a relative `/api` URL. The API stores only token hashes and enforces expiry, and report history records actors and actions.

## Goals / Non-Goals

Keep the current development entry points and test runner coverage while adding repeatable checks for contributors and GitHub. Scope covers the browser web app and API. OTP, password recovery, webhooks, and container publishing have no corresponding feature in the current project. Adopt the shared-origin deployment model for the existing bearer flow.

## Decisions

1. Use Prettier, type-aware Oxlint, the existing React Hooks ESLint rules, and TypeScript builds. Enforce domain boundaries with targeted dependency-cruiser rules for imports across web, backend, and private repositories. Make Knip aware of Nest modules, TypeORM migrations loaded by glob, CLI scripts, and test config. Use a staged-file runner for the local hook and keep full type checks, builds, and graph analysis in CI.
2. Keep the existing test runners and make `npm test` the suite entry point. CI provides PostgreSQL 17 and Chromium. Retain the tests for clean and upgrade migrations, real HTTP access and input validation, and concurrent report operations. Add HTTP and browser coverage for the new safeguards.
3. Generate OpenAPI with Nest Swagger and generate a typed client with Orval. Use a deterministic generation entry point with no production credentials. Preserve bearer headers, structured API errors, multipart uploads, and receipt downloads. Commit generated artifacts and have CI detect drift. Add an oasdiff check if the API acquires independent consumers and a compatibility commitment.
4. Require the three PR jobs on every change without path-based skipping. Use a read-only token, pin external actions to reviewed immutable SHAs, and avoid privileged workflows on fork code. Scan the incoming Git range with Gitleaks and redact findings. Run a baseline scan of staged files when there is no commit history and scan all refs once history exists. Run production npm audit in PRs and on a schedule. Configure Dependabot for npm and GitHub Actions. Use Semgrep with pinned TypeScript rules so PR analysis can run independently of GitHub Code Security availability.
5. Add Nest ValidationPipe with class-validator and class-transformer for fixed JSON DTOs. Keep office date checks, state rules, and object ownership in the domain, and keep file validation in the multipart path. Preserve the current generic rejection of incorrect credentials. Use the existing scrypt password hashes and document their parameters.
6. Apply `@nestjs/throttler` to sign-in. Start with ten attempts per client per 60 seconds with validated configuration. Keep counters in process for the documented single-replica deployment. Require shared counters before operating multiple replicas. Trust forwarded client IPs only through the documented trusted proxy chain, and test that arbitrary forwarded headers cannot bypass the limiter.
7. Revoke the current token by deleting its hash-scoped session row. Keep the current browser storage and bearer transport. Show a retryable sign-out error on transient failure. Configure Helmet for API responses, and document a same-origin HTTPS proxy configuration serving the built web app with a CSP. Check image and receipt flows under the policy. Review logs and environment examples for credential exposure and document how to supply production secrets and inspect existing report audit history.

## Risks / Trade-offs

- Initial format and lint fixes can touch many files. Keep those changes mechanical so reviewers can distinguish security behavior changes.
- Decorators, migrations, and framework entry points may appear unused to static analysis. Configure actual entry points and review findings before removing any code.
- A new content policy can interfere with receipt previews. Verify the built app in Chromium with the policy enabled.
- Rate limit counters reset on restart in single-replica mode. Shared counters are a deployment prerequisite for multiple replicas.
- GitHub checks and enforcement cannot be verified locally. The repository currently has neither commits nor a Git remote.

## Migration Plan

Land repository checks and application changes after local validation. Run hosted CI on a PR before making the job statuses required in the target GitHub Ruleset. Configure the production proxy and HTTPS origin before release. Session revocation reuses the existing schema, so no migration is expected. If the application changes must be reverted, deploy the previous build. Sessions already revoked remain deleted.
