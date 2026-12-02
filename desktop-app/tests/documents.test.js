const test = require('node:test');
const assert = require('node:assert/strict');
const { nextDocumentNumber, validateIssueDate, saveDocument, createDocumentFromSource, createAttachmentFromSource } = require('../src/core/documents');
const { buildDocumentHtml } = require('../src/core/pdf');
const { AppDatabase } = require('../src/core/database');
const { getDatabaseDirectory } = require('../src/core/database-location');

test('starts monthly document numbering at one', () => {
  const db = { db: { prepare: () => ({ all: () => [] }) } };
  assert.equal(nextDocumentNumber(db, 'company', 'quotation', '202609'), 'QT-202609-001');
  assert.equal(nextDocumentNumber(db, 'company', 'invoice', '202609'), 'INV-202609-001');
});

test('allows the original revision date and rejects earlier or future dates', () => {
  assert.doesNotThrow(() => validateIssueDate('2026-09-10', '2026-09-10', '2026-09-10'));
  assert.throws(() => validateIssueDate('2026-09-09', '2026-09-10', '2026-09-10'), /ย้อนหลังจากเอกสารเดิม/);
  assert.throws(() => validateIssueDate('2026-09-11', '2026-09-10', '2026-09-10'), /เกินวันปัจจุบัน/);
  assert.doesNotThrow(() => validateIssueDate('2026-09-10', '2026-09-09', '2026-09-10'));
});

test('uses the configured database directory and falls back when config is absent', () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const userDataDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'quotation-location-'));
  const configuredDirectory = path.join(userDataDirectory, 'database');

  assert.equal(getDatabaseDirectory(userDataDirectory), userDataDirectory);
  fs.writeFileSync(path.join(userDataDirectory, 'database-location.txt'), `${configuredDirectory}\n`);
  assert.equal(getDatabaseDirectory(userDataDirectory), configuredDirectory);
  fs.writeFileSync(path.join(userDataDirectory, 'database-location.txt'), '  \n');
  assert.equal(getDatabaseDirectory(userDataDirectory), userDataDirectory);
});

test('continues monthly numbering from existing documents', () => {
  const db = { db: { prepare: () => ({ all: () => [
    { number: 'QT-202609-001' },
    { number: 'QT-202609-007' }
  ] }) } };
  assert.equal(nextDocumentNumber(db, 'company', 'quotation', '202609'), 'QT-202609-008');
});

test('keeps quotation and invoice sequences separate', () => {
  const db = { db: { prepare: () => ({ all: () => [
    { number: 'QT-202609-004' },
    { number: 'INV-202609-009' }
  ] }) } };

  assert.equal(nextDocumentNumber(db, 'company', 'quotation', '202609'), 'QT-202609-005');
  assert.equal(nextDocumentNumber(db, 'company', 'invoice', '202609'), 'INV-202609-010');
});

test('starts a new sequence for a new month', () => {
  const db = { db: { prepare: () => ({ all: () => [
    { number: 'QT-202608-009' },
    { number: 'INV-202608-003' }
  ] }) } };

  assert.equal(nextDocumentNumber(db, 'company', 'quotation', '202609'), 'QT-202609-001');
  assert.equal(nextDocumentNumber(db, 'company', 'invoice', '202609'), 'INV-202609-001');
});

test('rejects documents without lines', () => {
  assert.throws(() => saveDocument({}, { companyId: 'x', type: 'quotation', customerName: 'Customer', lines: [] }), /at least one item/i);
});

test('rejects documents with only an empty line row', () => {
  assert.throws(() => saveDocument({}, {
    companyId: 'x', type: 'quotation', customerName: 'Customer',
    lines: [{ category: 'goods', description: '', quantity: 1, unitPrice: 0 }]
  }), /at least one item/i);
});

test('creates a new document id when saving a revision', () => {
  const database = new AppDatabase(require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'quotation-revision-')));
  const company = database.upsertCompany({ name: 'Seller', sellerName: 'Owner' });
  const lines = [{ category: 'goods', description: 'Item', quantity: 1, unitPrice: 100 }];
  const original = saveDocument(database, { companyId: company.id, type: 'quotation', issueDate: '2026-09-01', customerName: 'Customer', lines });
  const revision = saveDocument(database, { id: original.id, companyId: company.id, type: 'quotation', issueDate: '2026-09-02', customerName: 'Customer', lines: [{ ...lines[0], unitPrice: 120 }] });

  assert.notEqual(revision.id, original.id);
  assert.equal(revision.number, original.number);
  assert.equal(revision.revision, 1);
  assert.equal(database.db.prepare('SELECT COUNT(*) AS count FROM documents').get().count, 2);
  assert.equal(database.listDocumentLines(revision.id)[0].unit_price, 120);
  database.close();
});

