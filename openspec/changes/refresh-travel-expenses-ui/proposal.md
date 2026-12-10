# Refresh the Travel Expenses UI

## Why

The current interface presents trip lists, expenses, and review actions with little visual hierarchy. Employees and accountants need to find the report status, GBP total, and next action quickly on desktop and mobile.

## What Changes

- Give the sign-in screen, application shell, trip list, review queue, and report screens a consistent visual language and responsive layout.
- Make report status, assignment, outstanding comments, and the next available action easy to scan. Group report details, expenses, receipts, comments, and history into recognizable sections.
- Standardize form controls, action priorities, and feedback for loading, empty, error, and pending states.
- Define browser acceptance criteria for narrow screens, keyboard operation, contrast, and the existing employee and accountant flows.

## Capabilities

### New Capabilities

- `expense-workspace-ui` covers the presentation, responsive layout, and accessible navigation of the employee and accountant workspace.

### Modified Capabilities

## Impact

The work is scoped to the React frontend, component styles, and browser coverage. Existing API contracts, data, URLs, role permissions, and report decisions are compatibility requirements.
