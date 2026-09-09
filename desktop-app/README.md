# Quotation & Invoice Desktop

Offline-first Windows app for one computer. The live SQLite database stays on the local machine. PDFs and timestamped database snapshots are copied to `G:\My Drive\Quotation-Invoice-System` when Google Drive for Desktop is available.

## First Run

1. Install Google Drive for Desktop and make sure `G:\My Drive` is available.
2. Start the app and create the seller company first.
3. Create a quotation, invoice, or receipt with goods and labor lines.
4. Use History to open a PDF or edit a document. Editing preserves the document number and creates the next Revision.

The local source of truth is stored under Electron's Windows `userData` directory by default. During installation, the NSIS installer asks where to store the live SQLite database; the selected folder contains `quotation-invoice.db`. The live SQLite file is never opened from Google Drive. When Drive is unavailable, the document and PDF remain local and a pending backup is retried on the next application start or save.

## Development

The workspace path contains `&`, so use the alias below when installing native dependencies or running Electron from PowerShell:

```powershell
subst Q: "C:\Application\Quotaion & Invoice"
Set-Location Q:\desktop-app
npm install
npm start
npm test
```

## Windows Installer

```powershell
Set-Location Q:\desktop-app
npm run dist
```

The installer is emitted under `desktop-app/dist` and creates Desktop and Start Menu shortcuts.

The installer also includes a database location page. If no location is selected or the setting is unavailable, the app falls back to Electron's default `userData` directory. Existing databases are not moved automatically.

## Manual Verification Checklist

- Add or update a company.
- Create a quotation with one goods line and one labor line.
- Confirm the preview applies 3% withholding only to labor.
- Save and open the generated PDF from History.
- Edit the document and confirm the number stays the same while Revision increases.
- Disconnect or hide Google Drive, save a document, then reconnect and relaunch to verify pending backup retry.

## Linked Documents and Monitoring

- Create an Invoice from a Quotation using the source-document selector; customer and line items are copied automatically.
- Create a Receipt from an Invoice, including partial or multiple payments.
- Attach the customer-provided 50 ทวิ file (PDF, JPG, or PNG) to each Receipt; the app stores a copy locally and keeps it linked to the receipt.
- Use the Overview tab to see documents waiting for the next step: Invoice, Receipt, or 50 ทวิ.
- The normal flow is one Quotation to one Invoice. Additional Invoices remain supported through the same linked-document model for exceptional cases.
