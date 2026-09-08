const path = require('node:path');
const fs = require('node:fs');
const { app, BrowserWindow, ipcMain, shell, dialog } = require('electron');
const { AppDatabase } = require('./core/database');
const { saveDocument } = require('./core/documents');
const { renderDocumentPdf } = require('./core/pdf');
const { BackupManager } = require('./core/backup');

let database;
let backupManager;

function copyDefaultLogo() {
  const source = path.join(__dirname, '..', 'assets', 'customtech-logo.jpg');
  if (!fs.existsSync(source)) return '';
  const destinationDirectory = path.join(app.getPath('userData'), 'Logos');
  fs.mkdirSync(destinationDirectory, { recursive: true });
  const destination = path.join(destinationDirectory, 'customtech-logo.jpg');
  if (!fs.existsSync(destination)) fs.copyFileSync(source, destination);
  return destination;
}

function getDriveRoot() {
  return process.env.QUOTATION_DRIVE_ROOT || 'G:\\My Drive\\Quotation-Invoice-System';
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
  backupManager = new BackupManager(app.getPath('userData'), getDriveRoot());
  backupManager.retryPending();
  const defaultLogo = copyDefaultLogo();
  if (defaultLogo) database.db.prepare("UPDATE companies SET logo_path = ? WHERE active = 1 AND (logo_path IS NULL OR logo_path = '')").run(defaultLogo);
  ipcMain.handle('companies:list', () => database.listCompanies());
  ipcMain.handle('companies:chooseLogo', async () => {
    const result = await dialog.showOpenDialog({ properties: ['openFile'], filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp'] }] });
    if (result.canceled || !result.filePaths[0]) return null;
    const logosDirectory = path.join(app.getPath('userData'), 'Logos');
    fs.mkdirSync(logosDirectory, { recursive: true });
    const destination = path.join(logosDirectory, path.basename(result.filePaths[0]));
    fs.copyFileSync(result.filePaths[0], destination);
    const extension = path.extname(destination).toLowerCase();
    const mime = extension === '.png' ? 'image/png' : extension === '.webp' ? 'image/webp' : 'image/jpeg';
    return { path: destination, dataUri: `data:${mime};base64,${fs.readFileSync(destination).toString('base64')}` };
  });
  ipcMain.handle('companies:deactivate', (_event, id) => database.deactivateCompany(id));
  ipcMain.handle('customers:list', (_event, companyId) => database.listCustomers(companyId));
  ipcMain.handle('customers:save', (_event, { companyId, customer }) => database.upsertCustomer(companyId, customer));
  ipcMain.handle('documents:list', (_event, filters) => database.listDocuments(filters));
  ipcMain.handle('documents:get', (_event, id) => {
    const document = database.findDocument(id);
    return document ? { ...document, lines: database.listDocumentLines(id) } : null;
  });
  ipcMain.handle('documents:openPdf', (_event, pdfPath) => shell.openPath(pdfPath));
  ipcMain.handle('companies:save', (_event, company) => database.upsertCompany({ ...company, logoPath: company.logoPath || copyDefaultLogo() }));
  ipcMain.handle('documents:save', async (_event, input) => {
    const document = saveDocument(database, input);
    const company = database.findCompany(document.company_id);
    const lines = database.db.prepare('SELECT category,description,quantity,unit_price,line_total FROM document_lines WHERE document_id = ?').all(document.id);
    const pdfDirectory = path.join(app.getPath('userData'), 'PDFs', `${document.type}s`);
    const pdfPath = path.join(pdfDirectory, `${document.number}-Rev${document.revision}.pdf`);
    await renderDocumentPdf({ document, company, lines, outputPath: pdfPath, BrowserWindow });
    database.db.prepare('UPDATE documents SET pdf_path = ?, backup_status = ? WHERE id = ?').run(pdfPath, 'pending', document.id);
    const backup = backupManager.backupDocument({ pdfPath, databasePath: database.filePath, documentType: document.type });
    return { document: { ...document, pdf_path: pdfPath }, backup };
  });
  createWindow();
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
