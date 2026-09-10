const crypto = require('node:crypto');
const { calculateTotals } = require('./calculations');

function todayIsoDate() {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

function validateIssueDate(issueDate, existingIssueDate = '', today = todayIsoDate()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(issueDate || ''))) throw new Error('กรุณาเลือก Issued Date ให้ถูกต้อง');
  if (issueDate > today) throw new Error('ห้ามเลือกวันที่เกินวันปัจจุบัน');
  if (existingIssueDate && issueDate < existingIssueDate) throw new Error('Revision ห้ามเลือกวันที่ย้อนหลังจากเอกสารเดิม');
}

function nextDocumentNumber(db, companyId, type, yearMonth) {
  const normalizedType = String(type || '').toLowerCase();
  const prefix = { quotation: 'QT', invoice: 'INV', receipt: 'RC' }[normalizedType] || '';
  const numberPrefix = prefix ? `${prefix}-${yearMonth}-` : `${yearMonth}-`;
  const rows = db.db.prepare('SELECT number FROM documents WHERE company_id = ? AND type = ? AND number LIKE ?').all(companyId, normalizedType, `${numberPrefix}%`);
  const numberPattern = new RegExp(`^${numberPrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\d+)$`);
  const max = rows.reduce((value, row) => {
    const match = String(row.number).match(numberPattern);
    return Math.max(value, match ? Number(match[1]) : 0);
  }, 0);
  return `${numberPrefix}${String(max + 1).padStart(3, '0')}`;
}

function hasDocumentChanges(db, existing, input) {
  const values = [
    ['company_id', input.companyId], ['project_id', input.projectId || existing.project_id || ''], ['type', input.type], ['customer_name', input.customerName],
    ['customer_company', input.customerCompany || ''], ['customer_email', input.customerEmail || ''],
    ['customer_address', input.customerAddress || ''], ['customer_tax_id', input.customerTaxId || ''],
    ['project_name', input.projectName || ''], ['operation_station', input.operationStation || ''], ['issue_date', input.issueDate || existing.issue_date],
    ['validity_date', input.validityDate || ''], ['issued_by', input.issuedBy || existing.issued_by || ''],
    ['payment_date', input.paymentDate || ''], ['payment_method', input.paymentMethod || ''], ['payment_status', input.paymentStatus || ''], ['payment_amount', Number(input.paymentAmount) || 0], ['invoice_reference', input.invoiceReference || ''], ['cheque_number', input.chequeNumber || ''], ['cheque_bank', input.chequeBank || ''], ['cheque_date', input.chequeDate || ''], ['income_type', input.incomeType || ''], ['tax_form_type', input.taxFormType || ''],
    ['notes', input.notes || ''], ['discount_type', input.discountType || 'fixed'],
    ['discount_value', Number(input.discountValue) || 0]
  ];
  if (values.some(([field, value]) => String(existing[field] ?? '') !== String(value ?? ''))) return true;
  const existingLines = db.listDocumentLines(existing.id).map(line => ({ category: line.category, description: line.description, quantity: Number(line.quantity) || 0, unitPrice: Number(line.unit_price) || 0 }));
  const inputLines = input.lines.map(line => ({ category: line.category || 'goods', description: line.description || '', quantity: Number(line.quantity) || 0, unitPrice: Number(line.unitPrice) || 0 }));
  return JSON.stringify(existingLines) !== JSON.stringify(inputLines);
}

