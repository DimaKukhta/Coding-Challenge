## Purpose

Infrastructure can check whether the API process is alive, whether it can accept traffic, and which build is running.

## ADDED Requirements

### Requirement: API liveness

`GET /api/health/live` MUST return HTTP 200 with `{"status":"ok"}` when the running HTTP process handles the request. Liveness MUST be independent of PostgreSQL and external services.

#### Scenario: PostgreSQL fails while the API is running

- **WHEN** PostgreSQL becomes unavailable after the API starts
- **THEN** the liveness endpoint continues to return HTTP 200 with `{"status":"ok"}`.

### Requirement: API readiness

`GET /api/health/ready` MUST check the application's PostgreSQL connection. The existing `GET /api/health` endpoint MUST provide the same readiness result and preserve its success response.

#### Scenario: PostgreSQL is available

- **WHEN** the PostgreSQL check succeeds
- **THEN** both readiness endpoints return HTTP 200 with `{"status":"ok"}`.

#### Scenario: PostgreSQL is unavailable

- **WHEN** the PostgreSQL check fails after the API starts
- **THEN** both readiness endpoints return HTTP 503.

### Requirement: API build identity

`GET /api/health/version` MUST return HTTP 200 with a JSON object whose `version` field identifies the running build by its version or Git SHA. The response MUST be independent of PostgreSQL and external services.

#### Scenario: Identifying the deployed build

- **WHEN** the version endpoint is requested for a build with a known version or Git SHA
- **THEN** the response identifies that build, including while PostgreSQL is unavailable.
