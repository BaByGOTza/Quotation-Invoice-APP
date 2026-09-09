const MONTHS = 12;

function monthOf(date) {
  const match = String(date || '').match(/^(\d{4})-(\d{2})-/);
  return match ? Number(match[2]) : 0;
}

function projectKey(record) {
  return record.project_id || `name:${String(record.project_name || '').trim().toLocaleLowerCase()}` || 'unassigned';
}

function projectName(record) {
  return String(record.project_name || '').trim() || 'ไม่ระบุ Project';
}

function emptyMonth(month) {
  return { month, income: 0, expense: 0, net: 0, expenseByCategory: {} };
}

function aggregateProjectFinancials({ projects = [], receipts = [], expenses = [], year }) {
  const rows = new Map();
  const getRow = record => {
    const key = projectKey(record);
    if (!rows.has(key)) rows.set(key, { projectId: record.project_id || null, projectName: projectName(record), months: Array.from({ length: MONTHS }, (_value, index) => emptyMonth(index + 1)), total: { income: 0, expense: 0, net: 0 } });
    return rows.get(key);
  };
  projects.forEach(project => { if (!rows.has(project.id)) rows.set(project.id, { projectId: project.id, projectName: project.name, months: Array.from({ length: MONTHS }, (_value, index) => emptyMonth(index + 1)), total: { income: 0, expense: 0, net: 0 } }); });
  const latestReceipts = new Map();
  receipts.filter(receipt => String(receipt.payment_date || '').startsWith(`${year}-`)).forEach(receipt => {
    const current = latestReceipts.get(receipt.number || receipt.id);
    if (!current || Number(receipt.revision) > Number(current.revision)) latestReceipts.set(receipt.number || receipt.id, receipt);
  });
  [...latestReceipts.values()].forEach(receipt => {
    const row = getRow(receipt); const month = row.months[monthOf(receipt.payment_date) - 1]; const amount = Number(receipt.payment_amount) || 0;
    if (!month) return; month.income += amount; row.total.income += amount;
  });
  expenses.filter(expense => String(expense.expense_date || '').startsWith(`${year}-`)).forEach(expense => {
    const row = getRow(expense); const month = row.months[monthOf(expense.expense_date) - 1]; const amount = Number(expense.amount) || 0; const category = expense.category || 'other';
    if (!month) return; month.expense += amount; month.expenseByCategory[category] = (month.expenseByCategory[category] || 0) + amount; row.total.expense += amount;
  });
  rows.forEach(row => { row.months.forEach(month => { month.net = month.income - month.expense; }); row.total.net = row.total.income - row.total.expense; });
  return { rows: [...rows.values()], totals: [...rows.values()].reduce((total, row) => ({ income: total.income + row.total.income, expense: total.expense + row.total.expense, net: total.net + row.total.net }), { income: 0, expense: 0, net: 0 }) };
}

function aggregateWithholding(certificates, year) {
  const latest = new Map();
  certificates.filter(certificate => certificate.type === 'withholding_certificate' && String(certificate.issue_date || '').startsWith(`${year}-`)).forEach(certificate => {
    const current = latest.get(certificate.number);
    if (!current || Number(certificate.revision) > Number(current.revision)) latest.set(certificate.number, certificate);
  });
  const rows = [...latest.values()].map(certificate => ({ projectName: projectName(certificate), projectId: certificate.project_id || null, companyName: certificate.customer_company || '', date: certificate.issue_date, income: Number(certificate.total) || 0, withholdingTax: Number(certificate.withholding_tax) || 0, netReceived: Number(certificate.payable) || 0, number: certificate.number }));
  return { rows, totals: rows.reduce((total, row) => ({ income: total.income + row.income, withholdingTax: total.withholdingTax + row.withholdingTax, netReceived: total.netReceived + row.netReceived, count: total.count + 1 }), { income: 0, withholdingTax: 0, netReceived: 0, count: 0 }) };
}

module.exports = { aggregateProjectFinancials, aggregateWithholding };