test('stores an optional operation or station on a document', () => {
  const database = new AppDatabase(require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'quotation-operation-')));
  const company = database.upsertCompany({ name: 'Seller', sellerName: 'Owner' });
  const document = saveDocument(database, {
    companyId: company.id, type: 'quotation', customerName: 'Customer', operationStation: 'OP10',
    lines: [{ category: 'goods', description: 'Item', quantity: 1, unitPrice: 100 }]
  });

  assert.equal(database.findDocument(document.id).operation_station, 'OP10');
  const html = buildDocumentHtml({ ...document, operation_station: 'OP10' }, company, []);
  assert.match(html, /Operation \/ Station:<\/strong>\s*OP10/);
  database.close();
});

test('updates the document number when a revision moves to another month', () => {
  const database = new AppDatabase(require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'quotation-date-revision-')));
  const company = database.upsertCompany({ name: 'Seller', sellerName: 'Owner' });
  const original = saveDocument(database, { companyId: company.id, type: 'quotation', issueDate: '2026-08-01', customerName: 'Customer', lines: [{ category: 'goods', description: 'Item', quantity: 1, unitPrice: 100 }] });
  const revision = saveDocument(database, { id: original.id, companyId: company.id, type: 'quotation', issueDate: '2026-09-02', customerName: 'Customer', lines: [{ category: 'goods', description: 'Item', quantity: 1, unitPrice: 120 }] });

  assert.equal(original.number, 'QT-202608-001');
  assert.equal(revision.number, 'QT-202609-001');
  assert.equal(revision.revision, 1);
  database.close();
});

test('rejects a revision when document data is unchanged', () => {
  const database = new AppDatabase(require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'quotation-unchanged-revision-')));
  const company = database.upsertCompany({ name: 'Seller', sellerName: 'Owner' });
  const lines = [{ category: 'goods', description: 'Item', quantity: 1, unitPrice: 100 }];
  const original = saveDocument(database, { companyId: company.id, type: 'quotation', issueDate: '2026-09-01', customerName: 'Customer', lines });

  assert.throws(() => saveDocument(database, { id: original.id, companyId: company.id, type: 'quotation', issueDate: '2026-09-01', customerName: 'Customer', issuedBy: 'Owner', validityDate: '30 days', lines }), /ไม่มีการเปลี่ยนแปลง/);
  assert.equal(database.db.prepare('SELECT COUNT(*) AS count FROM documents').get().count, 1);
  database.close();
});

test('deletes a document and its line items together', () => {
  const database = new AppDatabase(require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'quotation-delete-')));
  const company = database.upsertCompany({ name: 'Seller', sellerName: 'Owner' });
  const document = saveDocument(database, {
    companyId: company.id, type: 'quotation', customerName: 'Customer',
    lines: [{ category: 'goods', description: 'Item', quantity: 1, unitPrice: 100 }]
  });

  assert.equal(database.deleteDocument(document.id), true);
  assert.equal(database.findDocument(document.id), undefined);
  assert.deepEqual(database.listDocumentLines(document.id), []);
  assert.equal(database.deleteDocument(document.id), false);
  database.close();
});

test('deletes only the selected revision and keeps earlier revisions', () => {
  const database = new AppDatabase(require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'quotation-delete-revision-')));
  const company = database.upsertCompany({ name: 'Seller', sellerName: 'Owner' });
  const lines = [{ category: 'goods', description: 'Item', quantity: 1, unitPrice: 100 }];
  const original = saveDocument(database, { companyId: company.id, type: 'quotation', issueDate: '2026-09-01', customerName: 'Customer', lines });
  const revision = saveDocument(database, { id: original.id, companyId: company.id, type: 'quotation', issueDate: '2026-09-02', customerName: 'Customer', lines: [{ ...lines[0], unitPrice: 120 }] });

  assert.equal(database.deleteDocument(revision.id), true);
  assert.equal(database.findDocument(revision.id), undefined);
  assert.equal(database.findDocument(original.id).revision, 0);
  assert.equal(database.db.prepare('SELECT COUNT(*) AS count FROM documents WHERE number = ?').get(original.number).count, 1);
  database.close();
});

