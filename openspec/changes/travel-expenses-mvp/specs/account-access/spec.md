## Purpose

Access permissions determine who can submit a report and who can view employees' expenses and receipts.

## ADDED Requirements

### Requirement: Sign-in and roles

The system MUST verify the email address and password. An authorized operator creates regular accounts using a command that specifies the role and office.

#### Scenario: Role-based access

- **WHEN** an employee opens another employee's report or receipt via a direct link
- **THEN** access is denied. Employees can work only with their own data. Accountants can see submitted reports from both offices and cannot create trips of their own.

#### Scenario: Access between submissions

- **WHEN** an employee withdraws a report or an accountant returns it
- **THEN** the report disappears from the active queue. Until resubmission, only the owner can access the current report data, expenses, and receipts. The server denies direct requests from accountants for that data and those files. After resubmission, accountants regain access to the current revision.

### Requirement: Development accounts

Automatic account creation MUST require explicit enablement in a dedicated development database and both distinct email addresses with their corresponding passwords.

#### Scenario: Repeated initialization of development accounts

- **WHEN** the application starts again with development accounts configured
- **THEN** only missing accounts are created. Duplicate email addresses or a role conflict cause an error. Existing account passwords are preserved.
