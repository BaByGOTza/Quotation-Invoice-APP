const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { buildGmailMessage, resolveEmailAttachments, summarizeGmailSendResult, sendMailWithTimeout } = require('../src/core/email');

test('builds a Gmail message from selected PDF files', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'quotation-email-'));
  const quotationPath = path.join(directory, 'QT-001.pdf');
  fs.writeFileSync(quotationPath, 'pdf');
  const message = buildGmailMessage({
    sender: 'sender@gmail.com',
    recipient: 'customer@example.com',
    subject: 'เอกสารสำหรับโครงการ Alpha',
    body: 'เรียนลูกค้า\n\nขอส่งเอกสารตามแนบ',
    attachments: [
      { path: quotationPath, name: 'QT-001.pdf' }
    ]
  });

  assert.deepEqual(message, {
    from: 'sender@gmail.com',
    sender: 'sender@gmail.com',
    replyTo: 'sender@gmail.com',
    to: 'customer@example.com',
    subject: 'เอกสารสำหรับโครงการ Alpha',
    text: 'เรียนลูกค้า\n\nขอส่งเอกสารตามแนบ',
    attachments: [{ filename: 'QT-001.pdf', path: quotationPath }]
  });
});

test('rejects missing or duplicate attachment files', () => {
  assert.throws(() => resolveEmailAttachments([
    { path: 'C:\\PDFs\\QT-001.pdf' },
    { path: 'C:\\PDFs\\QT-001.pdf' }
  ], path => path.endsWith('QT-001.pdf')), /ซ้ำ/);

  assert.throws(() => resolveEmailAttachments([
    { path: 'C:\\PDFs\\missing.pdf' }
  ], () => false), /ไม่พบไฟล์/);
});

test('adds normalized CC recipients to a Gmail message and rejects invalid ones', () => {
  const message = buildGmailMessage({
    sender: 'sender@gmail.com',
    recipient: 'customer@example.com',
    cc: 'a@example.com, b@example.com;a@example.com',
    attachments: [],
    exists: () => true
  });
  assert.equal(message.cc, 'a@example.com, b@example.com');

  assert.equal(buildGmailMessage({ sender: 'sender@gmail.com', recipient: 'customer@example.com', cc: '', attachments: [] }).cc, undefined);

  assert.throws(() => buildGmailMessage({
    sender: 'sender@gmail.com',
    recipient: 'customer@example.com',
    cc: 'not-an-email',
    attachments: []
  }), /อีเมล CC ไม่ถูกต้อง/);
});

test('rejects a Gmail message without a recipient', () => {
  assert.throws(() => buildGmailMessage({
    sender: 'sender@gmail.com',
    recipient: '',
    attachments: []
  }), /กรุณาระบุอีเมลผู้รับ/);
});

test('uses the injected file checker when building a Gmail message', () => {
  assert.doesNotThrow(() => buildGmailMessage({
    sender: 'sender@gmail.com',
    recipient: 'customer@example.com',
    attachments: [{ path: 'C:\\PDFs\\missing.pdf' }],
    exists: () => true
  }));
});

test('reports SMTP submission without claiming end-to-end delivery', () => {
  assert.deepEqual(summarizeGmailSendResult({
    accepted: ['Customer@Example.com'],
    rejected: [],
    messageId: '<message-id@example.com>',
    response: '250 2.0.0 OK'
  }, 'customer@example.com'), {
    submitted: true,
    delivered: false,
    accepted: ['Customer@Example.com'],
    rejected: [],
    messageId: '<message-id@example.com>',
    response: '250 2.0.0 OK'
  });
});

test('does not attach the company logo to a Gmail message', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'quotation-logo-'));
  const logoPath = path.join(directory, 'logo.png');
  fs.writeFileSync(logoPath, 'png');
  const message = buildGmailMessage({
    sender: 'sender@gmail.com',
    recipient: 'customer@example.com',
    body: 'Quotation',
    attachments: [],
    logoPath
  });

  assert.equal(message.html, 'Quotation');
  assert.equal(message.replyTo, 'sender@gmail.com');
  assert.equal(message.sender, 'sender@gmail.com');
  assert.deepEqual(message.attachments, []);
});

test('fails a Gmail send when the provider does not respond before the timeout', async () => {
  await assert.rejects(
    sendMailWithTimeout(() => new Promise(() => {}), 10),
    /หมดเวลาเชื่อมต่อ Gmail/
  );
});

