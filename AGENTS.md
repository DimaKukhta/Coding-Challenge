# OpenSpec Team

## Project Language

Use English for code comments, test descriptions and assertions, and all application-authored messages in API responses, validation errors, diagnostics, and CLI output. Preserve user-entered values in their original language.

## Backend Architecture

- Organize `backend/src/` by domain. A module owns its NestJS wiring, controllers, services, repositories, entities, DTOs, enums, mappers, internal types, and helpers. Add files and subdirectories as their code is needed. A resource with several HTTP interfaces can keep its controllers in `controllers/` and share the resource service.
- Controllers extract HTTP input, apply guards and class-based request DTO validation, and delegate to services. Services enforce business rules, call operations exported by other modules, and manage transaction boundaries. Repositories handle persistence. Map entities or query results to response DTOs, including explicit date formatting when part of the API contract.
- Keep internal types near their consumers and single-file types in the file that uses them. Declare enums used by the API next to their contracts and reuse the declarations. Place integration interfaces beside their implementations and use provider tokens to inject them. Share DTOs in a contracts package when a gateway and the core service both consume the same contract.
- Keep bootstrap and global HTTP settings in `main.ts`, module wiring in `app.module.ts`, environment parsing and validation in `config/`, and health endpoints in a technical module. Read configuration through `ConfigService`. Keep a standalone TypeORM DataSource for migration commands and apply schema changes through versioned migrations. Put only example values in `.env.example`.
- Introduce `common/` only for helpers or NestJS components that multiple modules use. Keep module-specific utilities in their owning module. Place unit specs next to the code they cover and HTTP and dependency integration tests under `backend/test/`.

### TypeORM Persistence

- Describe every application table in a `*.entity.ts` file under the owning module's `entity/` directory. Declare the columns, defaults, relations, indexes, and supported constraints. Map camelCase properties to explicit snake_case column names. Declare both the foreign key ID and the relation. Default to restrictive deletion for new relations and choose `CASCADE` or `SET NULL` explicitly when the relationship calls for it. Preserve existing deletion semantics during refactors. Use `timestamptz` for instants, `date` for calendar dates, and `numeric` for exact amounts and rates. Use `@DeleteDateColumn` when the domain requires deleted records to remain available in history. Keep API response mapping in mappers and DTOs.
- Use Repository for simple reads and writes and QueryBuilder for dynamic filters, joins, aggregates, row locks, and conditional updates. Use the transaction's EntityManager and repositories obtained from it throughout atomic operations. Use a module's exported operations when writing data it owns. Bind query values as parameters and map exposed sorting fields to known columns.
- Filter, sort, and paginate lists in PostgreSQL. Default to cursor pagination with a deterministic order, using a unique tie-breaker such as `id`. Match indexes to filters and ordering. Use a shared cursor helper when multiple modules need the same logic.
- Reserve raw SQL for PostgreSQL operations that TypeORM cannot express adequately. Keep it close to the owning operation, bind input values, and explain the reason. Parameterized PostgreSQL expressions in QueryBuilder can preserve database-side calculations and conditions.
- Keep `synchronize: false` and `migrationsRun: false` in the application. For a schema change, update the entity and use TypeORM `migration:generate` against a local database with the existing migrations applied. Review `up` and `down`, account for existing rows and backfills, and verify the migration locally. Use `migration:create` for DDL that TypeORM cannot generate. Commit entity and migration changes together, keep historical migrations independent of current entities, and run migrations as a separate deployment step.

## Choose an Execution Mode

When the user asks you to implement an OpenSpec change, identify the pending tasks in scope from `openspec/changes/<change>/tasks.md` and assess which behavior changes. Before making implementation edits or spawning agents, offer two choices for the run and give a brief recommendation tied to the tasks. If the user already specified a mode for this run, use it. Keep the chosen mode when resuming the same run.

- **Single agent.** The primary agent implements the tasks, runs the required checks, and closes verified items. For a mechanical edit with an unambiguous result, use `low` if the client lets you select a reasoning level. Recommend this mode for routine work.
- **Full agent workflow.** Run the workflow below with `qa`, `developer`, and `reviewer` for the tasks in scope. Recommend this mode when a task affects authentication and authorization, monetary calculations, data integrity, status transitions, or concurrent decisions, or when the specification or plan calls for independent acceptance testing.

Put the recommended option first and explain why it fits the work. Use the structured question tool when available (`request_user_input` in Plan mode or `request_user_input_async` when exposed by the client). Otherwise, ask in chat. Wait for the user's choice before implementing or spawning agents. If there are no pending tasks in scope, skip the question.

In both modes, run the checks specified in the task. For critical behavior in single-agent mode, the primary agent records acceptance examples before implementation and performs the implementation, test review, and verification steps below. The automated test, regression, browser, and sensitivity checks still apply where specified. If the specification or plan explicitly requires independent acceptance, leave the item open until that check passes.

Give each subagent the task number, links to relevant requirements, affected files if known, and a specific question or scenario. Use the same agent for follow-up verification. The report only needs the command, the result, the relevant error excerpt, and any information required for acceptance.

## Full Agent Workflow

1. Before implementation, `qa` records the requirement link, inputs, action, and expected result for each example. If a requirement allows multiple outcomes, the coordinator clarifies it. Then give `developer` the requirements, task context, and QA examples to use in automated tests.
2. After implementation, `reviewer` independently checks the code and automated tests against the specification. The same `qa` agent verifies observable behavior using the prepared examples and adds examples when gaps are found.
3. Send specific findings back to the author (`developer`). After fixes, `reviewer` rechecks the affected changes and `qa` reruns the affected scenarios.
4. Only the primary agent marks the item complete in `tasks.md`, after findings are resolved and required checks pass. In full agent mode, critical behavior requires a QA report confirming the task requirements. If a required check cannot be run, leave the item open and document why.

## Automated Tests for Critical Behavior

For every task affecting critical behavior, `developer` adds or updates automated tests in the repository. When fixing a defect, the developer reproduces it with a regression test and confirms that the test passes after the fix. The entire suite must run with one command documented in the project README.

For each critical scenario, `reviewer` checks the expected result against the requirement and identifies the specific fault the test should catch. Before the task is closed, `qa` runs the suite on the final version and reports the command, result, skipped scenarios, and, for each critical rule, the source of the expected result and the fault the test detects. For a complete user workflow, QA also runs the main scenario in the browser. The coordinator closes the task after the required checks pass.

When fixing a defect, `qa` runs the same regression test against the defective and fixed versions. The report identifies the assertion that failed for the expected reason and passed after the fix.

For monetary calculations, authorization, and concurrent decisions, QA spot-checks test sensitivity in an isolated copy. QA temporarily introduces a specific fault into the implementation, runs the relevant test, and records the actual reason for failure. If the test still passes or fails for an unrelated reason, the coordinator sends it back to the developer for revision.
