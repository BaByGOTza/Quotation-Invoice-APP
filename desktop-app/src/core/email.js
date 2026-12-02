const fs = require('node:fs');
const path = require('node:path');

function escapeHtml(value) {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function resolveEmailAttachments(attachments, exists = fs.existsSync) {
  const seen = new Set();
  return (attachments || []).map(attachment => {
    const filePath = String(attachment?.path || '').trim();
    if (!filePath || !exists(filePath)) throw new Error(`ไม่พบไฟล์แนบ: ${filePath || 'ไม่ระบุไฟล์'}`);
    if (seen.has(filePath.toLowerCase())) throw new Error(`พบไฟล์แนบซ้ำ: ${filePath}`);
    seen.add(filePath.toLowerCase());
    return filePath;
  });
}

function buildOutlookEmail({ recipient, subject, body, attachments }) {
  const normalizedRecipient = String(recipient || '').trim();
  if (!normalizedRecipient) throw new Error('กรุณาระบุอีเมลผู้รับ');
  const normalizedAttachments = resolveEmailAttachments(attachments);
  return {
    recipient: normalizedRecipient,
    subject: String(subject || '').trim(),
    body: String(body || ''),
    attachments: normalizedAttachments
  };
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function parseCcRecipients(value) {
  const addresses = String(value || '').split(/[,;\s]+/).map(item => item.trim()).filter(Boolean);
  const invalid = addresses.find(address => !EMAIL_PATTERN.test(address));
  if (invalid) throw new Error(`อีเมล CC ไม่ถูกต้อง: ${invalid}`);
  return [...new Set(addresses)];
}

function buildGmailMessage({ sender, recipient, cc, subject, body, attachments, logoPath, exists = fs.existsSync }) {
  const normalizedSender = String(sender || '').trim();
  if (!normalizedSender) throw new Error('กรุณาตั้งค่า Gmail ผู้ส่ง');
  const normalizedRecipient = String(recipient || '').trim();
  if (!normalizedRecipient) throw new Error('กรุณาระบุอีเมลผู้รับ');
  const ccRecipients = parseCcRecipients(cc);
  const normalizedAttachments = resolveEmailAttachments(attachments, exists).map(filePath => ({ filename: require('node:path').basename(filePath), path: filePath }));
  const message = {
    from: normalizedSender,
    sender: normalizedSender,
    replyTo: normalizedSender,
    to: normalizedRecipient,
    subject: String(subject || '').trim(),
    text: String(body || ''),
    attachments: normalizedAttachments
  };
  if (ccRecipients.length) message.cc = ccRecipients.join(', ');
  const normalizedLogoPath = String(logoPath || '').trim();
  if (normalizedLogoPath && exists(normalizedLogoPath)) {
    message.html = escapeHtml(body).replace(/\r?\n/g, '<br>');
  }
  return message;
}

function summarizeGmailSendResult(sendResult = {}, recipient) {
  const accepted = Array.isArray(sendResult.accepted) ? sendResult.accepted : [];
  const rejected = Array.isArray(sendResult.rejected) ? sendResult.rejected : [];
  const normalizedRecipient = String(recipient || '').trim().toLowerCase();
  const acceptedRecipients = accepted.map(address => String(address).trim().toLowerCase());
  if (!acceptedRecipients.includes(normalizedRecipient) || rejected.some(address => String(address).trim().toLowerCase() === normalizedRecipient)) {
    throw new Error(`Gmail ไม่ยืนยันผู้รับ ${recipient} และไม่สามารถส่งถึงปลายทางได้`);
  }
  return {
    submitted: true,
    delivered: false,
    accepted,
    rejected,
    messageId: String(sendResult.messageId || ''),
    response: String(sendResult.response || '')
  };
}

function sendMailWithTimeout(sendMail, timeoutMs = 45000) {
  return Promise.race([
    Promise.resolve().then(sendMail),
    new Promise((_, reject) => setTimeout(() => reject(new Error('หมดเวลาเชื่อมต่อ Gmail กรุณาตรวจสอบอินเทอร์เน็ตหรือ Firewall แล้วลองใหม่')), timeoutMs))
  ]);
}

module.exports = { buildOutlookEmail, buildGmailMessage, parseCcRecipients, resolveEmailAttachments, summarizeGmailSendResult, sendMailWithTimeout };
