const crypto = require('node:crypto');
const { calculateTotals } = require('./calculations');

function nextDocumentNumber(db, companyId, type, year) {
  const prefix = type === 'quotation' ? 'QT' : type === 'invoice' ? 'INV' : 'REC';
  const rows = db.db.prepare('SELECT number FROM documents WHERE company_id = ? AND type = ? AND number LIKE ?').all(companyId, type, `${prefix}-${year}-%`);
  const max = rows.reduce((value, row) => {
    const match = String(row.number).match(/(\d+)$/);
    return Math.max(value, match ? Number(match[1]) : 0);
  }, 0);
  return `${prefix}-${year}-${String(max + 1).padStart(4, '0')}`;
}

function saveDocument(db, input) {
  if (!input.companyId || !input.type || !input.customerName || !input.lines?.length) {
    throw new Error('Company, type, customer, and at least one line are required.');
  }
  const company = db.findCompany(input.companyId);
  if (!company) throw new Error('Company not found.');
  const existing = input.id ? db.db.prepare('SELECT * FROM documents WHERE id = ?').get(input.id) : null;
  const now = new Date().toISOString();
  const issueDate = input.issueDate || now.slice(0, 10);
  const year = issueDate.slice(0, 4);
  const totals = calculateTotals(input.lines, input.discountType, input.discountValue);
  const id = input.id || crypto.randomUUID();
  const number = existing ? existing.number : nextDocumentNumber(db, company.id, input.type, year);
  const revision = existing ? existing.revision + 1 : 0;
  const record = {
    id, company_id: company.id, type: input.type, number, revision,
    customer_name: input.customerName, issue_date: issueDate, notes: input.notes || '',
    subtotal: totals.subtotal, goods_total: totals.goodsTotal, labor_total: totals.laborTotal,
    discount_type: input.discountType || 'fixed', discount_value: Number(input.discountValue) || 0,
    discount: totals.discount, vat: 0, withholding_rate: 3, withholding_tax: totals.withholdingTax,
    total: totals.total, payable: totals.payable, pdf_path: '', backup_status: 'pending',
    created_at: existing ? existing.created_at : now, updated_at: now
  };

  const transaction = db.db.transaction(() => {
    db.db.prepare(`INSERT INTO documents (id,company_id,type,number,revision,customer_name,issue_date,notes,subtotal,goods_total,labor_total,discount_type,discount_value,discount,vat,withholding_rate,withholding_tax,total,payable,pdf_path,backup_status,created_at,updated_at)
      VALUES (@id,@company_id,@type,@number,@revision,@customer_name,@issue_date,@notes,@subtotal,@goods_total,@labor_total,@discount_type,@discount_value,@discount,@vat,@withholding_rate,@withholding_tax,@total,@payable,@pdf_path,@backup_status,@created_at,@updated_at)`).run(record);
    if (existing) db.db.prepare('DELETE FROM document_lines WHERE document_id = ?').run(id);
    const insertLine = db.db.prepare('INSERT INTO document_lines (id,document_id,category,description,quantity,unit_price,line_total) VALUES (?,?,?,?,?,?,?)');
    for (const line of input.lines) {
      const quantity = Number(line.quantity) || 0;
      const unitPrice = Number(line.unitPrice) || 0;
      insertLine.run(crypto.randomUUID(), id, line.category || 'goods', line.description || '', quantity, unitPrice, quantity * unitPrice);
    }
  });
  transaction();
  return { ...record, lines: input.lines };
}

module.exports = { nextDocumentNumber, saveDocument };
