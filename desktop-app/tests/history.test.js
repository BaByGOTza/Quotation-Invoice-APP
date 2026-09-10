const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const rendererDirectory = path.join(__dirname, '..', 'src', 'renderer');
const historyMarkup = fs.readFileSync(path.join(rendererDirectory, 'index.html'), 'utf8');
const rendererSource = fs.readFileSync(path.join(rendererDirectory, 'app.js'), 'utf8');
const rendererStyles = fs.readFileSync(path.join(rendererDirectory, 'styles.css'), 'utf8');

test('keeps the history table header aligned with rendered document rows', () => {
  const historyTable = historyMarkup.match(/<table class="history-table">([\s\S]*?)<\/table>/)?.[1] || '';
  const headerCells = historyTable.match(/<thead>[\s\S]*?<\/thead>/)?.[0].match(/<th>/g) || [];

  assert.equal(headerCells.length, 10);
  assert.doesNotMatch(rendererSource, /data-project-column|data-quotation-column/);
  assert.match(rendererStyles, /#historyView \.history-table-wrap\{overflow:hidden/);
  assert.match(rendererStyles, /#historyView \.history-table td:last-child button\{white-space:nowrap/);
  assert.match(rendererStyles, /#historyView \.history-table th:nth-child\(6\),#historyView \.history-table td:nth-child\(6\)\{width:5%\}/);
  assert.match(rendererStyles, /#historyView \.history-table th:nth-child\(9\),#historyView \.history-table td:nth-child\(9\)\{width:8%\}/);
  assert.match(rendererStyles, /#historyView \.history-table td:last-child button\{white-space:nowrap;margin:2px 3px 2px 0;padding:6px 8px;font-size:12px/);
});