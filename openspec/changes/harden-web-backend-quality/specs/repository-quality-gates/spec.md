## Purpose

Give contributors fast local feedback and require repeatable evidence of quality and security before merging web and backend changes.

## ADDED Requirements

### Requirement: Staged source checks

The local pre-commit hook MUST check staged source files for formatting and lint violations and detect secrets in staged changes. It MUST preserve unstaged work in partially staged files.

#### Scenario: Partially staged file

- **WHEN** a contributor has staged and unstaged changes in the same source file
- **THEN** the hook checks the staged source and preserves the unstaged changes

### Requirement: Full checks for every pull request

Every pull request MUST publish `quality`, `tests`, and `security` job results. Quality MUST verify formatting, lint, types, production builds, and unused code. Tests MUST exercise migrations, real PostgreSQL, the browser, and generated API contract drift. Security MUST check PR commits for secrets, analyze source code, and audit production dependencies at the high threshold.

#### Scenario: Pull request violates a required check

- **WHEN** a pull request contains a formatting error, a failing integration test, or a new secret finding
- **THEN** the corresponding named status fails and the configured branch rule prevents merging

### Requirement: Dependency monitoring and review

The project MUST audit production dependencies on a schedule and configure automated update proposals for npm packages and CI actions. The merge policy MUST require review and record applicable checks, risks, and agreed exceptions.

#### Scenario: Dependency audit fails after merging

- **WHEN** a dependency in the default branch has an advisory at or above the configured threshold
- **THEN** a subsequent scheduled production audit reports a failing check
