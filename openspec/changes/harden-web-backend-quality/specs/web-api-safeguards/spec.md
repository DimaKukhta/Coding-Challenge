## Purpose

Protect authentication, employee expense data, and receipt delivery at the browser and API boundary.

## ADDED Requirements

### Requirement: Strict JSON request validation

The API MUST reject undeclared fields, invalid body shapes, and field values that violate request DTO constraints before processing JSON writes. Role and resource access checks MUST continue to apply.

#### Scenario: Payload contains an undeclared field

- **WHEN** a caller with permission submits a report write with an extra field
- **THEN** the API returns HTTP 400 and persists no changes

#### Scenario: Employee requests another employee's resource

- **WHEN** an employee requests another employee's report or receipt
- **THEN** the API denies access and returns none of the protected data

### Requirement: Bounded sign-in attempts

The API MUST limit sign-in attempts per requesting client within a configurable time window. Requests above the limit MUST receive HTTP 429 before password verification.

#### Scenario: Sign-in limit expires

- **WHEN** a client exceeds the sign-in limit and later retries with valid credentials after the window expires
- **THEN** the excess request receives HTTP 429 and the later request can sign in

### Requirement: Sign-out revokes the active session

The API MUST revoke the presented bearer session on sign-out. Expired and revoked sessions MUST receive HTTP 401 on protected routes. The browser MUST clear its cached session and account data after sign-out succeeds or the API confirms the session is already invalid.

#### Scenario: Replay of a signed-out session

- **WHEN** a user signs out and then presents that session on a protected route
- **THEN** the route returns HTTP 401 and an independent active session for the same account remains valid

### Requirement: Browser security headers

The production web entry point MUST send a Content Security Policy compatible with the report and receipt workflows. API responses MUST include content type sniffing protection. Production web and API traffic MUST use a shared HTTPS origin.

#### Scenario: Protected report and receipt workflow

- **WHEN** an authenticated browser uses the production web entry point to edit a report and download a receipt
- **THEN** the browser enforces the content policy, the receipt still downloads and its response disables content type sniffing
