const test = require('node:test');
const assert = require('node:assert/strict');
const { nextDocumentNumber, saveDocument } = require('../src/core/documents');

test('starts new document numbering at one', () => {
  const db = { db: { prepare: () => ({ all: () => [] }) } };
  assert.equal(nextDocumentNumber(db, 'company', 'quotation', '2026'), 'QT-2026-0001');
});

test('rejects documents without lines', () => {
  assert.throws(() => saveDocument({}, { companyId: 'x', type: 'quotation', customerName: 'Customer', lines: [] }), /at least one line/i);
});
