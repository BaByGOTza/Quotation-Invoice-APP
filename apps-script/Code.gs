const SPREADSHEET_ID = '1SbivIHaEFlYcS2A3oZcgmFVMWnH3WHP-hVpscwLVLH4';

const SHEETS = {
  companies: ['Companies', ['id', 'name', 'sellerName', 'taxId', 'address', 'phone', 'email', 'logoUrl', 'folderId', 'createdAt']],
  customers: ['Customers', ['id', 'companyId', 'name', 'taxId', 'address', 'phone', 'email', 'createdAt']],
  documents: ['Documents', ['id', 'companyId', 'type', 'number', 'revision', 'customerId', 'customerName', 'issueDate', 'status', 'subtotal', 'goodsTotal', 'laborTotal', 'discountType', 'discountValue', 'discount', 'vat', 'withholdingRate', 'withholdingTax', 'total', 'payable', 'notes', 'pdfUrl', 'createdAt', 'updatedAt']],
  lines: ['DocumentLines', ['id', 'documentId', 'category', 'description', 'quantity', 'unitPrice', 'lineTotal']]
};

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('Quotation & Invoice | CUSTOMTECH SOLUTIONS')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function setupSystem() {
  const properties = PropertiesService.getScriptProperties();
  const spreadsheetId = properties.getProperty('SPREADSHEET_ID');
  if (!spreadsheetId) throw new Error('Set SPREADSHEET_ID in Script Properties before setupSystem().');

  const spreadsheet = SpreadsheetApp.openById(spreadsheetId);
  Object.keys(SHEETS).forEach(function(key) {
    const definition = SHEETS[key];
    let sheet = spreadsheet.getSheetByName(definition[0]);
    if (!sheet) sheet = spreadsheet.insertSheet(definition[0]);
    ensureHeaders_(sheet, definition[1]);
  });

  const rootFolder = getRootFolder_();
  return { spreadsheetId: spreadsheetId, rootFolderId: rootFolder.getId() };
}

function getBootstrapData() {
  const spreadsheetId = getSpreadsheetId_();
  const spreadsheet = SpreadsheetApp.openById(spreadsheetId);
  const companiesSheet = spreadsheet.getSheetByName('Companies');
  const data = {
    companies: readRows_('Companies'),
    customers: readRows_('Customers'),
    documents: readRows_('Documents'),
    lines: readRows_('DocumentLines'),
    meta: {
      spreadsheetId: spreadsheetId,
      spreadsheetName: spreadsheet.getName(),
      companiesSheetFound: Boolean(companiesSheet),
      companiesLastRow: companiesSheet ? companiesSheet.getLastRow() : 0
    }
  };
  console.log(JSON.stringify(data));
  return data;
}

function saveCompany(company) {
  if (!company || !company.name || !company.sellerName) throw new Error('Company name and seller name are required.');
  const existing = readRows_('Companies').find(function(row) {
    return String(row.name || '').trim().toLowerCase() === String(company.name).trim().toLowerCase();
  });
  const id = company.id || (existing && existing.id) || Utilities.getUuid();
  const root = getRootFolder_();
  const companyFolder = getOrCreateFolder_(root, company.name);
  ['Logos', 'Quotations', 'Invoices', 'Receipts', 'Attachments'].forEach(function(name) {
    getOrCreateFolder_(companyFolder, name);
  });
  const record = Object.assign({}, company, { id: id, folderId: companyFolder.getId(), createdAt: (existing && existing.createdAt) || new Date().toISOString() });
  upsertRow_('Companies', record);
  return record;
}

