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

function deduction(value) {
  const amount = Number(value) || 0;
  return amount > 0 ? `-${money(amount)}` : money(0);
}

function discountBreakdown(document) {
  const discount = Math.max(Number(document.discount) || 0, 0);
  const laborTotal = Math.max(Number(document.labor_total) || 0, 0);
  const laborDiscount = Math.min(discount, laborTotal);
  return { goodsDiscount: Math.max(discount - laborDiscount, 0), laborDiscount, withholdingBase: Math.max(laborTotal - laborDiscount, 0) };
}

function laborDiscountLabel(document) {
  return `ส่วนลดค่าแรง${document.discount_type === 'percent' ? ` (${money(document.discount_value)}%)` : ''}`;
}

function logoDataUri(logoPath) {
  if (!logoPath || !fs.existsSync(logoPath)) return '';
  const extension = path.extname(logoPath).toLowerCase();
  const mime = extension === '.png' ? 'image/png' : extension === '.webp' ? 'image/webp' : 'image/jpeg';
  return `data:${mime};base64,${fs.readFileSync(logoPath).toString('base64')}`;
}

function buildDocumentHtml(document, company, lines) {
  const label = documentLabels[document.type] || 'Document';
  const validity = document.validity_date || (document.type === 'quotation' ? '30 days' : '');
  const logo = logoDataUri(company.logo_path);
  const signature = logoDataUri(company.signature_path);
  const discount = discountBreakdown(document);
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
.page { width: 210mm; min-height: 297mm; padding: 10mm 12mm 9mm; position: relative; display: flex; flex-direction: column; page-break-after: always; }
.page:last-child { page-break-after: auto; }
.header { display: flex; justify-content: space-between; border-bottom: 2px solid #1d5b78; padding-bottom: 6px; }
.company-name { color: #1d5b78; font-size: 18px; font-weight: bold; }
.logo { max-width: 38mm; max-height: 14mm; object-fit: contain; margin-bottom: 3px; }
.company-meta { color: #51636d; line-height: 1.4; margin-top: 3px; }
.document-title { color: #1d5b78; font-size: 22px; font-weight: bold; text-align: right; }
.document-meta { line-height: 1.5; margin-top: 4px; text-align: right; }
.document-meta strong { display: inline-block; min-width: 72px; }
.customer { border: 1px solid #c4d0d5; margin: 10px 0 8px; padding: 7px 10px; }
.customer-layout { display: grid; grid-template-columns: minmax(0, 1fr) 58mm; gap: 12px; align-items: stretch; }
.customer-details { min-width: 0; }
.customer-title { color: #1d5b78; font-weight: bold; margin-bottom: 5px; }
.document-context-panel { border: 1px solid #9db8c2; padding: 6px 8px; background: #f3f8fa; color: #51636d; line-height: 1.5; }
.document-context-panel div { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.document-context-panel strong { color: #1d5b78; }
.document-info { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 18px; margin: 8px 0 9px; padding: 6px 10px; border: 1px solid #c4d0d5; background: #f7fafb; }
.document-info strong { color: #1d5b78; }
table { border-collapse: collapse; width: 100%; }
thead { display: table-header-group; }
.document-table { margin: 0; flex: 0 0 auto; }
.document-header-row td { border: 0; padding: 0; }
.document-header-row .document-header-cell { padding-bottom: 3px; }
tr { break-inside: avoid; page-break-inside: avoid; }
th { background: #1d5b78; color: #fff; font-weight: bold; padding: 6px 5px; text-align: left; }
td { border: 1px solid #cbd5da; padding: 5px; vertical-align: top; }
tbody tr:nth-child(even) { background: #f4f8f9; }
.center { text-align: center; }
.right { text-align: right; }
.document-closing { flex: 0 0 auto; margin-top: auto; break-inside: avoid; page-break-inside: avoid; }
.summary-wrap { display: flex; justify-content: flex-end; margin-top: 0; break-inside: avoid; page-break-inside: avoid; }
.summary { width: 88mm; }
.summary td { border: 0; border-bottom: 1px solid #d8e0e3; padding: 4px 6px; }
.summary .total td { border-top: 2px solid #1d5b78; border-bottom: 0; color: #1d5b78; font-size: 14px; font-weight: bold; padding-top: 8px; }
.note { border-left: 3px solid #d19b3d; margin-top: 10px; padding: 6px 8px; background: #fffaf0; }
.signatures { display: grid; grid-template-columns: 1fr 1fr; gap: 30px; margin-top: 25px; break-inside: avoid; page-break-inside: avoid; }
.receipt-signature { justify-content: flex-end; }
.receipt-signature .signature { flex: 0 0 70mm; }
.signature { flex: 1; border-top: 1px solid #65757d; padding-top: 6px; text-align: center; color: #65757d; }
.signature-space { display: block; height: 14mm; min-height: 14mm; }
.signature-image { display: block; width: 34mm; height: 14mm; object-fit: contain; margin: 0 auto 2mm; }
</style></head><body><main class="page">
  <table class="document-table"><thead><tr class="document-header-row"><td colspan="6" class="document-header-cell">
  <header class="header">
    <section>${logo ? `<img class="logo" src="${logo}" alt="Company logo">` : ''}<div class="company-name">${escapeHtml(company.name)}</div>
      <div class="company-meta">Seller: ${escapeHtml(company.seller_name)}<br>Address: ${escapeHtml(company.tax_address || company.address)}<br>เลขประจำตัวผู้เสียภาษี: ${escapeHtml(company.tax_id)} (ไม่ได้จดทะเบียนภาษีมูลค่าเพิ่ม)<br>Tel: ${escapeHtml(company.phone)}<br>E-mail: ${escapeHtml(company.email)}</div>
    </section>
    <section><div class="document-title">${label}</div><div class="document-meta">
      <div><strong>${label} No:</strong> ${escapeHtml(document.number)}</div>
      <div><strong>Issued Date:</strong> ${escapeHtml(document.issue_date)}</div>
      ${document.type !== 'receipt' ? `<div><strong>Validity:</strong> ${escapeHtml(validity)}</div>` : ''}
      <div><strong>Issued By:</strong> ${escapeHtml(document.issued_by)}</div>
      <div><strong>Revision:</strong> ${Number(document.revision || 0)}</div>
    </div></section>
  </header>
  <section class="customer"><div class="customer-layout"><div class="customer-details"><div class="customer-title">${document.type === 'receipt' ? 'ผู้จ่ายเงิน:' : 'TO:'}</div>Contact: ${escapeHtml(document.customer_name)}<br>E-mail: ${escapeHtml(document.customer_email)}<br>Company: ${escapeHtml(document.customer_company)}<br>Address: ${escapeHtml(document.customer_address)}<br>Tax ID: ${escapeHtml(document.customer_tax_id)}${document.operation_station ? `<br><strong>Operation / Station:</strong> ${escapeHtml(document.operation_station)}` : ''}</div><div class="document-context-panel"><div><strong>Project:</strong> ${escapeHtml(document.project_name || '-')}</div><div><strong>Station:</strong> ${escapeHtml(document.operation_station || '-')}</div><div><strong>ลูกค้า:</strong> ${escapeHtml(document.customer_name || '-')}</div></div></div></section>
  ${document.type === 'receipt' ? `<section class="document-info payment-info"><div><strong>อ้างอิง Invoice:</strong> ${escapeHtml(document.invoice_reference)}</div><div><strong>วันที่รับเงินจริง:</strong> ${escapeHtml(document.payment_date)}</div><div><strong>วิธีการชำระเงิน:</strong> ${escapeHtml({ cash: 'เงินสด', transfer: 'โอนเงิน', cheque: 'เช็ค' }[document.payment_method] || document.payment_method)}</div><div><strong>สถานะการชำระ:</strong> ${escapeHtml(paymentStatusLabels[document.payment_status] || document.payment_status)}</div><div><strong>ยอดรับครั้งนี้:</strong> ${money(document.payment_amount)}</div>${document.payment_method === 'cheque' ? `<div><strong>เลขที่เช็ค:</strong> ${escapeHtml(document.cheque_number)}</div><div><strong>ธนาคาร:</strong> ${escapeHtml(document.cheque_bank)}</div><div><strong>วันที่เช็ค:</strong> ${escapeHtml(document.cheque_date)}</div>` : ''}</section>` : ''}
  ${document.type === 'withholding_certificate' ? `<section class="document-info"><div><strong>Payment Date:</strong> ${escapeHtml(document.payment_date)}</div><div><strong>Income Type:</strong> ${escapeHtml(document.income_type)}</div><div><strong>Tax Form:</strong> ${escapeHtml(document.tax_form_type)}</div><div><strong>Withholding Rate:</strong> ${money(document.withholding_rate)}%</div></section>` : ''}
</td></tr><tr><th style="width:8%">No.</th><th>Description</th><th style="width:15%">Category</th><th style="width:12%">Qty</th><th style="width:16%">Unit Price</th><th style="width:18%">Amount</th></tr></thead><tbody>${rows}</tbody></table>
  <div class="document-closing"><div class="summary-wrap"><table class="summary"><tbody>
    <tr><td>รวมเงินค่าสินค้า/อุปกรณ์</td><td class="right">${money(document.goods_total)}</td></tr>
    <tr><td>รวมเงินค่าบริการ</td><td class="right">${money(document.labor_total)}</td></tr>
    <tr><td>รวมก่อนหักส่วนลด</td><td class="right">${money(document.subtotal)}</td></tr>
    ${discount.goodsDiscount > 0 ? `<tr><td>ส่วนลดค่าวัสดุ</td><td class="right">${deduction(discount.goodsDiscount)}</td></tr>` : ''}${discount.laborDiscount > 0 ? `<tr><td>${laborDiscountLabel(document)}</td><td class="right">${deduction(discount.laborDiscount)}</td></tr>` : ''}
    <tr><td>ฐานหัก ณ ที่จ่าย</td><td class="right">${money(discount.withholdingBase)}</td></tr>
    <tr><td>รวมก่อนหักภาษี</td><td class="right">${money(document.subtotal - document.discount)}</td></tr>
    <tr><td>หักภาษี ณ ที่จ่าย 3%</td><td class="right">${deduction(document.withholding_tax)}</td></tr>
    <tr class="total"><td>${document.type === 'receipt' ? 'จำนวนเงินที่ได้รับ' : 'จำนวนเงินสุทธิ'}</td><td class="right">${money(receivedAmount)}</td></tr>
  </tbody></table></div>
  ${document.type === 'invoice' && (company.bank_name || company.bank_account_number) ? `<div class="note"><strong>Payment Information:</strong> ${escapeHtml(company.bank_name)}${company.bank_branch ? ` · ${escapeHtml(company.bank_branch)}` : ''}<br>Account Name: ${escapeHtml(company.bank_account_name)}<br>Account Number: ${escapeHtml(company.bank_account_number)}</div>` : ''}
  ${document.notes ? `<div class="note"><strong>Note:</strong> ${escapeHtml(document.notes)}</div>` : ''}
  ${document.type === 'receipt'
    ? `<div class="signatures receipt-signature"><div class="signature">${signature ? `<img class="signature-image" src="${signature}" alt="ลายเซ็นผู้รับเงิน">` : ''}<span>ผู้รับเงิน</span><br><small>${escapeHtml(document.issued_by)}</small><br><small>วันที่ออกเอกสาร: ${escapeHtml(document.issue_date)}</small></div></div>`
    : `<div class="signatures"><div class="signature"><div class="signature-space">${signature ? `<img class="signature-image" src="${signature}" alt="ลายเซ็นผู้รับเงิน">` : ''}</div><span>${document.type === 'invoice' ? 'ผู้วางบิล' : 'ผู้เสนอราคา'}</span><br><small>${escapeHtml(document.issued_by)}</small></div><div class="signature"><div class="signature-space"></div><span>${document.type === 'invoice' ? 'ผู้รับวางบิล' : 'ผู้รับเอกสาร / ลูกค้า'}</span><br><small></small></div></div>`}</div>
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