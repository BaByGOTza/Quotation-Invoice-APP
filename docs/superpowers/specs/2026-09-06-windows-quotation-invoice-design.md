# Windows Quotation & Invoice Design

## Goal
Build a single-computer Windows desktop application for quotation, invoice, and receipt documents. The application works offline and automatically backs up generated files and database snapshots to the user's Google Drive for Desktop folder.

## Scope
- Start with a new database; do not migrate existing Google Sheet records.
- Support multiple seller companies.
- Support quotation, invoice, and receipt document types.
- Separate goods/materials from labor/services.
- Apply 3% withholding tax to labor only.
- Support fixed and percentage discounts.
- Keep the same document number when editing and increment revision numbers.
- Generate PDF files in the supplied quotation/invoice style.
- Back up PDFs and database snapshots automatically after successful saves.

## Architecture
- Windows desktop app using the existing Node.js ecosystem.
- Local SQLite database is the source of truth.
- Local application data directory stores the database, PDFs, logos, and backup queue.
- Google Drive for Desktop path is used only as a backup destination, not as the live SQLite database location.
- A backup worker copies completed PDFs and timestamped database snapshots to `G:\My Drive\Quotation-Invoice-System` when the folder is available.

## Screens
1. Dashboard: document counts, totals, recent documents, backup status.
2. Companies: create and edit seller companies, logo and folder information.
3. New document: company, document type, customer details, line items, discount, totals, save/PDF action.
4. Document history: search, open PDF, edit, create revision, show backup status.

## Data Rules
- VAT remains zero for the individual non-VAT seller workflow.
- Goods and labor totals are calculated separately.
- A discount is allocated proportionally between goods and labor before withholding tax.
- Withholding tax is `max(laborAfterDiscount, 0) * 0.03`.
- New documents receive a new number and revision zero.
- Editing an existing document retains its number and increments revision.

## Backup Rules
- Save locally first.
- Generate PDF locally.
- Mark the document as pending backup.
- Copy PDF and database snapshot to Google Drive when available.
- If Google Drive is unavailable, keep the local document and retry later.
- Never open or write the live SQLite database directly inside the Google Drive sync folder.

## Acceptance Criteria
- The application starts from a Windows Desktop shortcut without a browser or Apps Script deployment.
- A company and document can be created while offline.
- A quotation PDF is generated with the correct company, document number, revision, line items, goods/labor totals, discount, withholding tax, and payable amount.
- Editing creates a new revision PDF while preserving the document number.
- Generated files and database snapshots appear in the configured Google Drive backup folder when sync is available.
- The application clearly shows local save and backup status.