function saveDocument(input) {
  if (!input || !input.companyId || !input.type || !input.customerName) throw new Error('Company, document type, and customer are required.');
  if (!Array.isArray(input.lines) || input.lines.length === 0) throw new Error('At least one document line is required.');

  const company = findById_(readRows_('Companies'), input.companyId);
  if (!company) throw new Error('Company not found.');
  const existing = input.id ? findById_(readRows_('Documents'), input.id) : null;
  const id = input.id || Utilities.getUuid();
  const type = input.type.toLowerCase();
  const number = existing ? existing.number : (input.number || nextDocumentNumber_(company.id, type));
  const revision = existing ? Number(existing.revision || 0) + 1 : 0;
  const totals = calculateTotals_(input.lines, input.discountType, input.discountValue);
  const record = {
    id: id, companyId: company.id, type: type, number: number, revision: revision,
    customerId: input.customerId || '', customerName: input.customerName,
    issueDate: input.issueDate || Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd'),
    status: input.status || 'Issued', subtotal: totals.subtotal, goodsTotal: totals.goodsTotal,
    laborTotal: totals.laborTotal,
    discountType: input.discountType || 'fixed', discountValue: Number(input.discountValue) || 0,
    discount: totals.discount, vat: 0, withholdingRate: 3,
    withholdingTax: totals.withholdingTax, total: totals.total, payable: totals.payable,
    notes: input.notes || '', pdfUrl: '', createdAt: existing ? existing.createdAt : new Date().toISOString(), updatedAt: new Date().toISOString()
  };
  upsertRow_('Documents', record);
  if (existing) deleteDocumentLines_(id);
  input.lines.forEach(function(line) {
    appendRow_('DocumentLines', {
      id: Utilities.getUuid(), documentId: id, category: line.category || 'goods', description: line.description || '',
      quantity: Number(line.quantity) || 0, unitPrice: Number(line.unitPrice) || 0,
      lineTotal: (Number(line.quantity) || 0) * (Number(line.unitPrice) || 0)
    });
  });
  record.pdfUrl = generateDocumentPdf(record, company, input.lines);
  upsertRow_('Documents', record);
  return record;
}

function generateDocumentPdf(document, company, lines) {
  const folderName = document.type === 'quotation' ? 'Quotations' : document.type === 'invoice' ? 'Invoices' : 'Receipts';
  const companyFolder = DriveApp.getFolderById(company.folderId);
  const folder = getOrCreateFolder_(companyFolder, folderName);
  const html = buildDocumentHtml_(document, company, lines);
  const blob = Utilities.newBlob(html, MimeType.HTML, document.number + '.html').getAs(MimeType.PDF);
  const revisionSuffix = Number(document.revision || 0) > 0 ? '-Rev' + document.revision : '';
  const file = folder.createFile(blob).setName(document.number + revisionSuffix + '.pdf');
  return file.getUrl();
}

function nextDocumentNumber_(companyId, type) {
  const prefix = type === 'quotation' ? 'QT' : type === 'invoice' ? 'INV' : 'REC';
  const year = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy');
  const rows = readRows_('Documents').filter(function(row) { return row.companyId === companyId && row.type === type && String(row.number).indexOf(prefix + '-' + year + '-') === 0; });
  const max = rows.reduce(function(current, row) { const match = String(row.number).match(/(\d+)$/); return Math.max(current, match ? Number(match[1]) : 0); }, 0);
  return prefix + '-' + year + '-' + String(max + 1).padStart(4, '0');
}

function calculateTotals_(lines, discountType, discountValue) {
  const categoryTotals = lines.reduce(function(totals, line) {
    const lineTotal = (Number(line.quantity) || 0) * (Number(line.unitPrice) || 0);
    if (line.category === 'labor') totals.laborTotal += lineTotal; else totals.goodsTotal += lineTotal;
    return totals;
  }, { goodsTotal: 0, laborTotal: 0 });
  const goodsTotal = roundMoney_(categoryTotals.goodsTotal);
  const laborTotal = roundMoney_(categoryTotals.laborTotal);
  const subtotal = roundMoney_(goodsTotal + laborTotal);
  const requested = discountType === 'percent' ? subtotal * ((Number(discountValue) || 0) / 100) : Number(discountValue) || 0;
  const discount = roundMoney_(Math.min(Math.max(requested, 0), subtotal));
  const laborDiscount = subtotal === 0 ? 0 : discount * (laborTotal / subtotal);
  const withholdingTax = roundMoney_(Math.max(laborTotal - laborDiscount, 0) * 0.03);
  const total = roundMoney_(subtotal - discount);
  return { subtotal: subtotal, goodsTotal: goodsTotal, laborTotal: laborTotal, discount: discount, vat: 0, withholdingTax: withholdingTax, total: total, payable: roundMoney_(Math.max(total - withholdingTax, 0)) };
}