function saveDocument(db, input) {
  const validLines = input.lines?.filter(line => String(line.description || '').trim() && Number(line.quantity) > 0) || [];
  if (!input.companyId || !input.type || !input.customerName || !validLines.length) {
    throw new Error('Company, type, customer, and at least one item are required.');
  }
  const company = db.findCompany(input.companyId);
  if (!company) throw new Error('Company not found.');
  const existing = input.id ? db.db.prepare('SELECT * FROM documents WHERE id = ?').get(input.id) : null;
  const projectId = input.projectId || existing?.project_id || '';
  const project = projectId ? db.findProject(projectId) : null;
  if (projectId && !project) throw new Error('Project not found.');
  if (project && project.company_id !== company.id) throw new Error('Project belongs to another company.');
  const issueDate = input.issueDate || todayIsoDate();
  validateIssueDate(issueDate, existing?.issue_date || '');
  if (existing) {
    const blockingType = { quotation: 'invoice', invoice: 'receipt' }[existing.type];
    if (blockingType) {
      const blockingLinkType = `${existing.type}_to_${blockingType}`;
      const linkedDocument = db.db.prepare(`SELECT 1
        FROM document_links
        JOIN documents source ON source.id = document_links.source_document_id
        WHERE source.company_id = ? AND source.type = ? AND source.number = ? AND document_links.link_type = ?
        LIMIT 1`).get(existing.company_id, existing.type, existing.number, blockingLinkType);
      if (linkedDocument) throw new Error(`ลบ ${blockingType === 'invoice' ? 'Invoice' : 'Receipt'} ก่อนแก้ไข ${existing.type === 'quotation' ? 'Quotation' : 'Invoice'}`);
    }
  }
  if (existing && !hasDocumentChanges(db, existing, input)) throw new Error('ไม่มีการเปลี่ยนแปลง จึงไม่สามารถบันทึก Revision ใหม่ได้');
  const now = new Date().toISOString();
  const yearMonth = issueDate.slice(0, 7).replace('-', '');
  const totals = calculateTotals(validLines, input.discountType, input.discountValue);
  const id = existing ? crypto.randomUUID() : (input.id || crypto.randomUUID());
  const existingNumberParts = existing ? String(existing.number).split('-') : [];
  const existingYearMonth = existingNumberParts.length >= 3 ? existingNumberParts[1] : existingNumberParts[0];
  const number = existing && existingYearMonth === yearMonth ? existing.number : nextDocumentNumber(db, company.id, input.type, yearMonth);
  const revision = existing ? existing.revision + 1 : 0;
  const record = {
    id, company_id: company.id, project_id: projectId || null, type: input.type, number, revision,
    customer_name: input.customerName, customer_company: input.customerCompany || '', customer_email: input.customerEmail || '', customer_address: input.customerAddress || '', customer_tax_id: input.customerTaxId || '', project_name: input.projectName || project?.name || '', operation_station: input.operationStation || '', issue_date: issueDate,
    validity_date: input.validityDate || (input.type === 'quotation' ? '30 days' : ''), issued_by: input.issuedBy || company.seller_name, notes: input.notes || '',
    subtotal: totals.subtotal, goods_total: totals.goodsTotal, labor_total: totals.laborTotal,
    discount_type: input.discountType || 'fixed', discount_value: Number(input.discountValue) || 0,
    discount: totals.discount, vat: 0, withholding_rate: 3, withholding_tax: totals.withholdingTax,
    payment_date: input.paymentDate || '', payment_method: input.paymentMethod || '', payment_status: input.paymentStatus || '', payment_amount: Number(input.paymentAmount) || 0, invoice_reference: input.invoiceReference || '', cheque_number: input.chequeNumber || '', cheque_bank: input.chequeBank || '', cheque_date: input.chequeDate || '', income_type: input.incomeType || '', tax_form_type: input.taxFormType || '',
    attachment_path: input.attachmentPath || '', attachment_name: input.attachmentName || '',
    total: totals.total, payable: totals.payable, pdf_path: '', backup_status: 'pending',
    created_at: existing ? existing.created_at : now, updated_at: now
  };

  const transaction = db.db.transaction(() => {
    db.db.prepare(`INSERT INTO documents (id,company_id,project_id,type,number,revision,customer_name,customer_company,customer_email,customer_address,customer_tax_id,project_name,operation_station,issue_date,validity_date,issued_by,notes,subtotal,goods_total,labor_total,discount_type,discount_value,discount,vat,withholding_rate,withholding_tax,payment_date,payment_method,payment_status,payment_amount,invoice_reference,cheque_number,cheque_bank,cheque_date,income_type,tax_form_type,attachment_path,attachment_name,total,payable,pdf_path,backup_status,created_at,updated_at)
      VALUES (@id,@company_id,@project_id,@type,@number,@revision,@customer_name,@customer_company,@customer_email,@customer_address,@customer_tax_id,@project_name,@operation_station,@issue_date,@validity_date,@issued_by,@notes,@subtotal,@goods_total,@labor_total,@discount_type,@discount_value,@discount,@vat,@withholding_rate,@withholding_tax,@payment_date,@payment_method,@payment_status,@payment_amount,@invoice_reference,@cheque_number,@cheque_bank,@cheque_date,@income_type,@tax_form_type,@attachment_path,@attachment_name,@total,@payable,@pdf_path,@backup_status,@created_at,@updated_at)`).run(record);
    const insertLine = db.db.prepare('INSERT INTO document_lines (id,document_id,category,description,quantity,unit_price,line_total) VALUES (?,?,?,?,?,?,?)');
    for (const line of validLines) {
      const quantity = Number(line.quantity) || 0;
      const unitPrice = Number(line.unitPrice) || 0;
      insertLine.run(crypto.randomUUID(), id, line.category || 'goods', line.description || '', quantity, unitPrice, quantity * unitPrice);
    }
  });
  transaction();
  return { ...record, lines: validLines };
}