test('builds an escaped invoice HTML document with totals and revision', () => {
  const signaturePath = require('node:path').join(require('node:os').tmpdir(), `quotation-signature-${Date.now()}.png`);
  require('node:fs').writeFileSync(signaturePath, Buffer.from('signature-image'));
  const html = buildDocumentHtml({
    type: 'invoice', number: 'INV-2026-0001', revision: 2, issue_date: '2026-09-06',
    customer_name: '<Customer>', customer_email: 'customer@example.com', customer_company: 'Customer & Co', customer_address: 'Customer <Address>', customer_tax_id: '0105551234567',
    project_name: 'Office Renovation', operation_station: 'OP10', subtotal: 1000, goods_total: 400, labor_total: 600,
    discount_type: 'percent', discount_value: 10, discount: 100, vat: 0, withholding_tax: 15, payable: 885
  }, {
    name: 'CustomTech & Co', seller_name: 'Seller', tax_id: '0105551234567', address: 'Bangkok', tax_address: 'Bangkok Tax Address', signature_path: signaturePath, phone: '0632395328', email: 'customtechsolutions.co@gmail.com', bank_name: 'Kasikornbank', bank_account_name: 'Seller Co.', bank_account_number: '123-4-56789-0', bank_branch: 'Rayong'
  }, [{ category: 'goods', description: '<Steel>', quantity: 2, unit_price: 200, line_total: 400 }]);

  assert.match(html, /Invoice No/);
  assert.match(html, /Revision:<\/strong>\s*2/);
  assert.match(html, /1,000\.00/);
  assert.match(html, /&lt;Customer&gt;/);
  assert.match(html, /&lt;Steel&gt;/);
  assert.match(html, /Seller: Seller/);
  assert.match(html, /Address: Bangkok Tax Address/);
  assert.match(html, /Tel: 0632395328/);
  assert.match(html, /E-mail: customtechsolutions\.co@gmail\.com/);
  assert.match(html, /เลขประจำตัวผู้เสียภาษี: 0105551234567 \(ไม่ได้จดทะเบียนภาษีมูลค่าเพิ่ม\)/);
  assert.doesNotMatch(html, /class="non-vat-note"/);
  assert.match(html, /Contact: &lt;Customer&gt;/);
  assert.match(html, /E-mail: customer@example\.com/);
  assert.match(html, /Company: Customer &amp; Co/);
  assert.match(html, /Address: Customer &lt;Address&gt;/);
  assert.match(html, /Project:<\/strong>\s*Office Renovation/);
  assert.doesNotMatch(html, /class="document-context-row"/);
  assert.match(html, /class="document-context-panel"[\s\S]*Project:<\/strong>[\s\S]*Office Renovation[\s\S]*Station:<\/strong>[\s\S]*OP10[\s\S]*ลูกค้า:<\/strong>[\s\S]*&lt;Customer&gt;/);
  assert.match(html, /เลขประจำตัวผู้เสียภาษี: 0105551234567/);
  assert.match(html, /รวมเงินค่าสินค้า\/อุปกรณ์/);
  assert.match(html, /รวมเงินค่าบริการ/);
  assert.match(html, /ส่วนลดค่าแรง \(10\.00%\)/);
  assert.match(html, /-100\.00/);
  assert.match(html, /จำนวนเงินสุทธิ/);
  assert.match(html, /ผู้วางบิล/);
  assert.match(html, /ผู้รับวางบิล/);
  assert.equal((html.match(/class="signature-space"/g) || []).length, 2);
  assert.match(html, /signature-image/);
  assert.match(html, /Bangkok Tax Address/);
  assert.match(html, /Kasikornbank/);
  assert.match(html, /123-4-56789-0/);
  assert.doesNotMatch(html, /<Customer>/);
  const withoutDiscount = buildDocumentHtml({
    type: 'invoice', number: 'INV-2026-0002', revision: 0, issue_date: '2026-09-06',
    customer_name: 'Customer', subtotal: 1000, goods_total: 400, labor_total: 600,
    discount: 0, vat: 0, withholding_tax: 15, payable: 985
  }, { name: 'Seller', seller_name: 'Owner', address: 'Bangkok' }, []);
  assert.doesNotMatch(withoutDiscount, /<td>ส่วนลด<\/td>/);
  require('node:fs').unlinkSync(signaturePath);
});

