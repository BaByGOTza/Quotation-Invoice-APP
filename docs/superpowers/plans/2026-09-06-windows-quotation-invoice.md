# Windows Quotation & Invoice Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a single-computer Windows quotation, invoice, and receipt application that works offline, generates PDFs, preserves revisions, and automatically backs up completed files to Google Drive for Desktop.

**Architecture:** Use an Electron desktop application with a local SQLite database as the source of truth. Store live database files outside the Google Drive sync directory; copy PDFs and timestamped database backups to `G:\My Drive\Quotation-Invoice-System` after successful saves. Keep calculation, document numbering, revision, and backup logic in focused modules independent of the UI.

**Tech Stack:** Electron, Node.js, SQLite, HTML/CSS/JavaScript renderer, PDF generation from HTML, Node built-in test runner, electron-builder for Windows packaging.

## Global Constraints

- Single Windows computer; no multi-user conflict resolution in the first release.
- Offline-first; local SQLite is authoritative.
- Google Drive for Desktop is backup-only and never hosts the live SQLite database.
- Start with a new database; do not migrate existing Google Sheet records.
- Seller is an individual not registered for VAT; VAT is always zero.
- Goods/materials and labor/services must be separate.
- Withholding tax is 3% of labor after proportional discount allocation.
- Editing preserves the document number and increments the revision.
- PDF layout must follow the supplied quotation/invoice template style.
- Do not commit or push automatically.

## File Structure

- Create: `desktop-app/package.json` - Electron scripts and dependencies.
- Create: `desktop-app/src/main.js` - Electron window lifecycle and IPC registration.
- Create: `desktop-app/src/preload.js` - Safe renderer API exposed through `contextBridge`.
- Create: `desktop-app/src/renderer/index.html` - Desktop application shell and views.
- Create: `desktop-app/src/renderer/app.js` - UI state, form events, and IPC calls.
- Create: `desktop-app/src/renderer/styles.css` - Windows app styling.
- Create: `desktop-app/src/core/database.js` - SQLite schema, migrations, and repository operations.
- Create: `desktop-app/src/core/calculations.js` - Pure goods/labor/discount/withholding calculations.
- Create: `desktop-app/src/core/documents.js` - Numbering, revisions, save workflow, and validation.
- Create: `desktop-app/src/core/pdf.js` - HTML-to-PDF rendering using the supplied template geometry.
- Create: `desktop-app/src/core/backup.js` - Local backup queue and Google Drive for Desktop file copying.
- Create: `desktop-app/tests/calculations.test.js` - Tax and discount tests.
- Create: `desktop-app/tests/documents.test.js` - Numbering and revision tests.
- Create: `desktop-app/tests/backup.test.js` - Backup queue tests using temporary folders.
- Modify: `docs/superpowers/specs/2026-09-06-windows-quotation-invoice-design.md` - Update only if implementation decisions change.

---

### Task 1: Create the Desktop Application Shell

**Files:**
- Create: `desktop-app/package.json`
- Create: `desktop-app/src/main.js`
- Create: `desktop-app/src/preload.js`
- Create: `desktop-app/src/renderer/index.html`
- Create: `desktop-app/src/renderer/app.js`
- Create: `desktop-app/src/renderer/styles.css`

**Interfaces:**
- `preload.js` exposes `window.quotationApp` with `companies`, `documents`, `saveCompany`, `saveDocument`, and `openPdf` methods.
- Renderer consumes only `window.quotationApp`; it must not access Node APIs directly.

- [ ] **Step 1: Create the Electron package manifest** with `start`, `test`, and `dist` scripts.
- [ ] **Step 2: Create the main process** with `contextIsolation: true`, `nodeIntegration: false`, and a fixed 1200x800 window.
- [ ] **Step 3: Create the preload bridge** using `contextBridge.exposeInMainWorld`.
- [ ] **Step 4: Create the renderer shell** with Dashboard, Companies, New Document, and History views.
- [ ] **Step 5: Run `npm install` and `npm start`** and verify the desktop window opens without a browser.

### Task 2: Implement the Local SQLite Data Layer and Business Rules

**Files:**
- Create: `desktop-app/src/core/database.js`
- Create: `desktop-app/src/core/calculations.js`
- Create: `desktop-app/src/core/documents.js`
- Create: `desktop-app/tests/calculations.test.js`
- Create: `desktop-app/tests/documents.test.js`

