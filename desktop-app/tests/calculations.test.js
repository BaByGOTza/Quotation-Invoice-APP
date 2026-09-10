const test = require('node:test');
const assert = require('node:assert/strict');
const { calculateTotals } = require('../src/core/calculations');

test('applies discount to labor first before calculating labor withholding', () => {
  const result = calculateTotals([
    { category: 'goods', quantity: 2, unitPrice: 100 },
    { category: 'labor', quantity: 3, unitPrice: 200 }
  ], 'fixed', 100);

  assert.deepEqual(result, {
    subtotal: 800,
    goodsTotal: 200,
    laborTotal: 600,
    discount: 100,
    goodsDiscount: 0,
    laborDiscount: 100,
    withholdingBase: 500,
    vat: 0,
    withholdingTax: 15,
    total: 700,
    payable: 685
  });
});

test('clamps discounts and never adds VAT', () => {
  const result = calculateTotals([{ category: 'goods', quantity: 1, unitPrice: 100 }], 'fixed', 999);
  assert.equal(result.discount, 100);
  assert.equal(result.vat, 0);
  assert.equal(result.payable, 0);
});