test('shows the default quotation validity when no validity is entered', () => {
  const html = buildDocumentHtml({
    type: 'quotation', number: 'QT-2026-0001', issue_date: '2026-09-10', validity_date: '',
    customer_name: 'Customer', subtotal: 100, goods_total: 100, labor_total: 0,
    discount: 0, withholding_tax: 0, payable: 100
  }, { name: 'Seller', seller_name: 'Owner', address: 'Bangkok' }, []);

  assert.match(html, /<strong>Validity:<\/strong> 30 days/);
});

test('builds a receipt footer with only the recipient signature and issue date', () => {
  const html = buildDocumentHtml({
    type: 'receipt', number: 'REC-2026-0001', issue_date: '2026-09-07', issued_by: 'Cashier',
    payment_amount: 80, invoice_reference: 'INV-2026-0001',
    customer_name: 'Customer', project_name: 'Project', subtotal: 100, goods_total: 100,
    labor_total: 0, discount: 0, withholding_tax: 0, payable: 100
  }, { name: 'Seller', seller_name: 'Owner', tax_id: '0105551234567', address: 'Bangkok' }, []);

  assert.match(html, /ผู้รับเงิน/);
  assert.match(html, /วันที่ออกเอกสาร: 2026-09-07/);
  assert.match(html, /ผู้จ่ายเงิน:/);
  assert.match(html, /เลขประจำตัวผู้เสียภาษี: 0105551234567/);
  assert.match(html, /จำนวนเงินที่ได้รับ/);
  assert.match(html, /80\.00/);
  assert.doesNotMatch(html, /ลงชื่อผู้จ่ายเงิน/);
  assert.match(html, /receipt-signature/);
});

test('deactivates a company without deleting its record', () => {
  const database = new AppDatabase(require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'quotation-company-')));
  const company = database.upsertCompany({ name: 'test', sellerName: 'Seller' });

  assert.equal(database.deactivateCompany(company.id), true);
  assert.equal(database.findCompany(company.id).active, 0);
  assert.deepEqual(database.listCompanies(), []);
  database.close();
});

test('preserves customer defaults on a company record', () => {
  const database = new AppDatabase(require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'quotation-customer-')));
  const company = database.upsertCompany({
    name: 'Seller', sellerName: 'Owner', customerName: 'Customer Contact',
    customerCompany: 'Customer Co.', customerEmail: 'customer@example.com',
    customerAddress: 'Customer address', customerTaxId: '1234567890'
  });

  assert.equal(company.customer_name, 'Customer Contact');
  assert.equal(company.customer_company, 'Customer Co.');
  assert.equal(company.customer_email, 'customer@example.com');
  assert.equal(company.customer_tax_id, '1234567890');
  database.close();
});

test('preserves seller tax address and uses it in company data', () => {
  const database = new AppDatabase(require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'quotation-tax-address-')));
  const company = database.upsertCompany({ name: 'Seller', sellerName: 'Owner', address: 'Contact address', taxAddress: 'Tax address', signaturePath: 'signature.png' });

  assert.equal(company.address, 'Contact address');
  assert.equal(company.tax_address, 'Tax address');
  assert.equal(company.signature_path, 'signature.png');
  database.close();
});

test('stores seller bank transfer details', () => {
  const database = new AppDatabase(require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'quotation-bank-details-')));
  const company = database.upsertCompany({
    name: 'Seller', sellerName: 'Owner', bankName: 'Kasikornbank', bankAccountName: 'Seller Co.',
    bankAccountNumber: '123-4-56789-0', bankBranch: 'Rayong'
  });

  assert.equal(company.bank_name, 'Kasikornbank');
  assert.equal(company.bank_account_name, 'Seller Co.');
  assert.equal(company.bank_account_number, '123-4-56789-0');
  assert.equal(company.bank_branch, 'Rayong');
  database.close();
});

test('migrates bank details onto an existing companies table', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const os = require('node:os');
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'quotation-bank-migration-'));
  const legacy = new (require('better-sqlite3'))(path.join(directory, 'quotation-invoice.db'));
  legacy.exec(`CREATE TABLE companies (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, seller_name TEXT NOT NULL, tax_id TEXT, address TEXT, tax_address TEXT NOT NULL DEFAULT '', phone TEXT, email TEXT, logo_path TEXT, signature_path TEXT NOT NULL DEFAULT '', customer_name TEXT NOT NULL DEFAULT '', customer_company TEXT NOT NULL DEFAULT '', customer_email TEXT NOT NULL DEFAULT '', customer_address TEXT NOT NULL DEFAULT '', customer_tax_id TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1)`);
  legacy.close();

  const database = new AppDatabase(directory);
  const company = database.upsertCompany({ name: 'Legacy Seller', sellerName: 'Owner', bankName: 'SCB' });
  assert.equal(company.bank_name, 'SCB');
  database.close();
});