function buildDocumentHtml_(document, company, lines) {
  const title = document.type === 'quotation' ? 'ใบเสนอราคา' : document.type === 'invoice' ? 'ใบแจ้งหนี้' : 'ใบเสร็จรับเงิน';
  const rows = lines.map(function(line, index) { return '<tr><td>' + (index + 1) + '</td><td>' + escapeHtml_(line.description) + '</td><td>' + line.quantity + '</td><td>' + money_(line.unitPrice) + '</td><td>' + money_(line.quantity * line.unitPrice) + '</td></tr>'; }).join('');
  const blankRows = Array(Math.max(0, 12 - lines.length)).fill('<tr><td>&nbsp;</td><td></td><td></td><td></td><td></td></tr>').join('');
  const revision = String(Number(document.revision || 0)).padStart(2, '0');
  const logo = getLogoDataUri_(company.logoUrl);
  return '<!doctype html><html><head><meta charset="UTF-8"><style>@page{size:A4;margin:8mm}*{box-sizing:border-box}body{font-family:Arial,sans-serif;color:#111;font-size:11px;margin:0}.sheet{width:100%;min-height:277mm}.top{display:flex;align-items:flex-start;border-bottom:1px solid #777;padding-bottom:5px}.logo{width:62px;height:62px;object-fit:contain;margin-right:8px}.seller{flex:1;line-height:1.35}.seller strong{font-size:16px}.title{text-align:center;background:#e7e7e7;font-size:21px;font-weight:bold;padding:6px;margin:6px 0}.meta{display:grid;grid-template-columns:1fr 1fr;line-height:1.5;margin-bottom:5px}.meta div{min-height:17px}.label{display:inline-block;width:92px}.line{border-bottom:1px dotted #999;display:inline-block;min-width:145px}.items{width:100%;border-collapse:collapse;table-layout:fixed}.items th{background:#444;color:#fff;border:1px solid #222;padding:4px}.items td{border:1px dotted #555;height:22px;padding:3px;text-align:center}.items th:nth-child(1){width:10%}.items th:nth-child(2){width:50%}.items th:nth-child(3){width:10%}.items th:nth-child(4){width:15%}.items th:nth-child(5){width:15%}.items td:nth-child(2){text-align:left}.summary{margin-left:auto;width:55%;margin-top:4px}.summary div{display:flex;justify-content:space-between;padding:3px;border-bottom:1px solid #ddd}.summary .strong{font-weight:bold;border-top:1px solid #222}.summary .payable{font-weight:bold;font-size:13px}.note{min-height:38px;border-top:1px solid #777;margin-top:8px;padding-top:4px}.signature{width:42%;margin:18px 0 0 auto;text-align:center}.signature .line{display:block;border-bottom:1px dotted #777;margin:24px auto 5px;width:150px}.small{font-size:10px}</style></head><body><div class="sheet"><div class="top">' + (logo ? '<img class="logo" src="' + logo + '">' : '') + '<div class="seller"><strong>' + escapeHtml_(company.name) + '</strong><br>' + escapeHtml_(company.sellerName) + '<br>' + escapeHtml_(company.address || '') + '<br>Tel. ' + escapeHtml_(company.phone || '') + '<br>E-mail: ' + escapeHtml_(company.email || '') + '</div></div><div class="title">' + title.toUpperCase() + '</div><div class="meta"><div><span class="label">TO:</span><span class="line">' + escapeHtml_(document.customerName) + '</span><br><span class="label">E-mail:</span><span class="line">&nbsp;</span><br><span class="label">Company:</span><span class="line">' + escapeHtml_(document.customerName) + '</span><br><span class="label">Address:</span><span class="line">&nbsp;</span><br><span class="label">Tax ID:</span><span class="line">&nbsp;</span></div><div><span class="label">Quotation No:</span><span class="line">' + document.number + '</span><br><span class="label">Validity date:</span><span class="line">30 day</span><br><span class="label">Issued Date:</span><span class="line">' + document.issueDate + '</span><br><span class="label">Issued By:</span><span class="line">' + escapeHtml_(company.sellerName) + '</span><br><span class="label">Tel:</span><span class="line">' + escapeHtml_(company.phone || '') + '</span><br><span class="label">Rev.</span><span class="line">' + revision + '</span></div></div><table class="items"><thead><tr><th>Item</th><th>Description</th><th>QTY</th><th>Rate</th><th>TOTAL</th></tr></thead><tbody>' + rows + blankRows + '</tbody></table><div class="summary"><div><span>สินค้า/วัสดุ (Goods)</span><span>฿ ' + money_(document.goodsTotal) + '</span></div><div><span>ค่าแรง/บริการ (Labor)</span><span>฿ ' + money_(document.laborTotal) + '</span></div><div><span>ส่วนลด (Discount)</span><span>- ฿ ' + money_(document.discount) + '</span></div><div class="strong"><span>รวมก่อนหัก (Subtotal)</span><span>฿ ' + money_(document.total) + '</span></div><div><span>หัก ภาษี ณ ที่จ่าย 3% (Withholding Tax 3%)</span><span>- ฿ ' + money_(document.withholdingTax) + '</span></div><div class="payable"><span>จำนวนเงินสุทธิ (Net Total)</span><span>฿ ' + money_(document.payable) + '</span></div></div><div class="note">Note: ' + escapeHtml_(document.notes || 'ผู้ขายเป็นบุคคลธรรมดาไม่ได้จด VAT จึงไม่มีการเรียกเก็บ VAT') + '</div><div class="signature">ผู้เสนอราคา<span class="line"></span>Sign<br><span class="line"></span>Date</div></div></body></html>';
}

