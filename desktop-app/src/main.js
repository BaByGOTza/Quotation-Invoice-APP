const path = require('node:path');
const fs = require('node:fs');
const { app, BrowserWindow, ipcMain } = require('electron');
const { AppDatabase } = require('./core/database');
const { saveDocument } = require('./core/documents');
const { backupDatabase } = require('./core/backup');

let database;

function getDriveRoot() {
  return process.env.QUOTATION_DRIVE_ROOT || 'G:\\My Drive\\Quotation-Invoice-System';
}

function backupDatabaseIfAvailable() {
  const driveRoot = getDriveRoot();
  if (!fs.existsSync(path.dirname(driveRoot))) return null;
  try {
    return backupDatabase(database.filePath, driveRoot);
  } catch (error) {
    console.warn('Database backup skipped:', error.message);
    return null;
  }
}

function createWindow() {
  const window = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false }
  });
  window.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

app.whenReady().then(() => {
  database = new AppDatabase(app.getPath('userData'));
  ipcMain.handle('companies:list', () => database.listCompanies());
  ipcMain.handle('companies:save', (_event, company) => database.upsertCompany(company));
  ipcMain.handle('documents:save', (_event, input) => {
    const document = saveDocument(database, input);
    const backup = backupDatabaseIfAvailable();
    return { document, backup };
  });
  createWindow();
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