test('creates companies with active status and reactivates a saved company', () => {
  const database = new AppDatabase(require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'quotation-company-active-')));
  const company = database.upsertCompany({ name: 'Seller', sellerName: 'Owner' });

  assert.equal(database.db.prepare('SELECT active FROM companies WHERE id = ?').get(company.id).active, 1);
  assert.equal(database.deactivateCompany(company.id), true);
  assert.deepEqual(database.listCompanies(), []);

  const saved = database.upsertCompany({ id: company.id, name: 'Seller', sellerName: 'Owner Updated' });
  assert.equal(saved.active, 1);
  assert.equal(database.listCompanies()[0].seller_name, 'Owner Updated');
  database.close();
});

test('lists customer companies saved before their first document', () => {
  const database = new AppDatabase(require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'quotation-customer-company-list-')));
  const seller = database.upsertCompany({ name: 'Seller', sellerName: 'Owner' });

  database.upsertCustomer(seller.id, { name: 'Customer One', company: 'Customer Co', email: 'customer@example.com' });

  assert.deepEqual(database.listCustomerCompanies(), ['Customer Co']);
  database.close();
});

test('lists unique customer emails for the same customer company', () => {
  const database = new AppDatabase(require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'quotation-customer-emails-')));
  const seller = database.upsertCompany({ name: 'Seller', sellerName: 'Owner' });

  database.upsertCustomer(seller.id, { name: 'Contact One', company: 'Customer Co', email: 'one@example.com' });
  database.upsertCustomer(seller.id, { name: 'Contact Two', company: 'customer co ', email: 'one@example.com' });
  database.upsertCustomer(seller.id, { name: 'Contact Three', company: 'Customer Co', email: 'three@example.com' });
  database.upsertCustomer(seller.id, { name: 'Other', company: 'Other Co', email: 'other@example.com' });

  assert.deepEqual(database.listCustomerEmails('CUSTOMER CO').sort(), ['one@example.com', 'three@example.com']);
  assert.deepEqual(database.listCustomerEmails(''), []);
  database.close();
});

test('updates an existing customer from the customer modal', () => {
  const database = new AppDatabase(require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'quotation-customer-update-')));
  const seller = database.upsertCompany({ name: 'Seller', sellerName: 'Owner' });
  const customer = database.upsertCustomer(seller.id, { name: 'DON', company: 'Customer Co', email: 'TEST' });

  const updated = database.upsertCustomer(seller.id, { id: customer.id, name: 'DON Updated', company: 'Customer Co', email: 'UPDATED' });

  assert.equal(updated.id, customer.id);
  assert.equal(updated.name, 'DON Updated');
  assert.equal(updated.email, 'UPDATED');
  database.close();
});

test('stores multiple customers under one seller company', () => {
  const database = new AppDatabase(require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'quotation-customers-')));
  const company = database.upsertCompany({ name: 'Seller', sellerName: 'Owner' });
  const first = database.upsertCustomer(company.id, { name: 'Contact One', company: 'Customer One' });
  const second = database.upsertCustomer(company.id, { name: 'Contact Two', company: 'Customer Two' });

  assert.equal(database.listCustomers(company.id).length, 2);
  assert.equal(database.findCustomer(first.id).company, 'Customer One');
  assert.equal(database.findCustomer(second.id).company, 'Customer Two');
  database.close();
});

