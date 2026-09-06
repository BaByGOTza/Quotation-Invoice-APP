# Quotation Invoice Google Drive Implementation Plan

> **For agentic workers:** Execute this plan inline with focused validation after each task.

**Goal:** Build a Google Apps Script web app for one user managing multiple companies, quotations, invoices, and receipts with non-VAT calculations and Google Drive storage.

**Architecture:** Google Apps Script serves an HTML web app. Google Sheets stores companies, customers, documents, and document lines. Google Drive stores one folder tree per company and generated PDFs. A small pure JavaScript calculation module defines discount and non-VAT totals so the business rule can be tested locally.

**Tech Stack:** Google Apps Script, HTML/CSS/vanilla JavaScript, Google Sheets/Drive APIs, Node.js built-in test runner.

## Global Constraints

- Seller is a Thai individual person who is not VAT registered.
- VAT is not charged or shown; net total is subtotal minus discount.
- One Google account/Drive is used; each company has a separate folder tree.
- Documents are quotation, invoice, and receipt.
- Logo is stored per company and shown in the document header.
- Do not add external runtime dependencies.

---

### Task 1: Calculation rules

**Files:**
- Create: `src/calculations.js`
- Create: `tests/calculations.test.js`
- Create: `package.json`

- [ ] Write tests for line totals, percentage discount, fixed discount, and non-VAT net total.
- [ ] Run `node --test tests/calculations.test.js`; confirm it fails because the module is missing.
- [ ] Implement `calculateDocumentTotals(lines, discountType, discountValue)` returning `{ subtotal, discount, vat: 0, total }`.
- [ ] Run the focused test again and confirm it passes.

### Task 2: Apps Script backend

**Files:**
- Create: `apps-script/Code.gs`
- Create: `apps-script/README.md`

- [ ] Add `doGet`, `setupSystem`, `getBootstrapData`, `saveCompany`, `saveDocument`, and `generateDocumentPdf`.
- [ ] Create Sheets tabs for `Companies`, `Customers`, `Documents`, and `DocumentLines`.
- [ ] Create Drive folders per company: `Logos`, `Quotations`, `Invoices`, `Receipts`, `Attachments`.
- [ ] Persist company and document records with generated IDs and per-company document numbers.
- [ ] Generate PDF HTML without VAT and store the PDF in the matching company folder.

### Task 3: Web app UI

**Files:**
- Create: `apps-script/Index.html`

- [ ] Add company selector, dashboard metrics, document type selector, customer fields, line-item editor, discount controls, and document save/print actions.
- [ ] Use the CUSTOMTECH SOLUTIONS logo path when configured for a company.
- [ ] Calculate preview totals in the browser with VAT fixed at zero.
- [ ] Call Apps Script server methods and show success/error states.

### Task 4: Verification documentation

**Files:**
- Modify: `apps-script/README.md`

- [ ] Document how to create the Apps Script project, set `ROOT_FOLDER_ID` and `SPREADSHEET_ID` script properties, run `setupSystem`, and deploy the web app.
- [ ] Run the local calculation tests and a syntax check for JavaScript files.
- [ ] Report any Google Apps Script-only verification that requires the user's Google account.
