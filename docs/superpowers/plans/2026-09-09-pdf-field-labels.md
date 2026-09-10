# PDF Field Labels Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add clear prefixes to unlabeled company and customer fields in every generated PDF.

**Architecture:** Keep the change in the shared `buildDocumentHtml(document, company, lines)` renderer so quotations, invoices, receipts, and withholding certificates inherit the same output. Extend the existing document HTML test with populated company/customer values and assertions for the new labels.

**Tech Stack:** Node.js, Electron HTML-to-PDF renderer, Node built-in test runner.

## Global Constraints

- Keep the public `buildDocumentHtml` API unchanged.
- Preserve HTML escaping for all user-provided company and customer values.
- Do not change database schema, renderer forms, or document data flow.
- Keep phone and email on separate lines in the PDF.

---

### Task 1: Add failing PDF label assertions

**Files:**
- Modify: `desktop-app/tests/documents.test.js` in the existing escaped invoice HTML test
- Test: `desktop-app/tests/documents.test.js`

- [ ] Populate the existing company fixture with a phone and email, and add customer contact/company/address fields to the document fixture.
- [ ] Add assertions that the generated HTML contains `Seller:`, `Address:`, `Tel:`, `E-mail:`, `Contact:`, `Customer E-mail:`, `Company:`, and `Address:` labels with their values.
- [ ] Run `node --test desktop-app/tests/documents.test.js` and confirm the new assertions fail because the renderer currently emits unlabeled fields.

### Task 2: Implement labels in the shared PDF HTML renderer

**Files:**
- Modify: `desktop-app/src/core/pdf.js` in `buildDocumentHtml`

- [ ] Change the company metadata markup to label seller name, address, phone, and email while retaining the existing tax ID label.
- [ ] Change the customer block to label contact name, email, company, and address while retaining the existing tax ID label.
- [ ] Use `escapeHtml` for every value and `<br>` between each labeled field.

### Task 3: Verify the focused PDF slice

**Files:**
- Verify: `desktop-app/src/core/pdf.js`
- Verify: `desktop-app/tests/documents.test.js`

- [ ] Run `node --test desktop-app/tests/documents.test.js` and confirm all tests pass.
- [ ] Run `node --check desktop-app/src/core/pdf.js` and `git diff --check`.
- [ ] Confirm the diff is limited to the PDF renderer, its focused test, and this implementation plan.
