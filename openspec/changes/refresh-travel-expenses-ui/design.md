# Design

## Context

The React frontend uses Vite, CSS Modules, shared `Button` and `Field` components, and a small set of CSS variables. `TripsPage` presents both role-based lists with an assignment filter in the URL. `ReportPage` renders status, decisions, expenses, receipts, comments, and history in document order. See [the proposal](proposal.md) for the motivation.

## Goals / Non-Goals

- Establish a visual hierarchy and shared control styles across the sign-in flow and workspace.
- Make report information easy to scan while retaining accessible names, keyboard support, and a readable order on narrow screens.
- Keep authentication, reporting, review, and receipt behavior within the existing API and application contracts. Branding projects, new report features, and theme switching are outside this change.

## Decisions

### Extend the existing components

Use the current CSS Modules and add shared variables for typography, surface colors, text, spacing, borders, and focus. Extend `Button` with primary, secondary, and destructive variants. Extend `Field` to support hints and linked validation messages while preserving native input behavior. Share a status label and request feedback components where multiple screens need them.

Mantine offers a complete styled component set and supports Vite. Its adoption would introduce a provider and a broader component migration. Radix Primitives offer unstyled building blocks for complex widgets and manage details such as keyboard interaction and focus. The current screens primarily use native form inputs, links, lists, and buttons, so the baseline uses those controls with app styles. A single Radix primitive is an option if a specific widget needs focus management or keyboard interaction that the existing controls cannot provide. [Mantine Vite setup](https://mantine.dev/getting-started/?g=vite) · [Radix accessibility](https://www.radix-ui.com/primitives/docs/overview/accessibility)

### Use a consistent layout for each role

Use a light, neutral palette with the existing green accent for primary actions and clear typography for amounts and headings. Keep navigation compact and use a focused form for sign-in. Give trip lists aligned columns at desktop widths and stacked fields on mobile. Use one semantic list so focus and reading order follow the same sequence at every width. Preserve the assignment filter in the URL and keep archived drafts discoverable in the queue.

Put destination, status, dates, and the GBP total in the report header. Arrange trip details, expenses with their receipts, review comments, and history under descriptive headings. Use a single column on narrow screens. Keep the primary action near the summary or the end of its task, and visually distinguish competing actions such as saving edits and submitting the whole report.

### Preserve form and request behavior

Use React Hook Form and Zod with the shared field styles. Keep role and state predicates, mutation handlers, and query keys with their existing features. Display server rejections alongside the triggering action. For the end-date rejection, keep the date and submission message easy to find on the same screen. Keep focus indicators visible, allow long values to wrap, and check reflow and contrast against the relevant criteria. [WCAG 2.2](https://www.w3.org/TR/WCAG22/)

## Risks / Trade-offs

- Updating labels or markup can break existing selectors. Preserve useful accessible names and use role-based assertions for the intended interaction.
- Filenames, email addresses, and history snapshots can widen the layout. Use wrapping and check populated reports at 320 CSS pixels and at a desktop width.
- Restyled loading and error states can obscure a failed action. Review representative states and check that form values and actionable feedback remain visible.

## Migration Plan

Ship through the existing frontend build. The current API and database support the redesigned frontend, so rollback can redeploy the previous frontend build.
