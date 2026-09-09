const path = require('node:path');
const fs = require('node:fs');
const { app, BrowserWindow, ipcMain, shell, dialog } = require('electron');
const { AppDatabase } = require('./core/database');
const { getDatabaseDirectory } = require('./core/database-location');
const { saveDocument, createDocumentFromSource, createAttachmentFromSource } = require('./core/documents');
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

function readLogoDataUri(logoPath) {
  if (!logoPath || !fs.existsSync(logoPath)) return null;
  const extension = path.extname(logoPath).toLowerCase();
  const mime = extension === '.png' ? 'image/png' : extension === '.webp' ? 'image/webp' : 'image/jpeg';
  return `data:${mime};base64,${fs.readFileSync(logoPath).toString('base64')}`;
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
  window.maximize();
  window.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

app.whenReady().then(() => {
  const userDataDirectory = app.getPath('userData');
  database = new AppDatabase(getDatabaseDirectory(userDataDirectory));
  backupManager = new BackupManager(userDataDirectory, getDriveRoot());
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
    return { path: destination, dataUri: readLogoDataUri(destination) };
  });
  ipcMain.handle('companies:chooseSignature', async () => {
    const result = await dialog.showOpenDialog({ properties: ['openFile'], filters: [{ name: 'Signature images', extensions: ['png', 'jpg', 'jpeg', 'webp'] }] });
    if (result.canceled || !result.filePaths[0]) return null;
    const signaturesDirectory = path.join(app.getPath('userData'), 'Signatures');
    fs.mkdirSync(signaturesDirectory, { recursive: true });
    const destination = path.join(signaturesDirectory, path.basename(result.filePaths[0]));
    fs.copyFileSync(result.filePaths[0], destination);
    return { path: destination, dataUri: readLogoDataUri(destination) };
  });
  ipcMain.handle('companies:readLogo', (_event, logoPath) => readLogoDataUri(logoPath));
  ipcMain.handle('companies:deactivate', (_event, id) => database.deactivateCompany(id));
  ipcMain.handle('projects:list', (_event, { companyId, filters } = {}) => database.listProjects(companyId, filters || {}));
  ipcMain.handle('projects:save', (_event, project) => database.createProject(project));
  ipcMain.handle('projects:archive', (_event, id) => database.archiveProject(id));
  ipcMain.handle('projects:documents', (_event, id) => database.listProjectDocuments(id));
  ipcMain.handle('expenses:save', (_event, expense) => database.createExpense(expense));
  ipcMain.handle('expenses:list', (_event, filters) => database.listExpenses(filters || {}));
  ipcMain.handle('reports:projectFinancial', (_event, filters) => database.getProjectFinancialReport(filters || {}));
  ipcMain.handle('reports:withholding', (_event, filters) => database.getWithholdingReport(filters || {}));
  ipcMain.handle('customers:list', (_event, companyId) => database.listCustomers(companyId));
  ipcMain.handle('customers:save', (_event, { companyId, customer }) => database.upsertCustomer(companyId, customer));
  ipcMain.handle('customer-companies:list', () => database.listCustomerCompanies());
  ipcMain.handle('documents:list', (_event, filters) => database.listDocuments(filters));
  ipcMain.handle('documents:get', (_event, id) => {
    const document = database.findDocument(id);
    return document ? { ...document, lines: database.listDocumentLines(id), linkedDocuments: database.listLinkedDocuments(id) } : null;
  });
  ipcMain.handle('documents:links', (_event, id, direction) => database.listLinkedDocuments(id, direction));
  ipcMain.handle('documents:monitoring', (_event, companyId) => database.listMonitoring(companyId));
  ipcMain.handle('documents:createFrom', async (_event, { sourceId, type, overrides }) => {
    const document = createDocumentFromSource(database, sourceId, type, overrides || {});
    const company = database.findCompany(document.company_id);
    const lines = database.listDocumentLines(document.id);
    const pdfDirectory = path.join(app.getPath('userData'), 'PDFs', `${document.type}s`);
    const pdfPath = path.join(pdfDirectory, `${document.number}-Rev${document.revision}.pdf`);
    await renderDocumentPdf({ document, company, lines, outputPath: pdfPath, BrowserWindow });
    database.db.prepare('UPDATE documents SET pdf_path = ?, backup_status = ? WHERE id = ?').run(pdfPath, 'pending', document.id);
    const backup = backupManager.backupDocument({ pdfPath, databasePath: database.filePath, documentType: document.type });
    return { document: { ...document, pdf_path: pdfPath }, backup };
  });
  ipcMain.handle('documents:chooseAttachment', async () => {
    const result = await dialog.showOpenDialog({ properties: ['openFile'], filters: [{ name: '50 ทวิ', extensions: ['pdf', 'jpg', 'jpeg', 'png'] }] });
    if (result.canceled || !result.filePaths[0]) return null;
    return { path: result.filePaths[0], name: path.basename(result.filePaths[0]) };
  });
  ipcMain.handle('documents:createAttachmentFrom', async (_event, { sourceId, filePath, fileName }) => {
    if (!filePath || !fs.existsSync(filePath)) throw new Error('ไม่พบไฟล์ 50 ทวิ');
    const attachmentDirectory = path.join(app.getPath('userData'), 'Attachments', 'WithholdingCertificates');
    fs.mkdirSync(attachmentDirectory, { recursive: true });
    const storedPath = path.join(attachmentDirectory, `${Date.now()}-${path.basename(fileName || filePath)}`);
    fs.copyFileSync(filePath, storedPath);
    const document = createAttachmentFromSource(database, sourceId, storedPath, path.basename(fileName || filePath));
    return { document };
  });
  ipcMain.handle('documents:delete', (_event, id) => database.deleteDocument(id));
  ipcMain.handle('documents:openPdf', (_event, pdfPath) => shell.openPath(pdfPath));
  ipcMain.handle('documents:openAttachment', (_event, attachmentPath) => shell.openPath(attachmentPath));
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
