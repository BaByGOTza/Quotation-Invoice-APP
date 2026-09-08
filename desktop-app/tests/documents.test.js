const test = require('node:test');
const assert = require('node:assert/strict');
const { nextDocumentNumber, saveDocument } = require('../src/core/documents');
const { buildDocumentHtml } = require('../src/core/pdf');
const { AppDatabase } = require('../src/core/database');

test('starts monthly document numbering at one', () => {
  const db = { db: { prepare: () => ({ all: () => [] }) } };
  assert.equal(nextDocumentNumber(db, 'company', 'quotation', '202609'), '202609-001');
});

test('continues monthly numbering from existing documents', () => {
  const db = { db: { prepare: () => ({ all: () => [
    { number: '202609-001' },
    { number: '202609-007' }
  ] }) } };
  assert.equal(nextDocumentNumber(db, 'company', 'quotation', '202609'), '202609-008');
});

test('rejects documents without lines', () => {
  assert.throws(() => saveDocument({}, { companyId: 'x', type: 'quotation', customerName: 'Customer', lines: [] }), /at least one line/i);
});

test('builds an escaped invoice HTML document with totals and revision', () => {
  const html = buildDocumentHtml({
    type: 'invoice', number: 'INV-2026-0001', revision: 2, issue_date: '2026-09-06',
    customer_name: '<Customer>', subtotal: 1000, goods_total: 400, labor_total: 600,
    discount: 100, vat: 0, withholding_tax: 15, payable: 885
  }, {
    name: 'CustomTech & Co', seller_name: 'Seller', tax_id: '', address: 'Bangkok', phone: '', email: ''
  }, [{ category: 'goods', description: '<Steel>', quantity: 2, unit_price: 200, line_total: 400 }]);

  assert.match(html, /Invoice No/);
  assert.match(html, /Revision:<\/strong>\s*2/);
  assert.match(html, /1,000\.00/);
  assert.match(html, /&lt;Customer&gt;/);
  assert.match(html, /&lt;Steel&gt;/);
  assert.doesNotMatch(html, /<Customer>/);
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
