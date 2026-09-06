const test = require('node:test');
const assert = require('node:assert/strict');
const { nextRevision, revisionLabel } = require('../src/revisions');

test('keeps the document number and increments revision for an edit', () => {
  const document = { number: 'QT-2026-0001', revision: 2 };

  assert.equal(nextRevision(document), 3);
  assert.equal(revisionLabel(document.number, 3), 'QT-2026-0001 Rev.3');
});

test('starts a new document at revision zero', () => {
  assert.equal(nextRevision(null), 0);
  assert.equal(revisionLabel('QT-2026-0002', 0), 'QT-2026-0002');
});