function getLogoDataUri_(logoUrl) {
  if (!logoUrl) return '';
  const match = String(logoUrl).match(/[-\w]{20,}/);
  if (!match) return '';
  try {
    const file = DriveApp.getFileById(match[0]);
    const blob = file.getBlob();
    return 'data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(blob.getBytes());
  } catch (error) {
    return '';
  }
}

function readRows_(sheetName) {
  const sheet = SpreadsheetApp.openById(getSpreadsheetId_()).getSheetByName(sheetName);
  if (!sheet || sheet.getLastRow() < 2) return [];
  const values = sheet.getRange(1, 1, sheet.getLastRow(), sheet.getLastColumn()).getValues();
  return values.slice(1).map(function(row) { return values[0].reduce(function(record, header, index) { record[header] = row[index]; return record; }, {}); });
}

function ensureHeaders_(sheet, headers) {
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(headers);
    return;
  }
  const currentHeaders = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  headers.forEach(function(header) {
    if (currentHeaders.indexOf(header) === -1) sheet.getRange(1, sheet.getLastColumn() + 1).setValue(header);
  });
}

function deleteDocumentLines_(documentId) {
  const sheet = SpreadsheetApp.openById(getSpreadsheetId_()).getSheetByName('DocumentLines');
  const rows = readRows_('DocumentLines');
  rows.slice().reverse().forEach(function(row, reverseIndex) {
    if (row.documentId === documentId) sheet.deleteRow(rows.length - reverseIndex + 1);
  });
}

function upsertRow_(sheetName, record) {
  const sheet = SpreadsheetApp.openById(getSpreadsheetId_()).getSheetByName(sheetName);
  const headers = SHEETS[Object.keys(SHEETS).find(function(key) { return SHEETS[key][0] === sheetName; })][1];
  const rows = readRows_(sheetName);
  const index = rows.findIndex(function(row) { return row.id === record.id; });
  const values = headers.map(function(header) { return record[header] === undefined ? '' : record[header]; });
  if (sheetName === 'Companies') {
    ['taxId', 'phone'].forEach(function(header) {
      const column = headers.indexOf(header) + 1;
      if (column > 0) sheet.getRange(2, column, Math.max(sheet.getMaxRows() - 1, 1), 1).setNumberFormat('@');
    });
  }
  if (index === -1) sheet.appendRow(values); else sheet.getRange(index + 2, 1, 1, headers.length).setValues([values]);
}

function appendRow_(sheetName, record) { upsertRow_(sheetName, Object.assign({}, record, { id: record.id || Utilities.getUuid() })); }
function findById_(rows, id) { return rows.find(function(row) { return row.id === id; }); }
function getSpreadsheetId_() { return SPREADSHEET_ID; }
function getRootFolder_() {
  const properties = PropertiesService.getScriptProperties();
  const configuredId = properties.getProperty('ROOT_FOLDER_ID');
  if (configuredId) return DriveApp.getFolderById(configuredId);
  const folder = DriveApp.createFolder('Quotation-Invoice-System');
  properties.setProperty('ROOT_FOLDER_ID', folder.getId());
  return folder;
}
function getOrCreateFolder_(parent, name) { const folders = parent.getFoldersByName(name); return folders.hasNext() ? folders.next() : parent.createFolder(name); }
function roundMoney_(value) { return Math.round((Number(value) || 0) * 100) / 100; }
function money_(value) { return roundMoney_(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function escapeHtml_(value) { return String(value || '').replace(/[&<>"']/g, function(character) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]; }); }
