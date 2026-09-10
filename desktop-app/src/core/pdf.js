const fs = require('node:fs');
const path = require('node:path');

const documentLabels = {
  quotation: 'Quotation',
  invoice: 'Invoice',
  receipt: 'Receipt',
  withholding_certificate: '50 ทวิ'
};

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function money(value) {
  return Number(value || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function logoDataUri(logoPath) {
  if (!logoPath || !fs.existsSync(logoPath)) return '';
  const extension = path.extname(logoPath).toLowerCase();
  const mime = extension === '.png' ? 'image/png' : extension === '.webp' ? 'image/webp' : 'image/jpeg';
  return `data:${mime};base64,${fs.readFileSync(logoPath).toString('base64')}`;
}

function buildDocumentHtml(document, company, lines) {
  const label = documentLabels[document.type] || 'Document';
  const logo = logoDataUri(company.logo_path);
  const signature = logoDataUri(company.signature_path);
  const receivedAmount = document.type === 'receipt' && document.payment_amount !== undefined
    ? document.payment_amount
    : document.payable;
  const rows = lines.map((line, index) => `<tr>
    <td class="center">${index + 1}</td>
    <td>${escapeHtml(line.description)}</td>
    <td class="center">${escapeHtml(line.category === 'labor' ? 'Labor & Services' : 'Goods & Equipment')}</td>
    <td class="right">${money(line.quantity)}</td>
    <td class="right">${money(line.unit_price)}</td>
    <td class="right">${money(line.line_total)}</td>
  </tr>`).join('');
  const paymentStatusLabels = { paid: 'ชำระครบ', partial: 'ชำระบางส่วน', unpaid: 'ยังไม่ชำระ' };

  return `<!doctype html>
<html><head><meta charset="utf-8"><style>
@page { size: A4; margin: 0; }
* { box-sizing: border-box; }
body { margin: 0; color: #1f2933; font-family: Arial, sans-serif; font-size: 10px; }
.page { width: 210mm; min-height: 297mm; padding: 10mm 12mm 9mm; position: relative; display: flex; flex-direction: column; }
.header { display: flex; justify-content: space-between; border-bottom: 2px solid #1d5b78; padding-bottom: 6px; }
.company-name { color: #1d5b78; font-size: 18px; font-weight: bold; }
.logo { max-width: 38mm; max-height: 14mm; object-fit: contain; margin-bottom: 3px; }
.company-meta { color: #51636d; line-height: 1.4; margin-top: 3px; }
.document-title { color: #1d5b78; font-size: 22px; font-weight: bold; text-align: right; }
.document-meta { line-height: 1.5; margin-top: 4px; text-align: right; }
.document-meta strong { display: inline-block; min-width: 72px; }
.customer { border: 1px solid #c4d0d5; margin: 10px 0 8px; padding: 7px 10px; }
.customer-title { color: #1d5b78; font-weight: bold; margin-bottom: 5px; }
.document-info { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 18px; margin: 8px 0 9px; padding: 6px 10px; border: 1px solid #c4d0d5; background: #f7fafb; }
.document-info strong { color: #1d5b78; }
.non-vat-note { margin: 6px 0; color: #5d6f77; font-size: 9px; }
table { border-collapse: collapse; width: 100%; }
th { background: #1d5b78; color: #fff; font-weight: bold; padding: 6px 5px; text-align: left; }
td { border: 1px solid #cbd5da; padding: 5px; vertical-align: top; }
tbody tr:nth-child(even) { background: #f4f8f9; }
.center { text-align: center; }
.right { text-align: right; }
.summary-wrap { display: flex; justify-content: flex-end; margin-top: auto; }
.summary { width: 88mm; }
.summary td { border: 0; border-bottom: 1px solid #d8e0e3; padding: 4px 6px; }
.summary .total td { border-top: 2px solid #1d5b78; border-bottom: 0; color: #1d5b78; font-size: 14px; font-weight: bold; padding-top: 8px; }
.note { border-left: 3px solid #d19b3d; margin-top: 10px; padding: 6px 8px; background: #fffaf0; }
.signatures { display: grid; grid-template-columns: 1fr 1fr; gap: 30px; margin-top: 25px; }
.receipt-signature { justify-content: flex-end; }
.receipt-signature .signature { flex: 0 0 70mm; }
.signature { flex: 1; border-top: 1px solid #65757d; padding-top: 6px; text-align: center; color: #65757d; }
.signature-space { display: block; height: 14mm; min-height: 14mm; }
.signature-image { display: block; width: 34mm; height: 14mm; object-fit: contain; margin: 0 auto 2mm; }
</style></head><body><main class="page">
  <header class="header">
    <section>${logo ? `<img class="logo" src="${logo}" alt="Company logo">` : ''}<div class="company-name">${escapeHtml(company.name)}</div>
      <div class="company-meta">Seller: ${escapeHtml(company.seller_name)}<br>Address: ${escapeHtml(company.tax_address || company.address)}<br>เลขประจำตัวผู้เสียภาษี: ${escapeHtml(company.tax_id)}<br>Tel: ${escapeHtml(company.phone)}<br>E-mail: ${escapeHtml(company.email)}</div>
    </section>
    <section><div class="document-title">${label}</div><div class="document-meta">
      <div><strong>${label} No:</strong> ${escapeHtml(document.number)}</div>
      <div><strong>Issued Date:</strong> ${escapeHtml(document.issue_date)}</div>
      ${document.type !== 'receipt' ? `<div><strong>Validity:</strong> ${escapeHtml(document.validity_date)}</div>` : ''}
      <div><strong>Issued By:</strong> ${escapeHtml(document.issued_by)}</div>
      <div><strong>Revision:</strong> ${Number(document.revision || 0)}</div>
    </div></section>
  </header>
  <section class="customer"><div class="customer-title">${document.type === 'receipt' ? 'ผู้จ่ายเงิน:' : 'TO:'}</div>Contact: ${escapeHtml(document.customer_name)}<br>E-mail: ${escapeHtml(document.customer_email)}<br>Company: ${escapeHtml(document.customer_company)}<br>Address: ${escapeHtml(document.customer_address)}<br>Tax ID: ${escapeHtml(document.customer_tax_id)}</section>
  <div class="non-vat-note">ไม่ได้จดทะเบียนภาษีมูลค่าเพิ่ม</div>
  ${document.type === 'receipt' ? `<section class="document-info payment-info"><div><strong>อ้างอิง Invoice:</strong> ${escapeHtml(document.invoice_reference)}</div><div><strong>วันที่รับเงินจริง:</strong> ${escapeHtml(document.payment_date)}</div><div><strong>วิธีการชำระเงิน:</strong> ${escapeHtml({ cash: 'เงินสด', transfer: 'โอนเงิน', cheque: 'เช็ค' }[document.payment_method] || document.payment_method)}</div><div><strong>สถานะการชำระ:</strong> ${escapeHtml(paymentStatusLabels[document.payment_status] || document.payment_status)}</div><div><strong>ยอดรับครั้งนี้:</strong> ${money(document.payment_amount)}</div>${document.payment_method === 'cheque' ? `<div><strong>เลขที่เช็ค:</strong> ${escapeHtml(document.cheque_number)}</div><div><strong>ธนาคาร:</strong> ${escapeHtml(document.cheque_bank)}</div><div><strong>วันที่เช็ค:</strong> ${escapeHtml(document.cheque_date)}</div>` : ''}</section>` : ''}
  ${document.type === 'withholding_certificate' ? `<section class="document-info"><div><strong>Payment Date:</strong> ${escapeHtml(document.payment_date)}</div><div><strong>Income Type:</strong> ${escapeHtml(document.income_type)}</div><div><strong>Tax Form:</strong> ${escapeHtml(document.tax_form_type)}</div><div><strong>Withholding Rate:</strong> ${money(document.withholding_rate)}%</div></section>` : ''}
  <section class="document-info"><div><strong>Project:</strong> ${escapeHtml(document.project_name)}</div><div><strong>${label} No:</strong> ${escapeHtml(document.number)}</div><div><strong>Issued Date:</strong> ${escapeHtml(document.issue_date)}</div>${document.type !== 'receipt' ? `<div><strong>Validity:</strong> ${escapeHtml(document.validity_date)}</div>` : ''}</section>
  <table><thead><tr><th style="width:8%">No.</th><th>Description</th><th style="width:15%">Category</th><th style="width:12%">Qty</th><th style="width:16%">Unit Price</th><th style="width:18%">Amount</th></tr></thead><tbody>${rows}</tbody></table>
  <div class="summary-wrap"><table class="summary"><tbody>
    <tr><td>รวมเงินค่าสินค้า/อุปกรณ์</td><td class="right">${money(document.goods_total)}</td></tr>
    <tr><td>รวมเงินค่าบริการ</td><td class="right">${money(document.labor_total)}</td></tr>
    <tr><td>รวมก่อนหักส่วนลด</td><td class="right">${money(document.subtotal)}</td></tr>
    ${Number(document.discount || 0) > 0 ? `<tr><td>ส่วนลด</td><td class="right">-${money(document.discount)}</td></tr>` : ''}
    <tr><td>รวมก่อนหักภาษี</td><td class="right">${money(document.subtotal - document.discount)}</td></tr>
    <tr><td>หักภาษี ณ ที่จ่าย 3%</td><td class="right">-${money(document.withholding_tax)}</td></tr>
    <tr class="total"><td>${document.type === 'receipt' ? 'จำนวนเงินที่ได้รับ' : 'จำนวนเงินสุทธิ'}</td><td class="right">${money(receivedAmount)}</td></tr>
  </tbody></table></div>
  ${document.type === 'invoice' && (company.bank_name || company.bank_account_number) ? `<div class="note"><strong>Payment Information:</strong> ${escapeHtml(company.bank_name)}${company.bank_branch ? ` · ${escapeHtml(company.bank_branch)}` : ''}<br>Account Name: ${escapeHtml(company.bank_account_name)}<br>Account Number: ${escapeHtml(company.bank_account_number)}</div>` : ''}
  ${document.notes ? `<div class="note"><strong>Note:</strong> ${escapeHtml(document.notes)}</div>` : ''}
  ${document.type === 'receipt'
    ? `<div class="signatures receipt-signature"><div class="signature">${signature ? `<img class="signature-image" src="${signature}" alt="ลายเซ็นผู้รับเงิน">` : ''}<span>ผู้รับเงิน</span><br><small>${escapeHtml(document.issued_by)}</small><br><small>วันที่ออกเอกสาร: ${escapeHtml(document.issue_date)}</small></div></div>`
    : `<div class="signatures"><div class="signature"><div class="signature-space">${signature ? `<img class="signature-image" src="${signature}" alt="ลายเซ็นผู้รับเงิน">` : ''}</div><span>${document.type === 'invoice' ? 'ผู้วางบิล' : 'ผู้เสนอราคา'}</span><br><small>${escapeHtml(document.issued_by)}</small></div><div class="signature"><div class="signature-space"></div><span>${document.type === 'invoice' ? 'ผู้รับวางบิล' : 'ผู้รับเอกสาร / ลูกค้า'}</span><br><small></small></div></div>`}
</main></body></html>`;
}

async function renderDocumentPdf({ document, company, lines, outputPath, BrowserWindow }) {
  const html = buildDocumentHtml(document, company, lines);
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  const printWindow = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
  try {
    await printWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    const pdf = await printWindow.webContents.printToPDF({ printBackground: true, pageSize: 'A4', margins: { marginType: 'none' } });
    fs.writeFileSync(outputPath, pdf);
    return outputPath;
  } finally {
    printWindow.destroy();
  }
}

module.exports = { buildDocumentHtml, renderDocumentPdf };