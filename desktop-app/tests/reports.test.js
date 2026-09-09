const test = require('node:test');
const assert = require('node:assert/strict');
const { aggregateProjectFinancials, aggregateWithholding } = require('../src/core/reports');

test('aggregates income and expenses by project and month', () => {
  const result = aggregateProjectFinancials({
    projects: [{ id: 'project-a', name: 'Project A' }],
    receipts: [{ project_id: 'project-a', payment_date: '2026-01-15', payment_amount: 50000 }],
    expenses: [
      { project_id: 'project-a', expense_date: '2026-01-05', category: 'labor', amount: 8000 },
      { project_id: 'project-a', expense_date: '2026-01-08', category: 'materials', amount: 12500 }
    ],
    year: 2026
  });

  assert.deepEqual(result.rows, [{
    projectId: 'project-a', projectName: 'Project A',
    months: [{ month: 1, income: 50000, expense: 20500, net: 29500, expenseByCategory: { labor: 8000, materials: 12500 } },
      ...Array.from({ length: 11 }, (_value, index) => ({ month: index + 2, income: 0, expense: 0, net: 0, expenseByCategory: {} }))],
    total: { income: 50000, expense: 20500, net: 29500 }
  }]);
});

test('aggregates only latest 50 Thawi certificate and uses certificate amounts', () => {
  const result = aggregateWithholding([
    { id: 'old', number: 'WT-001', revision: 0, issue_date: '2026-01-10', project_id: 'project-a', project_name: 'Project A', customer_company: 'ABC', total: 50000, withholding_tax: 1500, payable: 48500, withholding_rate: 3, type: 'withholding_certificate' },
    { id: 'latest', number: 'WT-001', revision: 1, issue_date: '2026-01-12', project_id: 'project-a', project_name: 'Project A', customer_company: 'ABC', total: 60000, withholding_tax: 1800, payable: 58200, withholding_rate: 3, type: 'withholding_certificate' },
    { id: 'other', number: 'WT-002', revision: 0, issue_date: '2026-02-12', project_id: null, project_name: '', customer_company: 'XYZ', total: 30000, withholding_tax: 900, payable: 29100, withholding_rate: 3, type: 'withholding_certificate' }
  ], 2026);

  assert.deepEqual(result.totals, { income: 90000, withholdingTax: 2700, netReceived: 87300, count: 2 });
  assert.deepEqual(result.rows.map(row => [row.projectName, row.income, row.withholdingTax]), [
    ['Project A', 60000, 1800], ['ไม่ระบุ Project', 30000, 900]
  ]);
});

test('does not count an older receipt revision twice', () => {
  const result = aggregateProjectFinancials({
    projects: [{ id: 'project-a', name: 'Project A' }],
    receipts: [
      { number: 'RC-001', revision: 0, project_id: 'project-a', payment_date: '2026-01-15', payment_amount: 50000 },
      { number: 'RC-001', revision: 1, project_id: 'project-a', payment_date: '2026-01-15', payment_amount: 55000 }
    ], expenses: [], year: 2026
  });

  assert.equal(result.totals.income, 55000);
});