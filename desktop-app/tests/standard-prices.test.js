const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const XLSX = require('xlsx');
const { parseStandardPriceRows, readStandardPriceWorkbook } = require('../src/core/standard-prices');
const { AppDatabase } = require('../src/core/database');

test('parses named workbook columns and skips blank or invalid rows', () => {
  const rows = [
    ['No.', 'Category', 'Name', 'Part No', 'Brand', 'Price', 'Price for sell', 'สำหรับ เสนอราคา', 'Location Pay'],
    [1, 'Electronic', 'Power supply 10 A', 'NDR-240-24', 'MEAN WELL', 2350, 3219.5, '=G2', 'Link'],
    [2, 'Electronic', '', '', '', '', 0, '', ''],
    [3, 'Electronic', 'Missing price', '', '', 10, '=G4', '', '']
  ];
  assert.deepEqual(parseStandardPriceRows(rows), [
    { itemNumber: 1, category: 'Electronic', name: 'Power supply 10 A', partNumber: 'NDR-240-24', brand: 'MEAN WELL', costPrice: 2350, sellPrice: 3290, quotationLabel: '=G2', locationPay: 'Link' },
    { itemNumber: 3, category: 'Electronic', name: 'Missing price', partNumber: '', brand: '', costPrice: 10, sellPrice: 14, quotationLabel: '', locationPay: '' }
  ]);
});

test('reads the supplied workbook rows with cached sell prices', () => {
  const rows = readStandardPriceWorkbook(path.resolve(__dirname, '../assets/STD Prices.xlsx'));
  assert.equal(rows.length, 25);
  assert.equal(rows[0].name, 'ฐานฟิวส์ (Fuse Holder) AC 10x38 เกาะราง');
  assert.equal(rows[0].sellPrice, 39.2);
  assert.match(rows[0].purchaseUrl, /^https:\/\/shopee\.co\.th\//);
  assert.deepEqual(rows.slice(-7).map(row => row.name), [
    'Resistor 220 Ohm 1/4W +/-5%',
    'Resistor 330 Ohm 1/4W +/-5%',
    'Resistor 1 kOhm 1/4W +/-5%',
    'Resistor 4.7 kOhm 1/4W +/-5%',
    'Resistor 10 kOhm 1/4W +/-5%',
    'Resistor 100 kOhm 1/4W +/-5%',
    'Power Resistor 10 Ohm 5W +/-5%'
  ]);
  assert.equal(rows.at(-1).sellPrice, 35);
});

test('imports, searches, and filters standard prices in SQLite', () => {
  const database = new AppDatabase(fs.mkdtempSync(path.join(os.tmpdir(), 'quotation-standard-price-')));
  database.importStandardPrices([{ itemNumber: 1, category: 'Electronic', name: 'Power supply 10 A', partNumber: 'NDR-240-24', brand: 'MEAN WELL', costPrice: 2350, sellPrice: 3219.5 }]);
  assert.equal(database.countStandardPrices(), 1);
  assert.equal(database.listStandardPrices({ search: 'ndr-240' })[0].sell_price, 3219.5);
  assert.equal(database.listStandardPrices({ category: 'Pneumatic' }).length, 0);
  database.close();
});

test('creates, updates, and deletes standard price records', () => {
  const database = new AppDatabase(fs.mkdtempSync(path.join(os.tmpdir(), 'quotation-standard-price-crud-')));
  const created = database.saveStandardPrice({ category: 'Electronic', name: 'Resistor 1 kOhm', partNumber: '1K 0.25W', brand: 'Yageo', costPrice: 1.5 });
  assert.equal(created.sell_price, 2.1);
  const updated = database.saveStandardPrice({ id: created.id, category: 'Electronic', name: 'Resistor 1 kOhm', partNumber: '1K 0.25W', brand: 'Yageo', costPrice: 2 });
  assert.equal(updated.id, created.id);
  assert.equal(updated.sell_price, 2.8);
  assert.equal(database.countStandardPrices(), 1);
  assert.equal(database.deleteStandardPrice(created.id), true);
  assert.equal(database.countStandardPrices(), 0);
  assert.throws(() => database.saveStandardPrice({ category: 'Electronic', name: 'Invalid', costPrice: -1 }), /ต้นทุน/);
  database.close();
});