**Interfaces:**
- `calculateTotals(lines, discountType, discountValue) -> { subtotal, goodsTotal, laborTotal, discount, vat, withholdingTax, total, payable }`.
- `saveCompany(input) -> company`.
- `saveDocument(input) -> document`.
- `saveDocument` keeps `number` and increments `revision` when `id` is supplied.

- [ ] **Step 1: Write calculation tests** for goods/labor totals, fixed and percentage discounts, VAT zero, labor-only withholding, and proportional discount allocation.
- [ ] **Step 2: Implement calculations** with money rounding to two decimal places.
- [ ] **Step 3: Write document tests** for new numbering, same-number revisions, and line replacement during edits.
- [ ] **Step 4: Implement SQLite schema** for companies, documents, and document lines.
- [ ] **Step 5: Implement document save transactions** so failed writes roll back completely.
- [ ] **Step 6: Run `npm test`** and require all calculation and document tests to pass.

### Task 3: Implement Template-Style PDF Generation

**Files:**
- Create: `desktop-app/src/core/pdf.js`
- Modify: `desktop-app/src/renderer/index.html`
- Modify: `desktop-app/src/renderer/app.js`
- Modify: `desktop-app/src/renderer/styles.css`

**Interfaces:**
- `renderDocumentPdf(document, company, lines, outputPath) -> outputPath`.
- PDF output includes company header, document type/number, issue date, revision, customer block, item table, goods/labor totals, discount, subtotal, withholding tax, payable amount, note, and signature area.

- [ ] **Step 1: Create a PDF fixture test** with one goods line and one labor line.
- [ ] **Step 2: Implement HTML escaping** for all user-entered PDF values.
- [ ] **Step 3: Implement the A4 layout** based on the supplied quotation/invoice templates.
- [ ] **Step 4: Use dynamic labels**: Quotation No, Invoice No, or Receipt No based on document type.
- [ ] **Step 5: Show `document.subtotal` under Subtotal**, not `document.total`.
- [ ] **Step 6: Open the generated PDF and verify it contains the correct values and revision label.

### Task 4: Implement Automatic Google Drive for Desktop Backup

**Files:**
- Create: `desktop-app/src/core/backup.js`
- Create: `desktop-app/tests/backup.test.js`
- Modify: `desktop-app/src/main.js`
- Modify: `desktop-app/src/renderer/app.js`

**Interfaces:**
- `backupDocument({ pdfPath, databasePath, driveRoot }) -> { status, copiedFiles }`.
- `getBackupStatus() -> { pending, lastBackupAt, lastError }`.
- Backup never opens the SQLite database from the Drive folder.

- [ ] **Step 1: Write tests** for successful copy, missing Drive folder, and retry queue behavior.
- [ ] **Step 2: Implement the backup destination** at `<driveRoot>\Quotation-Invoice-System\Backup`.
- [ ] **Step 3: Copy the PDF and a timestamped SQLite snapshot** after a successful local save.
- [ ] **Step 4: Record pending backup status locally** when the Drive folder is unavailable.
- [ ] **Step 5: Retry pending backups** on application startup and after each save.
- [ ] **Step 6: Show backup status** in the Dashboard.
- [ ] **Step 7: Run `npm test`** and verify backup tests pass without requiring Google authentication.

### Task 5: Package and Verify the Windows Application

**Files:**
- Modify: `desktop-app/package.json`
- Create: `desktop-app/README.md`
- Create: `desktop-app/assets/icon.ico`

- [ ] **Step 1: Configure electron-builder** for a Windows installer and Desktop shortcut.
- [ ] **Step 2: Add first-run setup** for the local data directory and Google Drive backup path.
- [ ] **Step 3: Add a manual test checklist** covering company creation, document creation, PDF output, revision, offline save, and backup retry.
- [ ] **Step 4: Run `npm test`**.
- [ ] **Step 5: Run `npm run dist`** and install the generated Windows package.
- [ ] **Step 6: Perform the manual checklist** on the installed application.

## Verification Gates

- `npm test` passes before packaging.
- The app opens offline and can save a company and document.
- PDF generation succeeds before backup is attempted.
- Revision editing preserves document numbers.
- Backup failure does not lose locally saved data.
- The live SQLite database is never stored under Google Drive.
