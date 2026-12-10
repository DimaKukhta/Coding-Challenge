# Travel Expenses

## Why

Employees in London and Minsk need a shared way to submit trip expenses to accounting. Accountants need to see the original amounts and receipts, request clarification, and confirm the total in GBP.

## What Changes

- Employees maintain one report per trip, attach receipts, and submit the report for review.
- The application calculates the GBP amount for each line using a recorded exchange rate.
- Accountants in both offices share a review queue, comments, and decision history.
- Infrastructure can check API liveness, readiness, and build version independently.

## Capabilities

### New Capabilities

- `account-access` covers sign-in, account creation, and access permissions.
- `trip-reporting` covers business trips, expenses, and the total in GBP.
- `receipt-storage` covers attachments and secure file access.
- `report-review` covers review, corrections, resubmission, and history.
- `service-health` covers liveness, readiness, build identity, and compatibility with the existing readiness endpoint.

### Modified Capabilities

## Impact

The change introduces a web application, a database, private file storage, and a Frankfurter integration. The local setup is intended for development.
