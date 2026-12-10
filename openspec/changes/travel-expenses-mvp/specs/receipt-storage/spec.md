## Purpose

Attachments support individual expenses and are accessible only to users with access to the corresponding report.

## ADDED Requirements

### Requirement: Upload limits

An expense MUST allow zero to five JPEG, PNG, or PDF attachments. Missing receipts require no explanation.

#### Scenario: Enforcing upload limits

- **WHEN** a user selects a photo larger than 20 MB, a PDF larger than 5 MB, or a sixth attachment
- **THEN** the application rejects the file. The application checks each photo's size before reading it and compresses accepted photos locally while preserving legibility. The server accepts only files of 5 MB or less.

### Requirement: Secure storage

The system MUST check permissions before opening an attachment and delete a replaced file after successfully saving the change.

#### Scenario: Failed receipt replacement and file cleanup

- **WHEN** a receipt replacement fails to save
- **THEN** the previous receipt remains available. After a successful replacement or deletion, the previous file is removed from storage.
