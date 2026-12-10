## Purpose

Accountants review submitted reports, return them with comments in a single action, and confirm the total for each approved submission.

## ADDED Requirements

### Requirement: Assigned accountant

The shared queue MUST show the status and assigned accountant. An accountant can claim or release a report. Any accountant can complete the review.

#### Scenario: Assignment after resubmission

- **WHEN** an employee resubmits a report
- **THEN** the accountant who last returned it is assigned to it. Another accountant can also approve or return the report.

### Requirement: Return and withdrawal

A submitted report MUST be locked against direct edits. The employee can withdraw it from review. An accountant can publish comments on individual expense lines and on the report as a whole in a single action.

#### Scenario: Editing after return or withdrawal

- **WHEN** a report is withdrawn or returned
- **THEN** the employee can edit the entire report, including adding and removing expenses. For a returned report, the trip list shows its status and the number of unaddressed comments.

### Requirement: Resubmission

Resubmission MUST require the employee to address every published comment.

#### Scenario: Addressing review comments

- **WHEN** the employee replies in writing or makes a correction and marks the comment as resolved
- **THEN** the accountant sees the response next to the comment. If any comment remains unaddressed, edits are saved and resubmission is blocked.

### Requirement: Approval and reopening

An accountant MUST be able to approve the entire report without marking individual lines, after clearing any comments drafted for a return. Any accountant can return an approved report and must provide a reason.

#### Scenario: Reopening an approved report after a refund

- **WHEN** a refund is discovered after approval
- **THEN** the reason becomes a report-level comment. The employee corrects the report and resubmits it. Each approval records the GBP total regardless of any payments.

### Requirement: Decision integrity

The system MUST atomically check the status and revision when withdrawing, returning, or approving a report. Draft comments are tied to the submission and are hidden from the employee.

#### Scenario: Concurrent approval and withdrawal

- **WHEN** users simultaneously approve and withdraw the same revision
- **THEN** only the first decision succeeds. The second user sees the current state. The draft comment remains available to the accountant and is not automatically published on the next submission.

### Requirement: Unified audit log

The system MUST record history from the first submission onward, including actions, comments, responses, change types, and before and after values. The log records attachment names. The history does not support restoring earlier states.

#### Scenario: Expense deletion after first submission

- **WHEN** an expense is deleted after the first submission
- **THEN** the log retains the previous value and leaves the new value empty. When an expense is added, the previous value is empty. Actions before the first submission are excluded from the log.
