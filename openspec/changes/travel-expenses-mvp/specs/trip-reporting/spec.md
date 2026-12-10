## Purpose

An employee collects expenses in one report per trip and can see a reproducible total in GBP.

## ADDED Requirements

### Requirement: Report submission

Each trip MUST have one report. Drafts allow incomplete details and future trips. Submission requires a destination, start date, and end date. Notes are optional. Start and end dates are calendar dates. The end date cannot precede the start date.

#### Scenario: Submitting a completed trip

- **WHEN** the end date has arrived in the employee's office time zone and the required fields are filled in
- **THEN** the employee can submit even a one-day trip with no expenses and a total of £0.00. Before that date, the report is available as a draft.

### Requirement: Expense line

An expense MUST include a payment date, description, positive amount, and payment currency. GBP, BYN, EUR, and USD are available to both offices. A single report can contain multiple currencies. The original amount allows up to two decimal places. The payment date cannot be later than the current calendar date in the employee's office time zone. There is no limit on how far in the past a trip or payment can be.

#### Scenario: Validating the payment date and amount

- **WHEN** an employee enters 12.50 BYN and a payment date no later than today in their office time zone
- **THEN** those fields pass validation. Amounts of 0.00 BYN and 12.505 BYN, as well as future payment dates, are rejected with the corresponding error message.

#### Scenario: Payment date outside the trip and expense refunds

- **WHEN** a valid payment date falls outside the trip dates
- **THEN** both the employee and the accountant see a warning. The actual payment date is saved and submission is allowed. A partial refund reduces the amount, and a full refund removes the expense line.

### Requirement: Recording exchange rates

The application MUST store the original amount and currency, the Frankfurter exchange rate in GBP per unit of the original currency, the requested date, the rate date returned by the service, and the result in GBP. The exchange rate for GBP is 1 and requires no external request.

#### Scenario: Weekend exchange rate

- **WHEN** Frankfurter returns Friday's rate of 0.25 GBP per 1 BYN for an expense of 100.00 BYN entered on Sunday
- **THEN** the application stores Sunday as the requested date and Friday as the rate date, and displays £25.00.

#### Scenario: Exchange rates when editing an expense

- **WHEN** an employee edits an expense
- **THEN** changing the amount uses the saved rate. Changing the currency uses the rate for the original creation date of the expense in the employee's office time zone. Editing the payment date, description, or receipt does not change the rate.

### Requirement: Unavailable exchange rate

The application MUST cache exchange rates by currency pair and requested date. When a rate is unavailable, the application saves the expense and its attachments, marks the expense as awaiting a rate, and blocks submission until conversion is complete. The message distinguishes a temporary service failure from a response indicating no data for the currency pair on the requested date.

#### Scenario: Retrying an unavailable exchange rate

- **WHEN** the employee requests a retry or attempts to submit the report
- **THEN** the application requests missing exchange rates for the original dates. If the request fails, the report remains editable. Once the conversion is complete, the employee sees the total and confirms submission.

### Requirement: Displaying the total

The report MUST show the original amount, currency, exchange rate, and GBP amount for each expense line. The total is the sum of the rounded line amounts.

#### Scenario: Summing rounded expense amounts

- **WHEN** two expense lines of 40.50 BYN each convert to £10.125 at a rate of 0.25 GBP per 1 BYN
- **THEN** each line displays £10.13 and the total is £20.26.