test('filters document history by company, type, and customer', () => {
  const database = new AppDatabase(require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'quotation-history-')));
  const firstCompany = database.upsertCompany({ name: 'Seller One', sellerName: 'Owner' });
  const secondCompany = database.upsertCompany({ name: 'Seller Two', sellerName: 'Owner' });
  const lines = [{ category: 'goods', description: 'Item', quantity: 1, unitPrice: 100 }];

  saveDocument(database, { companyId: firstCompany.id, type: 'quotation', issueDate: '2026-09-01', customerName: 'Acme Contact', customerCompany: 'Acme Co.', lines });
  saveDocument(database, { companyId: firstCompany.id, type: 'invoice', issueDate: '2026-09-02', customerName: 'Beta Contact', customerCompany: 'Beta Co.', lines });
  saveDocument(database, { companyId: secondCompany.id, type: 'quotation', issueDate: '2026-09-03', customerName: 'Acme Contact', customerCompany: 'Acme Co.', lines });

  assert.deepEqual(database.listDocuments({ companyId: firstCompany.id, type: 'quotation', customer: 'acme' }).map(document => document.customer_name), ['Acme Contact']);
  assert.deepEqual(database.listDocuments({ companyId: firstCompany.id, type: 'all', customer: 'co.' }).map(document => document.type), ['invoice', 'quotation']);
  assert.deepEqual(database.listDocuments({ companyId: secondCompany.id }).map(document => document.company_id), [secondCompany.id]);
  database.close();
});

test('filters document history by a partial document number', () => {
  const database = new AppDatabase(require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'quotation-number-filter-')));
  const company = database.upsertCompany({ name: 'Seller', sellerName: 'Owner' });
  const lines = [{ category: 'goods', description: 'Item', quantity: 1, unitPrice: 100 }];

  saveDocument(database, { companyId: company.id, type: 'quotation', issueDate: '2026-09-01', customerName: 'Customer', lines });
  saveDocument(database, { companyId: company.id, type: 'quotation', issueDate: '2026-09-01', customerName: 'Customer', lines: [{ ...lines[0], unitPrice: 200 }] });

  const matching = database.listDocuments({ customerCompany: '', number: '002' });
  assert.equal(matching.length, 1);
  assert.equal(matching[0].number, 'QT-202609-002');
  database.close();
});

test('filters document history by customer company', () => {
  const database = new AppDatabase(require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'quotation-customer-history-')));
  const seller = database.upsertCompany({ name: 'Seller', sellerName: 'Owner' });
  const lines = [{ category: 'goods', description: 'Item', quantity: 1, unitPrice: 100 }];

  saveDocument(database, { companyId: seller.id, type: 'quotation', issueDate: '2026-09-01', customerName: 'One Contact', customerCompany: 'Customer One', lines });
  saveDocument(database, { companyId: seller.id, type: 'invoice', issueDate: '2026-09-02', customerName: 'Two Contact', customerCompany: 'Customer Two', lines });

  assert.deepEqual(database.listCustomerCompanies().sort(), ['Customer One', 'Customer Two']);
  assert.deepEqual(database.listDocuments({ customerCompany: 'Customer Two' }).map(document => document.customer_name), ['Two Contact']);
  database.close();
});

test('stores multiple quotations under one project and carries the project to invoices', () => {
  const database = new AppDatabase(require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'quotation-project-')));
  const company = database.upsertCompany({ name: 'Seller', sellerName: 'Owner' });
  const project = database.createProject({ companyId: company.id, name: 'Office Renovation', code: 'OFFICE-01', customerCompany: 'Customer Co.', customerName: 'Customer' });
  const lines = [{ category: 'goods', description: 'Item', quantity: 1, unitPrice: 100 }];

  const firstQuotation = saveDocument(database, {
    companyId: company.id, type: 'quotation', projectId: project.id, issueDate: '2026-09-01',
    customerName: 'Customer', customerCompany: 'Customer Co.', lines
  });
  const secondQuotation = saveDocument(database, {
    companyId: company.id, type: 'quotation', projectId: project.id, issueDate: '2026-09-02',
    customerName: 'Customer', customerCompany: 'Customer Co.', lines: [{ ...lines[0], unitPrice: 120 }]
  });
  const invoice = createDocumentFromSource(database, secondQuotation.id, 'invoice');
  [firstQuotation, secondQuotation, invoice].forEach(document => database.db.prepare('UPDATE documents SET pdf_path = ? WHERE id = ?').run('quotation.pdf', document.id));

  assert.notEqual(firstQuotation.number, secondQuotation.number);
  assert.equal(firstQuotation.project_id, project.id);
  assert.equal(secondQuotation.project_id, project.id);
  assert.equal(invoice.project_id, project.id);
  assert.deepEqual(database.listProjectDocuments(project.id).map(document => document.id), [invoice.id, secondQuotation.id, firstQuotation.id]);
  database.close();
});

