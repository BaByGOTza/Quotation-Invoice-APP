const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const Database = require('better-sqlite3');
const { aggregateProjectFinancials, aggregateWithholding } = require('./reports');

function normalizePurchaseUrl(value) {
  const url = String(value || '').trim();
  if (!/^https?:\/\//i.test(url)) return '';
  try { return new URL(url).toString(); } catch { return ''; }
}

class AppDatabase {
  constructor(dataDirectory) {
    fs.mkdirSync(dataDirectory, { recursive: true });
    this.filePath = path.join(dataDirectory, 'quotation-invoice.db');
    this.db = new Database(this.filePath);
    this.db.pragma('journal_mode = WAL');
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS companies (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL UNIQUE,
        seller_name TEXT NOT NULL,
        tax_id TEXT,
        address TEXT,
        tax_address TEXT NOT NULL DEFAULT '',
        phone TEXT,
        email TEXT,
        bank_name TEXT NOT NULL DEFAULT '',
        bank_account_name TEXT NOT NULL DEFAULT '',
        bank_account_number TEXT NOT NULL DEFAULT '',
        bank_branch TEXT NOT NULL DEFAULT '',
        logo_path TEXT,
        signature_path TEXT NOT NULL DEFAULT '',
        customer_name TEXT NOT NULL DEFAULT '',
        customer_company TEXT NOT NULL DEFAULT '',
        customer_email TEXT NOT NULL DEFAULT '',
        customer_address TEXT NOT NULL DEFAULT '',
        customer_tax_id TEXT NOT NULL DEFAULT '',
        active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY,
        company_id TEXT NOT NULL,
        name TEXT NOT NULL,
        code TEXT NOT NULL DEFAULT '',
        customer_name TEXT NOT NULL DEFAULT '',
        customer_company TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'active',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(company_id, name)
      );
      CREATE TABLE IF NOT EXISTS documents (
        id TEXT PRIMARY KEY,
        company_id TEXT NOT NULL,
        project_id TEXT,
        type TEXT NOT NULL,
        number TEXT NOT NULL,
        revision INTEGER NOT NULL DEFAULT 0,
        customer_name TEXT NOT NULL,
        customer_company TEXT NOT NULL DEFAULT '',
        customer_email TEXT NOT NULL DEFAULT '',
        customer_address TEXT NOT NULL DEFAULT '',
        customer_tax_id TEXT NOT NULL DEFAULT '',
        project_name TEXT NOT NULL DEFAULT '',
        issue_date TEXT NOT NULL,
        validity_date TEXT NOT NULL DEFAULT '',
        issued_by TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        subtotal REAL NOT NULL DEFAULT 0,
        goods_total REAL NOT NULL DEFAULT 0,
        labor_total REAL NOT NULL DEFAULT 0,
        discount_type TEXT NOT NULL DEFAULT 'fixed',
        discount_value REAL NOT NULL DEFAULT 0,
        discount REAL NOT NULL DEFAULT 0,
        vat REAL NOT NULL DEFAULT 0,
        withholding_rate REAL NOT NULL DEFAULT 3,
        withholding_tax REAL NOT NULL DEFAULT 0,
        payment_date TEXT NOT NULL DEFAULT '',
        payment_method TEXT NOT NULL DEFAULT '',
        payment_status TEXT NOT NULL DEFAULT '',
        payment_amount REAL NOT NULL DEFAULT 0,
        invoice_reference TEXT NOT NULL DEFAULT '',
        cheque_number TEXT NOT NULL DEFAULT '',
        cheque_bank TEXT NOT NULL DEFAULT '',
        cheque_date TEXT NOT NULL DEFAULT '',
        income_type TEXT NOT NULL DEFAULT '',
        tax_form_type TEXT NOT NULL DEFAULT '',
        attachment_path TEXT NOT NULL DEFAULT '',
        attachment_name TEXT NOT NULL DEFAULT '',
        total REAL NOT NULL DEFAULT 0,
        payable REAL NOT NULL DEFAULT 0,
        pdf_path TEXT NOT NULL DEFAULT '',
        backup_status TEXT NOT NULL DEFAULT 'pending',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(company_id, type, number, revision)
      );
      CREATE TABLE IF NOT EXISTS document_lines (
        id TEXT PRIMARY KEY,
        document_id TEXT NOT NULL,
        category TEXT NOT NULL,
        description TEXT NOT NULL,
        quantity REAL NOT NULL,
        unit_price REAL NOT NULL,
        line_total REAL NOT NULL
      );
      CREATE TABLE IF NOT EXISTS document_links (
        id TEXT PRIMARY KEY,
        source_document_id TEXT NOT NULL,
        target_document_id TEXT NOT NULL,
        link_type TEXT NOT NULL,
        created_at TEXT NOT NULL,
        UNIQUE(source_document_id, target_document_id, link_type)
      );
      CREATE TABLE IF NOT EXISTS customers (
        id TEXT PRIMARY KEY,
        company_id TEXT NOT NULL,
        name TEXT NOT NULL,
        company TEXT NOT NULL DEFAULT '',
        email TEXT NOT NULL DEFAULT '',
        address TEXT NOT NULL DEFAULT '',
        tax_id TEXT NOT NULL DEFAULT '',
        active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(company_id, name, company)
      );
      CREATE TABLE IF NOT EXISTS expenses (
        id TEXT PRIMARY KEY,
        company_id TEXT NOT NULL,
        project_id TEXT NOT NULL,
        project_name TEXT NOT NULL DEFAULT '',
        expense_date TEXT NOT NULL,
        category TEXT NOT NULL,
        description TEXT NOT NULL,
        vendor_name TEXT NOT NULL DEFAULT '',
        amount REAL NOT NULL,
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS standard_prices (
        id TEXT PRIMARY KEY,
        item_number TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL DEFAULT '',
        name TEXT NOT NULL,
        part_number TEXT NOT NULL DEFAULT '',
        brand TEXT NOT NULL DEFAULT '',
        cost_price REAL,
        sell_price REAL NOT NULL,
        quotation_label TEXT NOT NULL DEFAULT '',
        location_pay TEXT NOT NULL DEFAULT '',
        purchase_url TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(name, part_number, brand)
      );
    `);
    const standardPriceColumns = this.db.prepare('PRAGMA table_info(standard_prices)').all();
    if (!standardPriceColumns.some(column => column.name === 'purchase_url')) this.db.exec("ALTER TABLE standard_prices ADD COLUMN purchase_url TEXT NOT NULL DEFAULT ''");
    const companyColumns = this.db.prepare('PRAGMA table_info(companies)').all();
    for (const column of [
      ['customer_address', "TEXT NOT NULL DEFAULT ''"],
      ['customer_tax_id', "TEXT NOT NULL DEFAULT ''"],
      ['tax_address', "TEXT NOT NULL DEFAULT ''"],
      ['signature_path', "TEXT NOT NULL DEFAULT ''"],
      ['bank_name', "TEXT NOT NULL DEFAULT ''"],
      ['bank_account_name', "TEXT NOT NULL DEFAULT ''"],
      ['bank_account_number', "TEXT NOT NULL DEFAULT ''"],
      ['bank_branch', "TEXT NOT NULL DEFAULT ''"],
      ['active', 'INTEGER NOT NULL DEFAULT 1']
    ]) {
      if (!companyColumns.some(existing => existing.name === column[0])) this.db.exec(`ALTER TABLE companies ADD COLUMN ${column[0]} ${column[1]}`);
    }
    this.db.prepare(`INSERT OR IGNORE INTO customers (id,company_id,name,company,email,address,tax_id,active,created_at,updated_at)
      SELECT lower(hex(randomblob(16))), id, customer_name, customer_company, customer_email, customer_address, customer_tax_id, 1, created_at, created_at
      FROM companies
      WHERE active = 1 AND (customer_name <> '' OR customer_company <> '')
        AND NOT EXISTS (SELECT 1 FROM customers WHERE customers.company_id = companies.id)`).run();
    const documentColumns = this.db.prepare('PRAGMA table_info(documents)').all();
    for (const column of [
      ['project_id', 'TEXT'],
      ['customer_email', "TEXT NOT NULL DEFAULT ''"],
      ['customer_company', "TEXT NOT NULL DEFAULT ''"],
      ['customer_address', "TEXT NOT NULL DEFAULT ''"],
      ['customer_tax_id', "TEXT NOT NULL DEFAULT ''"],
      ['validity_date', "TEXT NOT NULL DEFAULT ''"],
      ['issued_by', "TEXT NOT NULL DEFAULT ''"],
      ['project_name', "TEXT NOT NULL DEFAULT ''"],
      ['operation_station', "TEXT NOT NULL DEFAULT ''"],
      ['payment_date', "TEXT NOT NULL DEFAULT ''"],
      ['payment_method', "TEXT NOT NULL DEFAULT ''"],
      ['payment_status', "TEXT NOT NULL DEFAULT ''"],
      ['payment_amount', 'REAL NOT NULL DEFAULT 0'],
      ['invoice_reference', "TEXT NOT NULL DEFAULT ''"],
      ['cheque_number', "TEXT NOT NULL DEFAULT ''"],
      ['cheque_bank', "TEXT NOT NULL DEFAULT ''"],
      ['cheque_date', "TEXT NOT NULL DEFAULT ''"],
      ['income_type', "TEXT NOT NULL DEFAULT ''"],
      ['tax_form_type', "TEXT NOT NULL DEFAULT ''"],
      ['attachment_path', "TEXT NOT NULL DEFAULT ''"],
      ['attachment_name', "TEXT NOT NULL DEFAULT ''"]
    ]) {
      if (!documentColumns.some(existing => existing.name === column[0])) this.db.exec(`ALTER TABLE documents ADD COLUMN ${column[0]} ${column[1]}`);
    }
    this.normalizeReceiptNumbers();
  }

  normalizeReceiptNumbers() {
    this.db.prepare("UPDATE documents SET number = 'RC-' || number WHERE type = 'receipt' AND number NOT LIKE 'RC-%' AND NOT EXISTS (SELECT 1 FROM documents existing WHERE existing.company_id = documents.company_id AND existing.type = 'receipt' AND existing.number = 'RC-' || documents.number)").run();
  }

  close() { this.db.close(); }
  listCompanies() { return this.db.prepare('SELECT * FROM companies WHERE active = 1 ORDER BY name').all(); }
  deactivateCompany(id) { return this.db.prepare('UPDATE companies SET active = 0 WHERE id = ? AND active = 1').run(id).changes > 0; }
  createProject(project) {
    if (!project.companyId || !String(project.name || '').trim()) throw new Error('Project company and name are required.');
    if (!this.findCompany(project.companyId)) throw new Error('Company not found.');
    const now = new Date().toISOString();
    const id = project.id || crypto.randomUUID();
    this.db.prepare(`INSERT INTO projects (id,company_id,name,code,customer_name,customer_company,status,created_at,updated_at)
      VALUES (@id,@company_id,@name,@code,@customer_name,@customer_company,@status,@created_at,@updated_at)
      ON CONFLICT(id) DO UPDATE SET company_id=excluded.company_id,name=excluded.name,code=excluded.code,customer_name=excluded.customer_name,customer_company=excluded.customer_company,status=excluded.status,updated_at=excluded.updated_at`).run({
      id, company_id: project.companyId, name: String(project.name).trim(), code: project.code || '', customer_name: project.customerName || '', customer_company: project.customerCompany || '', status: project.status || 'active', created_at: now, updated_at: now
    });
    return this.findProject(id);
  }
  findProject(id) { return this.db.prepare('SELECT * FROM projects WHERE id = ?').get(id); }
  listProjects(companyId, filters = {}) {
    const conditions = ['projects.status = @status'];
    const parameters = { status: filters.status || 'active' };
    if (companyId) { conditions.push('projects.company_id = @companyId'); parameters.companyId = companyId; }
    if (filters.customerCompany) { conditions.push('LOWER(projects.customer_company) = LOWER(@customerCompany)'); parameters.customerCompany = filters.customerCompany; }
    return this.db.prepare(`SELECT projects.*, companies.name AS company_name
      FROM projects JOIN companies ON companies.id = projects.company_id
      WHERE ${conditions.join(' AND ')}
      ORDER BY projects.updated_at DESC`).all(parameters);
  }
  listCustomers(companyId) { return this.db.prepare('SELECT * FROM customers WHERE company_id = ? AND active = 1 ORDER BY company, name').all(companyId); }
  findCustomer(id) { return this.db.prepare('SELECT * FROM customers WHERE id = ?').get(id); }
    deactivateCustomer(id) { return this.db.prepare('UPDATE customers SET active = 0, updated_at = ? WHERE id = ? AND active = 1').run(new Date().toISOString(), id).changes > 0; }
  createExpense(input) {
    if (!input.companyId || !input.projectId || !input.expenseDate || !input.category || !String(input.description || '').trim() || !(Number(input.amount) > 0)) throw new Error('Company, Project, date, category, description, and a positive amount are required.');
    const company = this.findCompany(input.companyId);
    const project = this.findProject(input.projectId);
    if (!company) throw new Error('Company not found.');
    if (!project || project.company_id !== company.id) throw new Error('Project not found for this company.');
    const now = new Date().toISOString();
    const id = input.id || crypto.randomUUID();
    this.db.prepare(`INSERT INTO expenses (id,company_id,project_id,project_name,expense_date,category,description,vendor_name,amount,notes,created_at,updated_at)
      VALUES (@id,@company_id,@project_id,@project_name,@expense_date,@category,@description,@vendor_name,@amount,@notes,@created_at,@updated_at)
      ON CONFLICT(id) DO UPDATE SET project_id=excluded.project_id,project_name=excluded.project_name,expense_date=excluded.expense_date,category=excluded.category,description=excluded.description,vendor_name=excluded.vendor_name,amount=excluded.amount,notes=excluded.notes,updated_at=excluded.updated_at`).run({
      id, company_id: company.id, project_id: project.id, project_name: project.name, expense_date: input.expenseDate, category: input.category, description: String(input.description).trim(), vendor_name: String(input.vendorName || '').trim(), amount: Number(input.amount), notes: String(input.notes || '').trim(), created_at: now, updated_at: now
    });
    return this.db.prepare('SELECT * FROM expenses WHERE id = ?').get(id);
  }
  listExpenses(filters = {}) {
    const conditions = []; const parameters = {};
    if (filters.companyId) { conditions.push('company_id = @companyId'); parameters.companyId = filters.companyId; }
    if (filters.projectId) { conditions.push('project_id = @projectId'); parameters.projectId = filters.projectId; }
    if (filters.year) { conditions.push("expense_date LIKE @year || '-%'"); parameters.year = String(filters.year); }
    if (filters.month) { conditions.push("substr(expense_date, 6, 2) = printf('%02d', @month)"); parameters.month = Number(filters.month); }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    return this.db.prepare(`SELECT * FROM expenses ${where} ORDER BY expense_date DESC, updated_at DESC`).all(parameters);
  }
  countStandardPrices() { return this.db.prepare('SELECT COUNT(*) AS count FROM standard_prices').get().count; }
  importStandardPrices(rows = []) {
    const now = new Date().toISOString();
    const save = this.db.prepare(`INSERT INTO standard_prices (id,item_number,category,name,part_number,brand,cost_price,sell_price,quotation_label,location_pay,purchase_url,created_at,updated_at)
      VALUES (@id,@item_number,@category,@name,@part_number,@brand,@cost_price,@sell_price,@quotation_label,@location_pay,@purchase_url,@created_at,@updated_at)
      ON CONFLICT(name,part_number,brand) DO UPDATE SET item_number=excluded.item_number,category=excluded.category,cost_price=excluded.cost_price,sell_price=excluded.sell_price,quotation_label=excluded.quotation_label,location_pay=excluded.location_pay,purchase_url=excluded.purchase_url,updated_at=excluded.updated_at`);
    const transaction = this.db.transaction(() => rows.map(row => save.run({
      id: row.id || crypto.randomUUID(), item_number: String(row.itemNumber ?? ''), category: row.category || '', name: row.name, part_number: row.partNumber || '', brand: row.brand || '', cost_price: row.costPrice ?? null, sell_price: row.sellPrice, quotation_label: row.quotationLabel || '', location_pay: row.locationPay || '', purchase_url: row.purchaseUrl || '', created_at: now, updated_at: now
    }).changes));
    transaction();
    return this.listStandardPrices();
  }
  saveStandardPrice(input = {}) {
    const category = String(input.category || '').trim();
    const name = String(input.name || '').trim();
    const locationPay = String(input.locationPay || '').trim();
    const purchaseUrl = normalizePurchaseUrl(input.purchaseUrl) || normalizePurchaseUrl(locationPay);
    const costPrice = Number(input.costPrice);
    if (!category || !name || !Number.isFinite(costPrice) || costPrice < 0) throw new Error('กรุณากรอกหมวดหมู่ ชื่อรายการ และต้นทุนที่ถูกต้อง');
    const now = new Date().toISOString();
    const id = input.id || crypto.randomUUID();
    const sellPrice = Math.round(costPrice * 1.4 * 100) / 100;
    this.db.prepare(`INSERT INTO standard_prices (id,item_number,category,name,part_number,brand,cost_price,sell_price,quotation_label,location_pay,purchase_url,created_at,updated_at)
      VALUES (@id,@itemNumber,@category,@name,@partNumber,@brand,@costPrice,@sellPrice,@quotationLabel,@locationPay,@purchaseUrl,@createdAt,@updatedAt)
      ON CONFLICT(id) DO UPDATE SET category=excluded.category,name=excluded.name,part_number=excluded.part_number,brand=excluded.brand,cost_price=excluded.cost_price,sell_price=excluded.sell_price,quotation_label=excluded.quotation_label,location_pay=excluded.location_pay,purchase_url=excluded.purchase_url,updated_at=excluded.updated_at`).run({
      id, itemNumber: String(input.itemNumber || ''), category, name, partNumber: String(input.partNumber || '').trim(), brand: String(input.brand || '').trim(), costPrice, sellPrice, quotationLabel: String(input.quotationLabel || '').trim(), locationPay, purchaseUrl, createdAt: now, updatedAt: now
    });
    return this.db.prepare('SELECT * FROM standard_prices WHERE id = ?').get(id);
  }
  deleteStandardPrice(id) {
    if (!String(id || '').trim()) throw new Error('ไม่พบรายการ Standard price ที่ต้องการลบ');
    return this.db.prepare('DELETE FROM standard_prices WHERE id = ?').run(id).changes > 0;
  }
  listStandardPrices(filters = {}) {
    const conditions = []; const parameters = {};
    if (filters.category) { conditions.push('category = @category'); parameters.category = filters.category; }
    if (filters.search) { conditions.push(`(LOWER(name) LIKE @search OR LOWER(part_number) LIKE @search OR LOWER(brand) LIKE @search OR LOWER(category) LIKE @search)`); parameters.search = `%${String(filters.search).trim().toLocaleLowerCase()}%`; }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    return this.db.prepare(`SELECT * FROM standard_prices ${where} ORDER BY category COLLATE NOCASE, name COLLATE NOCASE, part_number COLLATE NOCASE`).all(parameters);
  }
  getProjectFinancialReport(filters = {}) {
    const projects = this.listProjects(filters.companyId, { status: 'active' });
    const receipts = this.listDocuments({ companyId: filters.companyId, type: 'receipt' });
    return aggregateProjectFinancials({ projects, receipts, expenses: this.listExpenses(filters), year: Number(filters.year) || new Date().getFullYear() });
  }
  getWithholdingReport(filters = {}) {
    const certificates = this.listDocuments({ companyId: filters.companyId, type: 'withholding_certificate' });
    return aggregateWithholding(certificates, Number(filters.year) || new Date().getFullYear());
  }
  listCustomerCompanies() {
    return this.db.prepare(`SELECT company FROM (
      SELECT company, MAX(updated_at) AS last_used_at
      FROM customers
      WHERE active = 1 AND TRIM(company) <> ''
      GROUP BY company
      UNION ALL
      SELECT customer_company AS company, MAX(updated_at) AS last_used_at
      FROM documents
      WHERE TRIM(customer_company) <> ''
      GROUP BY customer_company
    )
    GROUP BY company
    ORDER BY MAX(last_used_at) DESC, company COLLATE NOCASE`).all().map(row => row.company);
  }
  listCustomerEmails(company) {
    const name = String(company || '').trim();
    if (!name) return [];
    return this.db.prepare(`SELECT email FROM (
      SELECT TRIM(email) AS email, updated_at AS last_used_at
      FROM customers
      WHERE active = 1 AND TRIM(email) <> '' AND LOWER(TRIM(company)) = LOWER(@company)
      UNION ALL
      SELECT TRIM(customer_email) AS email, updated_at AS last_used_at
      FROM documents
      WHERE TRIM(customer_email) <> '' AND LOWER(TRIM(customer_company)) = LOWER(@company)
    )
    GROUP BY LOWER(email)
    ORDER BY MAX(last_used_at) DESC`).all({ company: name }).map(row => row.email);
  }
  findCustomerCompany(company) {
    return this.db.prepare(`SELECT company, tax_id, address, name, email
      FROM customers
      WHERE active = 1 AND LOWER(TRIM(company)) = LOWER(TRIM(?))
      ORDER BY updated_at DESC, name
      LIMIT 1`).get(company);
  }
  upsertCustomer(companyId, customer) {
    const existing = customer.id ? this.findCustomer(customer.id) : this.db.prepare('SELECT * FROM customers WHERE company_id = ? AND name = ? AND company = ?').get(companyId, customer.name, customer.company || '');
    const id = customer.id || (existing && existing.id) || crypto.randomUUID();
    const now = new Date().toISOString();
    this.db.prepare(`INSERT INTO customers (id,company_id,name,company,email,address,tax_id,active,created_at,updated_at)
      VALUES (@id,@company_id,@name,@company,@email,@address,@tax_id,1,@created_at,@updated_at)
      ON CONFLICT(id) DO UPDATE SET name=excluded.name,company=excluded.company,email=excluded.email,address=excluded.address,tax_id=excluded.tax_id,active=1,updated_at=excluded.updated_at`).run({
      id, company_id: companyId, name: customer.name || '', company: customer.company || '', email: customer.email || '', address: customer.address || '', tax_id: customer.taxId || '', created_at: existing ? existing.created_at : now, updated_at: now
    });
    return this.findCustomer(id);
  }
  listDocuments(filters = {}) {
    this.normalizeReceiptNumbers();
    const conditions = [];
    const parameters = {};
    if (filters.companyId) { conditions.push('documents.company_id = @companyId'); parameters.companyId = filters.companyId; }
    if (filters.customerCompany) { conditions.push('LOWER(documents.customer_company) = LOWER(@customerCompany)'); parameters.customerCompany = filters.customerCompany; }
    if (filters.type && filters.type !== 'all') { conditions.push('documents.type = @type'); parameters.type = filters.type; }
    if (filters.number?.trim()) { conditions.push('LOWER(documents.number) LIKE LOWER(@number)'); parameters.number = `%${filters.number.trim()}%`; }
    if (filters.customer?.trim()) {
      conditions.push('(LOWER(documents.customer_name) LIKE LOWER(@customer) OR LOWER(documents.customer_company) LIKE LOWER(@customer))');
      parameters.customer = `%${filters.customer.trim()}%`;
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    return this.db.prepare(`SELECT documents.*, companies.name AS company_name,
      (SELECT source.number FROM documents source JOIN document_links link ON link.source_document_id = source.id WHERE link.target_document_id = documents.id AND source.type = 'quotation' LIMIT 1) AS quotation_number,
      (SELECT source.id FROM documents source JOIN document_links link ON link.source_document_id = source.id WHERE link.target_document_id = documents.id AND source.type = 'quotation' LIMIT 1) AS quotation_id,
      (SELECT source.number FROM documents source JOIN document_links link ON link.target_document_id = documents.id ORDER BY link.created_at DESC LIMIT 1) AS reference_number,
      (SELECT source.id FROM documents source JOIN document_links link ON link.target_document_id = documents.id ORDER BY link.created_at DESC LIMIT 1) AS reference_id,
      (SELECT source.type FROM documents source JOIN document_links link ON link.target_document_id = documents.id ORDER BY link.created_at DESC LIMIT 1) AS reference_type,
      CASE WHEN documents.type = 'quotation' AND EXISTS (
        SELECT 1 FROM documents source JOIN document_links link ON link.source_document_id = source.id
        WHERE source.company_id = documents.company_id AND source.type = 'quotation' AND source.number = documents.number AND link.link_type = 'quotation_to_invoice'
      ) OR documents.type = 'invoice' AND EXISTS (
        SELECT 1 FROM documents source JOIN document_links link ON link.source_document_id = source.id
        WHERE source.company_id = documents.company_id AND source.type = 'invoice' AND source.number = documents.number AND link.link_type = 'invoice_to_receipt'
      ) THEN 1 ELSE 0 END AS edit_locked,
      CASE WHEN documents.type = 'invoice' AND EXISTS (
        SELECT 1 FROM documents source JOIN document_links link ON link.source_document_id = source.id
        WHERE source.company_id = documents.company_id AND source.type = 'quotation'
          AND source.number = (SELECT quotation.number FROM documents quotation JOIN document_links quotation_link ON quotation_link.source_document_id = quotation.id WHERE quotation_link.target_document_id = documents.id AND quotation.type = 'quotation' LIMIT 1)
          AND link.link_type = 'quotation_to_invoice'
      ) THEN 1 ELSE 0 END AS reference_edit_locked
      FROM documents JOIN companies ON companies.id = documents.company_id ${where} ORDER BY documents.issue_date DESC, documents.updated_at DESC`).all(parameters);
  }
  findDocument(id) { return this.db.prepare('SELECT * FROM documents WHERE id = ?').get(id); }
  listProjectDocuments(projectId, context = {}) {
    const parameters = {
      projectId: projectId || '',
      companyId: context.companyId || '',
      customerCompany: context.customerCompany || '',
      customerName: context.customerName || '',
      projectName: context.projectName || ''
    };
    const conditions = ["documents.pdf_path <> ''"];
    if (projectId) {
      conditions.push(`(documents.project_id = @projectId OR (
        documents.project_id IS NULL AND documents.company_id = @companyId
        AND LOWER(TRIM(documents.customer_company)) = LOWER(TRIM(@customerCompany))
        AND LOWER(TRIM(documents.customer_name)) = LOWER(TRIM(@customerName))
        AND LOWER(TRIM(documents.project_name)) = LOWER(TRIM(@projectName))
      ))`);
    } else if (context.companyId && context.projectName) {
      conditions.push(`documents.company_id = @companyId
        AND LOWER(TRIM(documents.customer_company)) = LOWER(TRIM(@customerCompany))
        AND LOWER(TRIM(documents.customer_name)) = LOWER(TRIM(@customerName))
        AND LOWER(TRIM(documents.project_name)) = LOWER(TRIM(@projectName))`);
    } else {
      return [];
    }
    return this.db.prepare(`SELECT documents.* FROM documents WHERE ${conditions.join(' AND ')}
      ORDER BY documents.issue_date DESC, documents.type, documents.revision DESC`).all(parameters);
  }
  /*
      (SELECT source.number FROM documents source JOIN document_links link ON link.source_document_id = source.id WHERE link.target_document_id = documents.id AND source.type = 'quotation' LIMIT 1) AS quotation_number,
      (SELECT source.id FROM documents source JOIN document_links link ON link.source_document_id = source.id WHERE link.target_document_id = documents.id AND source.type = 'quotation' LIMIT 1) AS quotation_id,
      (SELECT source.number FROM documents source JOIN document_links link ON link.source_document_id = source.id WHERE link.target_document_id = documents.id ORDER BY link.created_at DESC LIMIT 1) AS reference_number,
      (SELECT source.id FROM documents source JOIN document_links link ON link.source_document_id = source.id WHERE link.target_document_id = documents.id ORDER BY link.created_at DESC LIMIT 1) AS reference_id,
      (SELECT source.type FROM documents source JOIN document_links link ON link.source_document_id = source.id WHERE link.target_document_id = documents.id ORDER BY link.created_at DESC LIMIT 1) AS reference_type
  */
  listDocumentLines(id) { return this.db.prepare('SELECT category,description,quantity,unit_price,line_total FROM document_lines WHERE document_id = ? ORDER BY rowid').all(id); }
  listLinkedDocuments(id, direction = 'both') {
    const queries = [];
    if (direction !== 'outgoing') queries.push('SELECT source_document_id AS document_id FROM document_links WHERE target_document_id = @id');
    if (direction !== 'incoming') queries.push('SELECT target_document_id AS document_id FROM document_links WHERE source_document_id = @id');
    const query = queries.join(' UNION ');
    return query ? this.db.prepare(`SELECT documents.*, document_links.link_type FROM documents JOIN (${query}) linked ON linked.document_id = documents.id LEFT JOIN document_links ON (document_links.source_document_id = @id AND document_links.target_document_id = documents.id) OR (document_links.target_document_id = @id AND document_links.source_document_id = documents.id) ORDER BY documents.issue_date DESC, documents.updated_at DESC`).all({ id }) : [];
  }
  findLatestQuotationForProject(document) {
    const projectCondition = document.project_id ? 'project_id = @projectId' : 'project_id IS NULL AND LOWER(customer_company) = LOWER(@customerCompany) AND LOWER(customer_name) = LOWER(@customerName) AND LOWER(project_name) = LOWER(@projectName)';
    return this.db.prepare(`SELECT * FROM documents WHERE company_id = @companyId AND type = 'quotation' AND ${projectCondition} ORDER BY issue_date DESC, updated_at DESC, revision DESC LIMIT 1`).get({ companyId: document.company_id, projectId: document.project_id, customerCompany: document.customer_company || '', customerName: document.customer_name || '', projectName: document.project_name || '' });
  }
  linkDocuments(sourceDocumentId, targetDocumentId, linkType) {
    const source = this.findDocument(sourceDocumentId);
    const target = this.findDocument(targetDocumentId);
    if (!source || !target) throw new Error('ไม่พบเอกสารที่ต้องการเชื่อม');
    if (source.company_id !== target.company_id) throw new Error('ไม่สามารถเชื่อมเอกสารข้ามบริษัทได้');
    const allowed = { quotation: ['invoice'], invoice: ['receipt', 'withholding_certificate'], receipt: ['withholding_certificate'] };
    if (!allowed[source.type]?.includes(target.type)) throw new Error('ประเภทเอกสารไม่สามารถเชื่อมกันได้');
    const id = crypto.randomUUID();
    this.db.prepare('INSERT OR IGNORE INTO document_links (id,source_document_id,target_document_id,link_type,created_at) VALUES (?,?,?,?,?)').run(id, sourceDocumentId, targetDocumentId, linkType || `${source.type}_to_${target.type}`, new Date().toISOString());
    return this.db.prepare('SELECT * FROM document_links WHERE source_document_id = ? AND target_document_id = ?').get(sourceDocumentId, targetDocumentId);
  }
  listMonitoring(companyId) {
    this.normalizeReceiptNumbers();
    const rows = this.db.prepare(`SELECT documents.*, companies.name AS company_name,
      CASE
        WHEN documents.type = 'quotation' AND NOT EXISTS (SELECT 1 FROM document_links WHERE source_document_id = documents.id AND link_type = 'quotation_to_invoice') THEN 'quotation_pending_invoice'
        WHEN documents.type = 'invoice' AND NOT EXISTS (SELECT 1 FROM document_links WHERE source_document_id = documents.id AND link_type = 'invoice_to_receipt') THEN 'invoice_pending_receipt'
        WHEN documents.type = 'receipt' AND NOT EXISTS (SELECT 1 FROM document_links WHERE source_document_id = documents.id AND link_type = 'receipt_to_withholding_certificate') THEN 'receipt_pending_withholding_certificate'
        ELSE 'completed'
      END AS monitoring_status
      FROM documents JOIN companies ON companies.id = documents.company_id
      WHERE documents.revision = (SELECT MAX(current.revision) FROM documents current WHERE current.number = documents.number)
        AND (@companyId = '' OR documents.company_id = @companyId)
      ORDER BY CASE monitoring_status WHEN 'completed' THEN 1 ELSE 0 END, documents.issue_date DESC, documents.updated_at DESC`).all({ companyId: companyId || '' });
    return rows;
  }
  deleteDocument(id) {
    const transaction = this.db.transaction(() => {
      const document = this.findDocument(id);
      if (!document) return false;
      this.db.prepare('DELETE FROM document_lines WHERE document_id = ?').run(document.id);
      this.db.prepare('DELETE FROM document_links WHERE source_document_id = ? OR target_document_id = ?').run(document.id, document.id);
      return this.db.prepare('DELETE FROM documents WHERE id = ?').run(document.id).changes > 0;
    });
    return transaction();
  }
  findCompany(id) { return this.db.prepare('SELECT * FROM companies WHERE id = ?').get(id); }
  findCompanyByName(name) { return this.db.prepare('SELECT * FROM companies WHERE lower(name) = lower(?)').get(name); }
  upsertCompany(company) {
    const existing = this.findCompanyByName(company.name);
    const id = company.id || (existing && existing.id) || crypto.randomUUID();
    const createdAt = (existing && existing.created_at) || new Date().toISOString();
    this.db.prepare(`INSERT INTO companies (id,name,seller_name,tax_id,address,tax_address,phone,email,bank_name,bank_account_name,bank_account_number,bank_branch,logo_path,signature_path,customer_name,customer_company,customer_email,customer_address,customer_tax_id,created_at)
      VALUES (@id,@name,@seller_name,@tax_id,@address,@tax_address,@phone,@email,@bank_name,@bank_account_name,@bank_account_number,@bank_branch,@logo_path,@signature_path,@customer_name,@customer_company,@customer_email,@customer_address,@customer_tax_id,@created_at)
      ON CONFLICT(id) DO UPDATE SET name=excluded.name,seller_name=excluded.seller_name,tax_id=excluded.tax_id,address=excluded.address,tax_address=excluded.tax_address,phone=excluded.phone,email=excluded.email,bank_name=excluded.bank_name,bank_account_name=excluded.bank_account_name,bank_account_number=excluded.bank_account_number,bank_branch=excluded.bank_branch,logo_path=excluded.logo_path,signature_path=excluded.signature_path,customer_name=excluded.customer_name,customer_company=excluded.customer_company,customer_email=excluded.customer_email,customer_address=excluded.customer_address,customer_tax_id=excluded.customer_tax_id,active=1`).run({
      id, name: company.name, seller_name: company.sellerName, tax_id: company.taxId || '', address: company.address || '', tax_address: company.taxAddress || company.address || '', phone: company.phone || '', email: company.email || '', bank_name: company.bankName || '', bank_account_name: company.bankAccountName || '', bank_account_number: company.bankAccountNumber || '', bank_branch: company.bankBranch || '', logo_path: company.logoPath || '', signature_path: company.signaturePath || (existing && existing.signature_path) || '', customer_name: company.customerName || '', customer_company: company.customerCompany || '', customer_email: company.customerEmail || '', customer_address: company.customerAddress || '', customer_tax_id: company.customerTaxId || '', created_at: createdAt
    });
    return this.findCompany(id);
  }
}

module.exports = { AppDatabase };
