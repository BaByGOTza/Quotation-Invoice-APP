const test = require('node:test');
const assert = require('node:assert/strict');
const { buildDocumentHtml } = require('../src/core/pdf');

test('keeps long PDF tables paginable and summary sections together', () => {
  const lines = Array.from({ length: 80 }, (_, index) => ({
    description: `รายการทดสอบ ${index + 1}`,
    category: index % 2 ? 'labor' : 'goods',
    quantity: 1,
    unit_price: 100,
    line_total: 100
  }));
  const html = buildDocumentHtml({
    type: 'quotation', number: 'QT-TEST-001', issue_date: '2026-09-10', revision: 0,
    customer_name: 'Test Customer', customer_company: '', project_name: 'Long Project',
    goods_total: 4000, labor_total: 4000, subtotal: 8000, discount: 0,
    discount_type: 'fixed', discount_value: 0, withholding_tax: 120, payable: 7880,
    validity_date: '', issued_by: 'Tester', notes: ''
  }, {
    name: 'Test Seller', seller_name: 'Tester', tax_address: '', tax_id: '', phone: '', email: '', logo_path: '', signature_path: ''
  }, lines);

  assert.match(html, /thead \{ display: table-header-group; \}/);
  assert.match(html, /document-context-panel/);
  assert.doesNotMatch(html, /repeatable-document-header/);
  assert.match(html, /<table class="document-table"><thead>[\s\S]*class="document-header-row"[\s\S]*class="header"/);
  assert.match(html, /class="document-closing"[\s\S]*class="summary-wrap"[\s\S]*class="signatures"/);
  assert.match(html, /\.page \{ width: 210mm; min-height: 297mm; padding: 10mm 12mm 9mm;/);
  assert.match(html, /\.document-closing \{ flex: 0 0 auto; margin-top: auto;/);
  assert.match(html, /QT-TEST-001/);
  assert.match(html, /thead \{ display: table-header-group; \}/);
  assert.match(html, /page-break-inside: avoid/);
  assert.match(html, /break-inside: avoid/);
  assert.match(html, /รายการทดสอบ 80/);
});