test('rejects documents linked to a project from another company', () => {
  const database = new AppDatabase(require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'quotation-project-company-')));
  const firstCompany = database.upsertCompany({ name: 'Seller One', sellerName: 'Owner' });
  const secondCompany = database.upsertCompany({ name: 'Seller Two', sellerName: 'Owner' });
  const project = database.createProject({ companyId: firstCompany.id, name: 'Office Renovation' });

  assert.throws(() => saveDocument(database, {
    companyId: secondCompany.id, type: 'quotation', projectId: project.id, customerName: 'Customer',
    lines: [{ category: 'goods', description: 'Item', quantity: 1, unitPrice: 100 }]
  }), /project.*company/i);
  database.close();
});

test('shares one customer company across distinct contacts', () => {
  const database = new AppDatabase(require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'quotation-shared-customer-company-')));
  const company = database.upsertCompany({ name: 'Seller', sellerName: 'Owner' });
  database.upsertCustomer(company.id, { name: 'Contact One', company: 'Customer Co.', email: 'one@example.com' });
  database.upsertCustomer(company.id, { name: 'Contact Two', company: 'Customer Co.', email: 'two@example.com' });

  const customers = database.listCustomers(company.id);
  assert.equal(customers.length, 2);
  assert.deepEqual(customers.map(customer => customer.email).sort(), ['one@example.com', 'two@example.com']);
  assert.equal(customers[0].company, 'Customer Co.');
  assert.equal(customers[1].company, 'Customer Co.');
  database.close();
});

test('links a quotation, invoice, receipt, and withholding certificate', () => {
  const database = new AppDatabase(require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'quotation-document-links-')));
  const company = database.upsertCompany({ name: 'Seller', sellerName: 'Owner' });
  const quotation = saveDocument(database, {
    companyId: company.id, type: 'quotation', issueDate: '2026-09-01', customerName: 'Customer',
    lines: [{ category: 'goods', description: 'Item', quantity: 1, unitPrice: 100 }]
  });
  const invoice = createDocumentFromSource(database, quotation.id, 'invoice', {
    lines: [{ category: 'goods', description: 'Should not replace source', quantity: 9, unitPrice: 999 }]
  });
  const receipt = createDocumentFromSource(database, invoice.id, 'receipt', { notes: 'รับเงินงวดแรก' });
  const certificate = createDocumentFromSource(database, receipt.id, 'withholding_certificate', { notes: '50 ทวิ' });

  assert.deepEqual(database.listLinkedDocuments(invoice.id, 'incoming').map(document => document.id), [quotation.id]);
  assert.equal(database.listDocumentLines(invoice.id)[0].description, 'Item');
  assert.deepEqual(database.listLinkedDocuments(invoice.id, 'outgoing').map(document => document.id), [receipt.id]);
  assert.equal(database.findDocument(certificate.id).type, 'withholding_certificate');
  assert.equal(database.listMonitoring(company.id).find(document => document.id === quotation.id).monitoring_status, 'completed');
  assert.equal(database.listMonitoring(company.id).find(document => document.id === invoice.id).monitoring_status, 'completed');
  assert.equal(database.listMonitoring(company.id).find(document => document.id === receipt.id).monitoring_status, 'completed');
  database.close();
});

test('stores withholding certificate payment metadata', () => {
  const database = new AppDatabase(require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'quotation-withholding-fields-')));
  const company = database.upsertCompany({ name: 'Seller', sellerName: 'Owner' });
  const receipt = saveDocument(database, {
    companyId: company.id, type: 'receipt', issueDate: '2026-09-01', customerName: 'Customer',
    lines: [{ category: 'labor', description: 'Consulting', quantity: 1, unitPrice: 1000 }]
  });
  const certificate = createDocumentFromSource(database, receipt.id, 'withholding_certificate', {
    paymentDate: '2026-09-05', incomeType: 'ค่าบริการ', taxFormType: 'ภ.ง.ด.3'
  });

  assert.equal(certificate.payment_date, '2026-09-05');
  assert.equal(certificate.income_type, 'ค่าบริการ');
  assert.equal(certificate.tax_form_type, 'ภ.ง.ด.3');
  database.close();
});

