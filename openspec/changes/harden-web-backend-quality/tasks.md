# Tasks

## 1. Local quality checks

- [x] 1.1 Add Prettier, type-aware Oxlint, both TypeScript checks, and existing React Hooks rules to documented npm commands. Apply the baseline and verify both production builds and full quality checks pass.
- [x] 1.2 Configure dependency-cruiser and Knip with the real framework, migration, generator, CLI, and test entry points. Run both checks and verify a deliberately disallowed import is reported in an isolated copy.
- [x] 1.3 Add and document the staged-file hook and Gitleaks setup. Verify in a disposable repository that staged formatting, lint, and synthetic secret findings are caught and partially staged work is preserved.

## 2. Application safeguards

- [x] 2.1 Enforce fixed-body DTOs using Nest validation while preserving domain constraints. Verify HTTP success, invalid body shapes and fields, no access, and cross-owner denial. Confirm a rejected write makes no database change.
- [x] 2.2 Limit sign-in attempts and document thresholds, trusted proxies, and shared storage requirements. Verify normal sign-in, HTTP 429 before password lookup, forwarded-header handling, and recovery after the window.
- [x] 2.3 Revoke the current session on sign-out and wire the React flow. Verify expiry, revocation, isolation between sessions, and browser sign-out. Verify an unsuccessful sign-out can be retried.
- [x] 2.4 Apply API security headers and supply a same-origin production web proxy example with HTTPS and CSP. Document production secret injection and report audit history. Verify real HTTP response headers and the built web app's report and receipt flows under the policy.

## 3. Contract and CI

- [ ] 3.1 Generate the OpenAPI specification and web client with stable output. Verify the contract against the real HTTP app and run generation twice to check that it leaves the committed artifacts unchanged. Run the existing browser flow with the generated client.
- [ ] 3.2 Add the `quality` and `tests` jobs using locked installs, PostgreSQL 17, and Chromium. Run the commands used by CI, including `npm test`, clean and upgrade migration coverage, and contract drift detection. Validate the workflow configuration.
- [ ] 3.3 Add the PR `security` job, scheduled production audit, and Dependabot. Verify redacted Gitleaks output with a synthetic fixture. Scan staged files or the full Git history as applicable. Run the npm audit and pinned Semgrep checks. Document exact finding exceptions with rationale, owner, and review date.
- [ ] 3.4 Document the GitHub Ruleset, required review, and PR evidence for sensitive changes. Verify the workflow publishes the three required statuses on a hosted PR and that an authorized maintainer can confirm the rule blocks merging on a failed check.
