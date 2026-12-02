const path = require('node:path');
const fs = require('node:fs');
const Database = require('better-sqlite3');
const { app, BrowserWindow, ipcMain, shell, dialog, safeStorage } = require('electron');
const { AppDatabase } = require('./core/database');
const { getDatabaseDirectory, getDatabaseLocationConfigPath, setDatabaseDirectory } = require('./core/database-location');
const { saveDocument, createDocumentFromSource, createAttachmentFromSource } = require('./core/documents');
const { renderDocumentPdf } = require('./core/pdf');
const { buildGmailMessage, summarizeGmailSendResult, sendMailWithTimeout } = require('./core/email');
const { BackupManager } = require('./core/backup');
const { PasswordManager } = require('./core/auth');
const { readStandardPriceWorkbook } = require('./core/standard-prices');

let database;
let backupManager;
let passwordManager;
const nodemailer = require('nodemailer');

function getEmailConfigPath() {
  return path.join(app.getPath('userData'), 'gmail-config.json');
}

function readGmailConfig() {
  const configPath = getEmailConfigPath();
  if (!fs.existsSync(configPath)) return { sender: '', displayName: '', configured: false };
  try {
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    return { sender: config.sender || '', displayName: config.displayName || '', recoveryEmail: config.recoveryEmail || '', configured: Boolean(config.sender && config.password) };
  } catch {
    return { sender: '', displayName: '', configured: false };
  }
}

function saveGmailConfig({ sender, displayName, recoveryEmail, appPassword }) {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows ยังไม่พร้อมเข้ารหัสข้อมูล Gmail');
  const configPath = getEmailConfigPath();
  let existingConfig = null;
  if (fs.existsSync(configPath)) {
    try { existingConfig = JSON.parse(fs.readFileSync(configPath, 'utf8')); } catch { existingConfig = null; }
  }
  const normalizedSender = String(sender || '').trim();
  const normalizedAppPassword = String(appPassword || '').trim();
  if (!normalizedSender || (!normalizedAppPassword && !existingConfig?.password)) throw new Error('กรุณากรอก Gmail และ App Password');
  const config = {
    sender: normalizedSender,
    displayName: String(displayName || '').trim(),
    recoveryEmail: String(recoveryEmail || '').trim(),
    password: normalizedAppPassword ? safeStorage.encryptString(normalizedAppPassword.replace(/\s/g, '')) : existingConfig.password
  };
  fs.writeFileSync(getEmailConfigPath(), JSON.stringify(config), { mode: 0o600 });
  return { sender: config.sender, displayName: config.displayName, recoveryEmail: config.recoveryEmail, configured: true };
}

async function sendRecoveryEmail(code) {
  const config = readGmailConfig();
  if (!config.recoveryEmail) throw new Error('ยังไม่ได้ตั้งค่าอีเมลกู้คืนรหัสผ่าน');
  const credentials = getStoredGmailCredentials();
  const transport = nodemailer.createTransport({
    service: 'gmail',
    auth: { user: credentials.sender, pass: credentials.appPassword },
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 30000
  });
  try {
    await sendMailWithTimeout(() => transport.sendMail({
      from: credentials.displayName ? `"${credentials.displayName}" <${credentials.sender}>` : credentials.sender,
      to: config.recoveryEmail,
      subject: 'Quotation & Invoice - รหัสกู้คืนรหัสผ่าน',
      text: `รหัสกู้คืนรหัสผ่านของคุณคือ ${code}\n\nรหัสนี้ใช้ได้ภายใน 10 นาทีและใช้ได้เพียงครั้งเดียว หากคุณไม่ได้ร้องขอ ให้ละเว้นอีเมลฉบับนี้`
    }), 15000);
  } finally {
    transport.close();
  }
}

function getStoredGmailCredentials() {
  const configPath = getEmailConfigPath();
  if (!fs.existsSync(configPath) || !safeStorage.isEncryptionAvailable()) throw new Error('ยังไม่ได้ตั้งค่า Gmail');
  const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  return { ...config, appPassword: safeStorage.decryptString(Buffer.from(config.password.data)) };
}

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

function seedStandardPrices() {
  if (database.countStandardPrices() > 0) return;
  const bundledPath = path.join(__dirname, '..', 'assets', 'STD Prices.xlsx');
  const workspacePath = path.join(__dirname, '..', '..', 'STD Prices.xlsx');
  const workbookPath = fs.existsSync(bundledPath) ? bundledPath : workspacePath;
  if (!fs.existsSync(workbookPath)) return;
  try {
    const rows = readStandardPriceWorkbook(workbookPath);
    if (rows.length) database.importStandardPrices(rows);
  } catch (error) {
    console.error('Unable to seed standard prices:', error.message);
  }
}

