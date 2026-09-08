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

class BackupManager {
  constructor(localDirectory, driveRoot) {
    this.driveRoot = driveRoot;
    this.queuePath = path.join(localDirectory, 'backup-pending.json');
    this.queue = this.readQueue();
  }

  readQueue() {
    try { return JSON.parse(fs.readFileSync(this.queuePath, 'utf8')); } catch { return []; }
  }

  writeQueue() {
    fs.writeFileSync(this.queuePath, JSON.stringify(this.queue, null, 2));
  }

  getStatus() {
    return { pending: this.queue.length, lastBackupAt: null, lastError: null };
  }

  isDriveAvailable() {
    return fs.existsSync(path.dirname(this.driveRoot));
  }

  queueBackup(item) {
    if (!this.queue.some(existing => existing.pdfPath === item.pdfPath && existing.databasePath === item.databasePath)) {
      this.queue.push(item);
      this.writeQueue();
    }
  }

  copy(item) {
    backupPdf(item.pdfPath, this.driveRoot, item.documentType);
    backupDatabase(item.databasePath, this.driveRoot);
  }

  backupDocument(item) {
    if (!this.isDriveAvailable()) {
      this.queueBackup(item);
      return { status: 'pending', copiedFiles: [] };
    }
    try {
      this.copy(item);
      return { status: 'completed', copiedFiles: [item.pdfPath, item.databasePath] };
    } catch (error) {
      this.queueBackup(item);
      return { status: 'pending', copiedFiles: [], error: error.message };
    }
  }

  retryPending() {
    if (!this.isDriveAvailable()) return { status: 'pending', copiedFiles: [] };
    const remaining = [];
    const copiedFiles = [];
    for (const item of this.queue) {
      try { this.copy(item); copiedFiles.push(item.pdfPath, item.databasePath); } catch { remaining.push(item); }
    }
    this.queue = remaining;
    this.writeQueue();
    return { status: remaining.length ? 'pending' : 'completed', copiedFiles };
  }
}

module.exports = { BackupManager, backupDatabase, backupPdf };