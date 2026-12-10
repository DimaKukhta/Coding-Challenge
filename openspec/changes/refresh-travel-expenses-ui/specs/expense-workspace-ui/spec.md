# Expense Workspace UI

## Purpose

Give employees and accountants a readable, accessible workspace for finding, preparing, and reviewing trip expense reports on desktop and mobile.

## ADDED Requirements

### Requirement: Scannable report lists

The trip list and review queue MUST show each destination, trip dates, and a text status. The review queue MUST show the assigned accountant or unassigned state. Returned trips MUST show the number of unaddressed comments in the employee list.

#### Scenario: Finding a returned trip

- **WHEN** an employee opens a trip list that contains a returned report
- **THEN** the destination opens the report and the row shows the dates, returned status, and unaddressed comment count together.

#### Scenario: Filtering the review queue

- **WHEN** an accountant selects an assignment filter
- **THEN** the selected filter stays visible and reports in the result show their assignment. An empty result explains that the selected filter has no matches.

### Requirement: Report summary and actions

The report MUST group the destination, dates, status, and GBP total in an identifiable summary. It MUST present available actions with clear priority and distinct sections for trip details, expenses and receipts, review comments, and history when present.

#### Scenario: Reviewing a corrected report

- **WHEN** an accountant opens a submitted report with expenses and published comments
- **THEN** the summary shows the total and status, approval is visually prominent among review actions, and the accountant can locate the receipts and responses by section.

#### Scenario: Editing a returned report

- **WHEN** the owner opens a returned report
- **THEN** the correction and response controls are visible in their relevant sections, and submitting the report is distinguishable from saving edits.

### Requirement: Clear form and request feedback

Forms MUST provide visible labels and associate field errors with the affected controls. Screens MUST distinguish loading, empty, and failure states. Pending actions MUST provide feedback and prevent repeat submission of the same action while its request is in flight.

#### Scenario: Submission is rejected

- **WHEN** an employee tries to submit a report before the trip end date
- **THEN** the reason appears near the submit action, is announced to assistive technology, and the employee can continue editing the report.

#### Scenario: Sign-in is rejected

- **WHEN** a user submits invalid credentials
- **THEN** the form displays the error and remains available to retry.

### Requirement: Responsive and accessible operation

The sign-in screen, lists, and report screens MUST provide access to their content and actions from 320 CSS pixels through desktop widths without horizontal page scrolling. Interactive controls MUST have accessible names and visible keyboard focus. Text and controls MUST meet the applicable WCAG 2.2 AA contrast requirements. Status and errors MUST be understandable from text.

#### Scenario: Opening a report on a narrow screen

- **WHEN** an employee or accountant opens a report at 320 CSS pixels with long notes, filenames, or history entries
- **THEN** the contents stay readable and report actions remain reachable within the page width.

#### Scenario: Navigating with a keyboard

- **WHEN** a user signs in and navigates to report actions using the keyboard
- **THEN** focus follows the reading order, remains visible, and the available controls can be operated without a pointer.