test('stores a customer-provided withholding certificate attachment', () => {
  const fs = require('node:fs');
  const database = new AppDatabase(fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'quotation-withholding-attachment-')));
  const company = database.upsertCompany({ name: 'Seller', sellerName: 'Owner' });
  const receipt = saveDocument(database, {
    companyId: company.id, type: 'receipt', issueDate: '2026-09-01', customerName: 'Customer',
    lines: [{ category: 'labor', description: 'Consulting', quantity: 1, unitPrice: 1000 }]
  });
  const attachmentPath = require('node:path').join(require('node:os').tmpdir(), `customer-50-tawi-${Date.now()}.pdf`);
  fs.writeFileSync(attachmentPath, 'customer certificate');
  const certificate = createAttachmentFromSource(database, receipt.id, attachmentPath, 'customer-50-tawi.pdf');

  assert.equal(certificate.type, 'withholding_certificate');
  assert.equal(certificate.attachment_path, attachmentPath);
  assert.equal(certificate.attachment_name, 'customer-50-tawi.pdf');
  assert.deepEqual(database.listLinkedDocuments(receipt.id, 'outgoing').map(document => document.id), [certificate.id]);
  fs.unlinkSync(attachmentPath);
  database.close();
});

test('rejects a second invoice from the same quotation', () => {
  const database = new AppDatabase(require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'quotation-duplicate-invoice-')));
  const company = database.upsertCompany({ name: 'Seller', sellerName: 'Owner' });
  const quotation = saveDocument(database, {
    companyId: company.id, type: 'quotation', customerName: 'Customer',
    lines: [{ category: 'goods', description: 'Item', quantity: 1, unitPrice: 100 }]
  });
  createDocumentFromSource(database, quotation.id, 'invoice');

  assert.throws(() => createDocumentFromSource(database, quotation.id, 'invoice'), /Invoice already exists/i);
  assert.equal(database.db.prepare("SELECT COUNT(*) AS count FROM documents WHERE type = 'invoice'").get().count, 1);
  database.close();
});

test('blocks quotation revisions while an invoice exists and unlocks after deletion', () => {
  const database = new AppDatabase(require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'quotation-lock-invoice-')));
  const company = database.upsertCompany({ name: 'Seller', sellerName: 'Owner' });
  const quotation = saveDocument(database, {
    companyId: company.id, type: 'quotation', customerName: 'Customer',
    lines: [{ category: 'goods', description: 'Item', quantity: 1, unitPrice: 100 }]
  });
  const invoice = createDocumentFromSource(database, quotation.id, 'invoice');

  assert.equal(database.listDocuments({ companyId: company.id }).find(document => document.id === quotation.id).edit_locked, 1);
  assert.equal(database.listDocuments({ companyId: company.id }).find(document => document.id === invoice.id).edit_locked, 0);

  assert.throws(() => saveDocument(database, {
    id: quotation.id, companyId: company.id, type: 'quotation', customerName: 'Customer',
    lines: [{ category: 'goods', description: 'Updated item', quantity: 1, unitPrice: 120 }]
  }), /ลบ Invoice ก่อนแก้ไข Quotation/);

  database.deleteDocument(invoice.id);
  const revision = saveDocument(database, {
    id: quotation.id, companyId: company.id, type: 'quotation', customerName: 'Customer',
    lines: [{ category: 'goods', description: 'Updated item', quantity: 1, unitPrice: 120 }]
  });
  assert.equal(revision.revision, 1);
  database.close();
});

test('blocks invoice revisions while a receipt exists and unlocks after deletion', () => {
  const database = new AppDatabase(require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'quotation-lock-receipt-')));
  const company = database.upsertCompany({ name: 'Seller', sellerName: 'Owner' });
  const invoice = saveDocument(database, {
    companyId: company.id, type: 'invoice', customerName: 'Customer',
    lines: [{ category: 'goods', description: 'Item', quantity: 1, unitPrice: 100 }]
  });
  const receipt = createDocumentFromSource(database, invoice.id, 'receipt', { paymentAmount: 100, paymentDate: '2026-09-01', paymentMethod: 'cash', paymentStatus: 'paid' });

  assert.equal(database.listDocuments({ companyId: company.id }).find(document => document.id === invoice.id).edit_locked, 1);

  assert.throws(() => saveDocument(database, {
    id: invoice.id, companyId: company.id, type: 'invoice', customerName: 'Customer',
    lines: [{ category: 'goods', description: 'Updated item', quantity: 1, unitPrice: 120 }]
  }), /ลบ Receipt ก่อนแก้ไข Invoice/);

  database.deleteDocument(receipt.id);
  const revision = saveDocument(database, {
    id: invoice.id, companyId: company.id, type: 'invoice', customerName: 'Customer',
    lines: [{ category: 'goods', description: 'Updated item', quantity: 1, unitPrice: 120 }]
  });
  assert.equal(revision.revision, 1);
  database.close();
});