function copyDatabaseFiles(sourcePath, destinationPath) {
  database.db.pragma('wal_checkpoint(TRUNCATE)');
  fs.copyFileSync(sourcePath, destinationPath);
  for (const suffix of ['-wal', '-shm']) {
    const sourceSidecar = `${sourcePath}${suffix}`;
    const destinationSidecar = `${destinationPath}${suffix}`;
    if (fs.existsSync(sourceSidecar)) fs.copyFileSync(sourceSidecar, destinationSidecar);
  }
}

function getDatabaseStats(databasePath) {
  const file = fs.existsSync(databasePath) ? fs.statSync(databasePath) : null;
  if (!file) return { exists: false, size: 0, modifiedAt: '', companies: 0, documents: 0 };
  const inspect = new Database(databasePath, { readonly: true });
  const companies = inspect.prepare("SELECT COUNT(*) AS count FROM companies WHERE active = 1").get().count;
  const documents = inspect.prepare('SELECT COUNT(*) AS count FROM documents').get().count;
  inspect.close();
  return { exists: true, size: file.size, modifiedAt: file.mtime.toISOString(), companies, documents };
}

function createWindow() {
  const window = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false }
  });
  if (!app.isPackaged) {
    window.webContents.on('before-input-event', (event, input) => {
      const isReloadShortcut = input.type === 'keyDown' && (input.key === 'F5' || (input.key.toLowerCase() === 'r' && input.control));
      if (isReloadShortcut) { event.preventDefault(); window.reload(); }
    });
  }
  window.maximize();
  window.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

app.setName('quotation-invoice-desktop');

