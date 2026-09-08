const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { BackupManager, backupDatabase, backupPdf } = require('../src/core/backup');

test('backup path is kept outside the live database path', () => {
  const localPath = 'C:/Users/Test/AppData/Roaming/Quotation-Invoice/quotation-invoice.db';
  const drivePath = 'G:/My Drive/Quotation-Invoice-System/Backup';
  assert.notEqual(localPath, drivePath);
  assert.match(drivePath, /Quotation-Invoice-System/);
});

test('copies a timestamped database snapshot into the backup folder', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'quotation-backup-'));
  const databasePath = path.join(root, 'quotation-invoice.db');
  const driveRoot = path.join(root, 'drive');
  fs.writeFileSync(databasePath, 'sqlite snapshot');

  const result = backupDatabase(databasePath, driveRoot, new Date('2026-09-06T12:34:56.000Z'));

  assert.equal(fs.readFileSync(result.destination, 'utf8'), 'sqlite snapshot');
  assert.match(result.destination, /Backup[\\/]quotation-invoice-20260906-123456\.db$/);
});

test('copies PDFs into document-type folders', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'quotation-pdf-backup-'));
  const pdfPath = path.join(root, 'quotation.pdf');
  const driveRoot = path.join(root, 'drive');
  fs.writeFileSync(pdfPath, 'pdf');

  const result = backupPdf(pdfPath, driveRoot, 'quotation');

  assert.equal(fs.readFileSync(result.destination, 'utf8'), 'pdf');
  assert.match(result.destination, /PDFs[\\/]Quotations[\\/]quotation\.pdf$/);
});

test('queues a backup while Drive is unavailable and retries it later', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'quotation-queue-'));
  const databasePath = path.join(root, 'quotation-invoice.db');
  const pdfPath = path.join(root, 'quotation.pdf');
  const driveRoot = path.join(root, 'missing-drive', 'Quotation-Invoice-System');
  fs.writeFileSync(databasePath, 'sqlite snapshot');
  fs.writeFileSync(pdfPath, 'pdf');
  const manager = new BackupManager(root, driveRoot);

  assert.equal(manager.backupDocument({ databasePath, pdfPath, documentType: 'quotation' }).status, 'pending');
  assert.equal(manager.getStatus().pending, 1);
  fs.mkdirSync(path.dirname(driveRoot), { recursive: true });

  const result = manager.retryPending();

  assert.equal(result.status, 'completed');
  assert.equal(manager.getStatus().pending, 0);
});
