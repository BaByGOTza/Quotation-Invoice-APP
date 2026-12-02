const XLSX = require('xlsx');

const headers = ['No.', 'Category', 'Name', 'Part No', 'Brand', 'Price', 'Price for sell', 'สำหรับ เสนอราคา', 'Location Pay'];

function normalizeHeader(value) {
  return String(value ?? '').trim().toLocaleLowerCase();
}

function toNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const normalized = String(value ?? '').replace(/,/g, '').trim();
  if (!normalized) return null;
  const number = Number(normalized);
  return Number.isFinite(number) ? number : null;
}

function parseStandardPriceRows(rows) {
  if (!Array.isArray(rows) || !rows.length) return [];
  const header = rows[0].map(normalizeHeader);
  const indexes = Object.fromEntries(headers.map(name => [name, header.indexOf(normalizeHeader(name))]));
  if (indexes.Name < 0 || indexes['Price for sell'] < 0) throw new Error('STD Prices.xlsx ต้องมีคอลัมน์ Name และ Price for sell');
  return rows.slice(1).map(row => ({
    itemNumber: row[indexes['No.']],
    category: String(row[indexes.Category] ?? '').trim(),
    name: String(row[indexes.Name] ?? '').trim(),
    partNumber: String(row[indexes['Part No']] ?? '').trim(),
    brand: String(row[indexes.Brand] ?? '').trim(),
    costPrice: toNumber(row[indexes.Price]),
    sellPrice: toNumber(row[indexes.Price]) === null ? null : Math.round(toNumber(row[indexes.Price]) * 1.4 * 100) / 100,
    quotationLabel: String(row[indexes['สำหรับ เสนอราคา']] ?? '').trim(),
    locationPay: String(row[indexes['Location Pay']] ?? '').trim()
  })).filter(row => row.name && row.sellPrice !== null);
}

function readStandardPriceWorkbook(filePath) {
  const workbook = XLSX.readFile(filePath, { cellFormula: true, cellNF: false, cellStyles: false });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!sheet) return [];
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null, raw: true });
  const header = rows[0] || [];
  const linkIndex = header.findIndex(value => normalizeHeader(value) === normalizeHeader('Location Pay'));
  return rows.slice(1).map((row, rowIndex) => {
    const parsed = parseStandardPriceRows([header, row])[0];
    if (!parsed) return null;
    const cell = linkIndex >= 0 ? sheet[XLSX.utils.encode_cell({ r: rowIndex + 1, c: linkIndex })] : null;
    const purchaseUrl = cell?.l?.Target || (String(cell?.v || '').trim().match(/^https?:\/\//i) ? String(cell.v).trim() : '');
    return { ...parsed, purchaseUrl };
  }).filter(Boolean);
}

module.exports = { parseStandardPriceRows, readStandardPriceWorkbook };