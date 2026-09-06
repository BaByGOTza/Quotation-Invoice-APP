const test = require('node:test');
const assert = require('node:assert/strict');
const { calculateDocumentTotals } = require('../src/calculations');

test('calculates subtotal and net total without VAT', () => {
  const result = calculateDocumentTotals(
    [
      { quantity: 2, unitPrice: 1500, category: 'goods' },
      { quantity: 1, unitPrice: 800, category: 'goods' },
      { quantity: 1, unitPrice: 2000, category: 'labor' }
    ],
    'fixed',
    300,
    3
  );

  assert.deepEqual(result, {
    subtotal: 5800,
    goodsTotal: 3800,
    laborTotal: 2000,
    discount: 300,
    vat: 0,
    withholdingTax: 56.9,
    total: 5500,
    payable: 5443.1
  });
});

test('calculates percentage discount and never adds VAT', () => {
  const result = calculateDocumentTotals(
    [{ quantity: 1, unitPrice: 10000, category: 'labor' }],
    'percent',
    10,
    3
  );

  assert.deepEqual(result, {
    subtotal: 10000,
    goodsTotal: 0,
    laborTotal: 10000,
    discount: 1000,
    vat: 0,
    withholdingTax: 270,
    total: 9000,
    payable: 8730
  });
});

test('clamps discount so total cannot become negative', () => {
  const result = calculateDocumentTotals(
    [{ quantity: 1, unitPrice: 500, category: 'goods' }],
    'fixed',
    900,
    3
  );

  assert.deepEqual(result, {
    subtotal: 500,
    goodsTotal: 500,
    laborTotal: 0,
    discount: 500,
    vat: 0,
    withholdingTax: 0,
    total: 0,
    payable: 0
  });
});