app.whenReady().then(() => {
  const userDataDirectory = app.getPath('userData');
  passwordManager = new PasswordManager({
    filePath: path.join(userDataDirectory, 'app-password.json'),
    safeStorage
  });
  ipcMain.handle('auth:status', () => ({ configured: passwordManager.isConfigured(), devMode: !app.isPackaged }));
  ipcMain.handle('auth:setup', (_event, password) => {
    if (passwordManager.isConfigured()) throw new Error('ตั้งรหัสผ่านแล้ว กรุณาเข้าสู่ระบบ');
    if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows ยังไม่พร้อมเข้ารหัสข้อมูล');
    passwordManager.setPassword(password);
    return { configured: true };
  });
  ipcMain.handle('auth:unlock', (_event, password) => {
    if (!passwordManager.verifyPassword(password)) throw new Error('รหัสผ่านไม่ถูกต้อง');
    return { authenticated: true };
  });
  ipcMain.handle('auth:changePassword', (_event, { currentPassword, nextPassword } = {}) => {
    if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows ยังไม่พร้อมเข้ารหัสข้อมูล');
    passwordManager.changePassword(currentPassword, nextPassword);
    return { changed: true };
  });
  ipcMain.handle('auth:requestRecovery', async () => {
    const code = passwordManager.createRecoveryCode();
    await sendRecoveryEmail(code);
    return { sent: true };
  });
  ipcMain.handle('auth:resetWithRecoveryCode', (_event, { code, nextPassword } = {}) => {
    if (!passwordManager.resetWithRecoveryCode(code, nextPassword)) throw new Error('รหัสกู้คืนไม่ถูกต้องหรือหมดอายุแล้ว');
    return { reset: true };
  });
  database = new AppDatabase(getDatabaseDirectory(userDataDirectory));
  seedStandardPrices();
  database.db.prepare('UPDATE standard_prices SET sell_price = cost_price * 1.4 WHERE cost_price IS NOT NULL').run();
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
  ipcMain.handle('database:info', () => {
    const directory = getDatabaseDirectory(userDataDirectory);
    const databasePath = path.join(directory, 'quotation-invoice.db');
    return {
      directory,
      databasePath,
      ...getDatabaseStats(databasePath),
      configPath: getDatabaseLocationConfigPath(userDataDirectory)
    };
  });
  ipcMain.handle('database:chooseLocation', async () => {
    const result = await dialog.showOpenDialog({ properties: ['openDirectory', 'createDirectory'] });
    if (result.canceled || !result.filePaths[0]) return null;
    const directory = result.filePaths[0];
    const databasePath = path.join(directory, 'quotation-invoice.db');
    const currentDatabasePath = database.filePath;
    const copiedCurrentDatabase = !fs.existsSync(databasePath) && path.resolve(databasePath) !== path.resolve(currentDatabasePath);
    if (copiedCurrentDatabase) copyDatabaseFiles(currentDatabasePath, databasePath);
    setDatabaseDirectory(userDataDirectory, directory);
    return { directory, databasePath, ...getDatabaseStats(databasePath), copiedCurrentDatabase, requiresRestart: true };
  });
  ipcMain.handle('database:openLocation', async (_event, directory) => shell.openPath(directory));
  ipcMain.handle('app:restart', () => { app.relaunch(); app.exit(0); });
  ipcMain.handle('companies:deactivate', (_event, id) => database.deactivateCompany(id));
  ipcMain.handle('projects:list', (_event, { companyId, filters } = {}) => database.listProjects(companyId, filters || {}));
  ipcMain.handle('projects:save', (_event, project) => database.createProject(project));
  ipcMain.handle('projects:archive', (_event, id) => database.archiveProject(id));
  ipcMain.handle('projects:documents', (_event, { id, context } = {}) => database.listProjectDocuments(id, context || {}));
  ipcMain.handle('expenses:save', (_event, expense) => database.createExpense(expense));
  ipcMain.handle('expenses:list', (_event, filters) => database.listExpenses(filters || {}));
  ipcMain.handle('standard-prices:list', (_event, filters) => database.listStandardPrices(filters || {}));
  ipcMain.handle('standard-prices:save', (_event, input) => database.saveStandardPrice(input || {}));
  ipcMain.handle('standard-prices:delete', (_event, id) => database.deleteStandardPrice(id));
  ipcMain.handle('standard-prices:open', (_event, url) => { if (!/^https?:\/\//i.test(String(url || ''))) throw new Error('ลิงก์ไม่ถูกต้อง'); return shell.openExternal(String(url)); });
  ipcMain.handle('reports:projectFinancial', (_event, filters) => database.getProjectFinancialReport(filters || {}));
  ipcMain.handle('reports:withholding', (_event, filters) => database.getWithholdingReport(filters || {}));
  ipcMain.handle('customers:list', (_event, companyId) => database.listCustomers(companyId));
  ipcMain.handle('customers:listEmails', (_event, company) => database.listCustomerEmails(company));
  ipcMain.handle('customers:delete', (_event, id) => database.deactivateCustomer(id));
  ipcMain.handle('customer-companies:details', (_event, company) => database.findCustomerCompany(company));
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
  ipcMain.handle('email:getGmailSettings', () => readGmailConfig());
  ipcMain.handle('email:saveGmailSettings', (_event, settings) => saveGmailConfig(settings));
  ipcMain.handle('email:sendGmail', async (_event, { documentIds, recipient, cc, subject, body } = {}) => {
    try {
      const credentials = getStoredGmailCredentials();
      const documents = [...new Set(documentIds || [])].map(id => database.findDocument(id)).filter(Boolean);
      const attachments = documents.filter(document => document.pdf_path).map(document => ({ path: document.pdf_path, name: path.basename(document.pdf_path) }));
      const company = documents[0] ? database.findCompany(documents[0].company_id) : null;
      const logoPath = company?.logo_path && fs.existsSync(company.logo_path) ? company.logo_path : copyDefaultLogo();
      const message = buildGmailMessage({ sender: credentials.sender, recipient, cc, subject, body, attachments, logoPath });
      const transport = nodemailer.createTransport({
        service: 'gmail',
        auth: { user: credentials.sender, pass: credentials.appPassword },
        connectionTimeout: 15000,
        greetingTimeout: 15000,
        socketTimeout: 30000
      });
      const sendResult = await sendMailWithTimeout(
        () => transport.sendMail({ ...message, from: credentials.displayName ? `"${credentials.displayName}" <${message.from}>` : message.from }),
        45000
      );
      const delivery = summarizeGmailSendResult(sendResult, recipient);
      return { sent: true, status: 'submitted', attachmentCount: attachments.length, ...delivery };
    } catch (error) {
      if (/535|BadCredentials|Invalid login|Username and Password not accepted/i.test(String(error.message || ''))) {
        throw new Error('Gmail ปฏิเสธการเข้าสู่ระบบ กรุณาตรวจว่า Gmail ตรงกับบัญชีผู้ส่ง และใช้ Google App Password 16 ตัวแทนรหัสผ่านปกติ');
      }
      if (/ไม่ยืนยันผู้รับ/.test(String(error.message || ''))) throw error;
      if (/กรุณาระบุอีเมลผู้รับ|อีเมล CC ไม่ถูกต้อง|ไม่พบไฟล์แนบ|พบไฟล์แนบซ้ำ|กรุณาตั้งค่า Gmail ผู้ส่ง/.test(String(error.message || ''))) throw error;
      if (/หมดเวลาเชื่อมต่อ Gmail/.test(String(error.message || ''))) throw error;
      throw new Error('ส่งอีเมลผ่าน Gmail ไม่สำเร็จ กรุณาตรวจสอบอินเทอร์เน็ตและการตั้งค่า Gmail');
    }
  });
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