function createDocumentFromSource(db, sourceId, type, overrides = {}) {
  const source = db.findDocument(sourceId);
  if (!source) throw new Error('Source document not found.');
  if (source.type === 'quotation' && type === 'invoice' && db.listLinkedDocuments(sourceId, 'outgoing').some(document => document.type === 'invoice')) {
    throw new Error('Invoice already exists for this Quotation.');
  }
  const lines = db.listDocumentLines(sourceId).map(line => ({ category: line.category, description: line.description, quantity: line.quantity, unitPrice: line.unit_price }));
  const saved = saveDocument(db, {
    companyId: source.company_id,
    type,
    projectId: source.project_id || undefined,
    issueDate: overrides.issueDate,
    projectName: source.project_name,
    operationStation: source.operation_station,
    customerName: source.customer_name,
    customerCompany: source.customer_company,
    customerEmail: source.customer_email,
    customerTaxId: source.customer_tax_id,
    customerAddress: source.customer_address,
    validityDate: overrides.validityDate || '',
    issuedBy: source.issued_by,
    notes: overrides.notes || '',
    paymentDate: overrides.paymentDate || '',
    paymentMethod: overrides.paymentMethod || '',
    paymentStatus: overrides.paymentStatus || '',
    paymentAmount: overrides.paymentAmount || 0,
    invoiceReference: type === 'receipt' ? source.number : overrides.invoiceReference || '',
    chequeNumber: overrides.chequeNumber || '',
    chequeBank: overrides.chequeBank || '',
    chequeDate: overrides.chequeDate || '',
    incomeType: overrides.incomeType || '',
    taxFormType: overrides.taxFormType || '',
    discountType: source.discount_type,
    discountValue: source.discount_value,
    ...overrides,
    lines
  });
  db.linkDocuments(sourceId, saved.id, `${source.type}_to_${type}`);
  return saved;
}

function createAttachmentFromSource(db, sourceId, attachmentPath, attachmentName) {
  const source = db.findDocument(sourceId);
  if (!source) throw new Error('Source document not found.');
  const saved = createDocumentFromSource(db, sourceId, 'withholding_certificate', {
    paymentDate: '', incomeType: '', taxFormType: '', attachmentPath, attachmentName
  });
  return saved;
}

module.exports = { nextDocumentNumber, validateIssueDate, saveDocument, createDocumentFromSource, createAttachmentFromSource };
