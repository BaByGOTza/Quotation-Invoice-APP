const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const Database = require('better-sqlite3');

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
        phone TEXT,
        email TEXT,
        logo_path TEXT,
        customer_name TEXT NOT NULL DEFAULT '',
        customer_company TEXT NOT NULL DEFAULT '',
        customer_email TEXT NOT NULL DEFAULT '',
        customer_address TEXT NOT NULL DEFAULT '',
        customer_tax_id TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS documents (
        id TEXT PRIMARY KEY,
        company_id TEXT NOT NULL,
        type TEXT NOT NULL,
        number TEXT NOT NULL,
        revision INTEGER NOT NULL DEFAULT 0,
        customer_name TEXT NOT NULL,
        customer_company TEXT NOT NULL DEFAULT '',
        customer_email TEXT NOT NULL DEFAULT '',
        customer_address TEXT NOT NULL DEFAULT '',
        customer_tax_id TEXT NOT NULL DEFAULT '',
        issue_date TEXT NOT NULL,
        validity_date TEXT NOT NULL DEFAULT '',
        issued_by TEXT NOT NULL DEFAULT '',
        notes TEXT,
        subtotal REAL NOT NULL,
        goods_total REAL NOT NULL,
        labor_total REAL NOT NULL,
        discount_type TEXT NOT NULL,
        discount_value REAL NOT NULL,
        discount REAL NOT NULL,
        vat REAL NOT NULL,
        withholding_rate REAL NOT NULL,
        withholding_tax REAL NOT NULL,
        total REAL NOT NULL,
        payable REAL NOT NULL,
        pdf_path TEXT,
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
    `);
    const companyColumns = this.db.prepare('PRAGMA table_info(companies)').all();
    if (!companyColumns.some(column => column.name === 'active')) {
      this.db.exec('ALTER TABLE companies ADD COLUMN active INTEGER NOT NULL DEFAULT 1');
    }
    for (const column of [
      ['customer_name', "TEXT NOT NULL DEFAULT ''"],
      ['customer_company', "TEXT NOT NULL DEFAULT ''"],
      ['customer_email', "TEXT NOT NULL DEFAULT ''"],
      ['customer_address', "TEXT NOT NULL DEFAULT ''"],
      ['customer_tax_id', "TEXT NOT NULL DEFAULT ''"]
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
      ['customer_email', "TEXT NOT NULL DEFAULT ''"],
      ['customer_company', "TEXT NOT NULL DEFAULT ''"],
      ['customer_address', "TEXT NOT NULL DEFAULT ''"],
      ['customer_tax_id', "TEXT NOT NULL DEFAULT ''"],
      ['validity_date', "TEXT NOT NULL DEFAULT ''"],
      ['issued_by', "TEXT NOT NULL DEFAULT ''"]
    ]) {
      if (!documentColumns.some(existing => existing.name === column[0])) this.db.exec(`ALTER TABLE documents ADD COLUMN ${column[0]} ${column[1]}`);
    }
  }

  close() { this.db.close(); }
  listCompanies() { return this.db.prepare('SELECT * FROM companies WHERE active = 1 ORDER BY name').all(); }
  deactivateCompany(id) { return this.db.prepare('UPDATE companies SET active = 0 WHERE id = ? AND active = 1').run(id).changes > 0; }
  listCustomers(companyId) { return this.db.prepare('SELECT * FROM customers WHERE company_id = ? AND active = 1 ORDER BY company, name').all(companyId); }
  findCustomer(id) { return this.db.prepare('SELECT * FROM customers WHERE id = ?').get(id); }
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
    const conditions = [];
    const parameters = {};
    if (filters.companyId) { conditions.push('documents.company_id = @companyId'); parameters.companyId = filters.companyId; }
    if (filters.type && filters.type !== 'all') { conditions.push('documents.type = @type'); parameters.type = filters.type; }
    if (filters.customer?.trim()) {
      conditions.push('(LOWER(documents.customer_name) LIKE LOWER(@customer) OR LOWER(documents.customer_company) LIKE LOWER(@customer))');
      parameters.customer = `%${filters.customer.trim()}%`;
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    return this.db.prepare(`SELECT documents.*, companies.name AS company_name FROM documents JOIN companies ON companies.id = documents.company_id ${where} ORDER BY documents.issue_date DESC, documents.updated_at DESC`).all(parameters);
  }
  findDocument(id) { return this.db.prepare('SELECT * FROM documents WHERE id = ?').get(id); }
  listDocumentLines(id) { return this.db.prepare('SELECT category,description,quantity,unit_price,line_total FROM document_lines WHERE document_id = ? ORDER BY rowid').all(id); }
  findCompany(id) { return this.db.prepare('SELECT * FROM companies WHERE id = ?').get(id); }
  findCompanyByName(name) { return this.db.prepare('SELECT * FROM companies WHERE lower(name) = lower(?)').get(name); }
  upsertCompany(company) {
    const existing = this.findCompanyByName(company.name);
    const id = company.id || (existing && existing.id) || crypto.randomUUID();
    const createdAt = (existing && existing.created_at) || new Date().toISOString();
    this.db.prepare(`INSERT INTO companies (id,name,seller_name,tax_id,address,phone,email,logo_path,customer_name,customer_company,customer_email,customer_address,customer_tax_id,created_at)
      VALUES (@id,@name,@seller_name,@tax_id,@address,@phone,@email,@logo_path,@customer_name,@customer_company,@customer_email,@customer_address,@customer_tax_id,@created_at)
      ON CONFLICT(id) DO UPDATE SET name=excluded.name,seller_name=excluded.seller_name,tax_id=excluded.tax_id,address=excluded.address,phone=excluded.phone,email=excluded.email,logo_path=excluded.logo_path,customer_name=excluded.customer_name,customer_company=excluded.customer_company,customer_email=excluded.customer_email,customer_address=excluded.customer_address,customer_tax_id=excluded.customer_tax_id`).run({
      id, name: company.name, seller_name: company.sellerName, tax_id: company.taxId || '', address: company.address || '', phone: company.phone || '', email: company.email || '', logo_path: company.logoPath || '', customer_name: company.customerName || '', customer_company: company.customerCompany || '', customer_email: company.customerEmail || '', customer_address: company.customerAddress || '', customer_tax_id: company.customerTaxId || '', created_at: createdAt
    });
    return this.findCompany(id);
  }
}

module.exports = { AppDatabase };
