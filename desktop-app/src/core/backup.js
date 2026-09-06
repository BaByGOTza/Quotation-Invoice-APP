const fs = require('node:fs');
const path = require('node:path');

function ensureDirectory(directory) {
  fs.mkdirSync(directory, { recursive: true });
  return directory;
}

function timestampForFile(date) {
  return date.toISOString().replace(/[-:]/g, '').replace('T', '-').replace(/\.\d{3}Z$/, '');
}

function backupDatabase(databasePath, driveRoot, date = new Date()) {
  const backupDirectory = ensureDirectory(path.join(driveRoot, 'Backup'));
  const destination = path.join(backupDirectory, `quotation-invoice-${timestampForFile(date)}.db`);
  fs.copyFileSync(databasePath, destination);
  return { destination, kind: 'database' };
}

function backupPdf(pdfPath, driveRoot, documentType) {
  const folderName = documentType === 'invoice' ? 'Invoices' : documentType === 'receipt' ? 'Receipts' : 'Quotations';
  const destinationDirectory = ensureDirectory(path.join(driveRoot, 'PDFs', folderName));
  const destination = path.join(destinationDirectory, path.basename(pdfPath));
  fs.copyFileSync(pdfPath, destination);
  return { destination, kind: 'pdf' };
}

module.exports = { backupDatabase, backupPdf };