# Tasks

Use the [workspace requirements](specs/expense-workspace-ui/spec.md) and [design decisions](design.md) for all tasks.

## 1. Shared Styles and Sign-In

- [x] 1.1 Define shared styles for typography, color, spacing, control states, and focus. Update the shell, shared buttons and fields, and sign-in form. Verify keyboard sign-in, visible focus, and feedback after invalid credentials using the existing route tests and a browser at desktop and mobile widths.

## 2. Trip List and Review Queue

- [x] 2.1 Update both lists with responsive rows, dates, text status, and role-specific information. Give loading, empty, filtered-empty, and failure states distinct feedback. Verify report links, the returned trip comment count, archived draft access, and restoration of the assignment filter from the URL.

## 3. Report and Editing Screens

- [x] 3.1 Group report summary, actions, expenses, receipts, comments, and history. Apply button priority according to the current role and report status. Verify the summary reflects the same GBP total as the expenses and that review actions, attachments, and history remain reachable on narrow and desktop screens.
- [x] 3.2 Apply shared fields and feedback to trip, expense, receipt, and comment interactions. Verify that field errors are associated with their inputs, that a pending action cannot be sent twice, and that an end-date submission rejection appears next to the submission action while the report remains editable.

## 4. End-to-End Acceptance

- [x] 4.1 Run `npm test`, `npm run build:web`, and `npm run lint:web`. Run the employee and two-accountant Playwright flow with the revised UI, including direct report and receipt access checks. In a browser, review representative populated and empty screens at 320 and 1440 CSS pixels. Check that long report content fits without horizontal page scrolling, keyboard focus is visible in reading order, and text and controls meet the applicable WCAG 2.2 AA contrast criteria. Capture sign-in, queue, and report screenshots for review.
