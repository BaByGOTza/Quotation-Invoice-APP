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
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS documents (
        id TEXT PRIMARY KEY,
        company_id TEXT NOT NULL,
        type TEXT NOT NULL,
        number TEXT NOT NULL,
        revision INTEGER NOT NULL DEFAULT 0,
        customer_name TEXT NOT NULL,
        issue_date TEXT NOT NULL,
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
    `);
  }

  close() { this.db.close(); }
  listCompanies() { return this.db.prepare('SELECT * FROM companies ORDER BY name').all(); }
  findCompany(id) { return this.db.prepare('SELECT * FROM companies WHERE id = ?').get(id); }
  findCompanyByName(name) { return this.db.prepare('SELECT * FROM companies WHERE lower(name) = lower(?)').get(name); }
  upsertCompany(company) {
    const existing = this.findCompanyByName(company.name);
    const id = company.id || (existing && existing.id) || crypto.randomUUID();
    const createdAt = (existing && existing.created_at) || new Date().toISOString();
    this.db.prepare(`INSERT INTO companies (id,name,seller_name,tax_id,address,phone,email,logo_path,created_at)
      VALUES (@id,@name,@seller_name,@tax_id,@address,@phone,@email,@logo_path,@created_at)
      ON CONFLICT(id) DO UPDATE SET name=excluded.name,seller_name=excluded.seller_name,tax_id=excluded.tax_id,address=excluded.address,phone=excluded.phone,email=excluded.email,logo_path=excluded.logo_path`).run({
      id, name: company.name, seller_name: company.sellerName, tax_id: company.taxId || '', address: company.address || '', phone: company.phone || '', email: company.email || '', logo_path: company.logoPath || '', created_at: createdAt
    });
    return this.findCompany(id);
  }
}

module.exports = { AppDatabase };
