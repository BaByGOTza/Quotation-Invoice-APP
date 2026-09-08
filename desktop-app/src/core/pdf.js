const fs = require('node:fs');
const path = require('node:path');

const documentLabels = {
  quotation: 'Quotation',
  invoice: 'Invoice',
  receipt: 'Receipt'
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
  const rows = lines.map((line, index) => `<tr>
    <td class="center">${index + 1}</td>
    <td>${escapeHtml(line.description)}</td>
    <td class="center">${escapeHtml(line.category === 'labor' ? 'Labor' : 'Goods')}</td>
    <td class="right">${money(line.quantity)}</td>
    <td class="right">${money(line.unit_price)}</td>
    <td class="right">${money(line.line_total)}</td>
  </tr>`).join('');

  return `<!doctype html>
<html><head><meta charset="utf-8"><style>
@page { size: A4; margin: 0; }
* { box-sizing: border-box; }
body { margin: 0; color: #1f2933; font-family: Arial, sans-serif; font-size: 11px; }
.page { width: 210mm; min-height: 297mm; padding: 16mm 15mm 14mm; position: relative; }
.header { display: flex; justify-content: space-between; border-bottom: 2px solid #1d5b78; padding-bottom: 10px; }
.company-name { color: #1d5b78; font-size: 20px; font-weight: bold; }
.logo { max-width: 44mm; max-height: 18mm; object-fit: contain; margin-bottom: 5px; }
.company-meta { color: #51636d; line-height: 1.55; margin-top: 4px; }
.document-title { color: #1d5b78; font-size: 24px; font-weight: bold; text-align: right; }
.document-meta { line-height: 1.7; margin-top: 6px; text-align: right; }
.document-meta strong { display: inline-block; min-width: 72px; }
.customer { border: 1px solid #c4d0d5; margin: 18px 0 14px; padding: 10px 12px; }
.customer-title { color: #1d5b78; font-weight: bold; margin-bottom: 5px; }
table { border-collapse: collapse; width: 100%; }
th { background: #1d5b78; color: #fff; font-weight: bold; padding: 8px 6px; text-align: left; }
td { border: 1px solid #cbd5da; padding: 7px 6px; vertical-align: top; }
tbody tr:nth-child(even) { background: #f4f8f9; }
.center { text-align: center; }
.right { text-align: right; }
.summary-wrap { display: flex; justify-content: flex-end; margin-top: 15px; }
.summary { width: 84mm; }
.summary td { border: 0; border-bottom: 1px solid #d8e0e3; padding: 5px 6px; }
.summary .total td { border-top: 2px solid #1d5b78; border-bottom: 0; color: #1d5b78; font-size: 14px; font-weight: bold; padding-top: 8px; }
.note { border-left: 3px solid #d19b3d; margin-top: 18px; padding: 8px 10px; background: #fffaf0; }
.signatures { display: flex; gap: 30px; margin-top: 46px; }
.signature { flex: 1; border-top: 1px solid #65757d; padding-top: 6px; text-align: center; color: #65757d; }
.footer { bottom: 10mm; color: #81919a; font-size: 9px; position: absolute; right: 15mm; }
</style></head><body><main class="page">
  <header class="header">
    <section>${logo ? `<img class="logo" src="${logo}" alt="Company logo">` : ''}<div class="company-name">${escapeHtml(company.name)}</div>
      <div class="company-meta">${escapeHtml(company.seller_name)}<br>${escapeHtml(company.address)}<br>${escapeHtml(company.phone)} ${escapeHtml(company.email)}</div>
    </section>
    <section><div class="document-title">${label}</div><div class="document-meta">
      <div><strong>${label} No:</strong> ${escapeHtml(document.number)}</div>
      <div><strong>Issued Date:</strong> ${escapeHtml(document.issue_date)}</div>
      <div><strong>Validity:</strong> ${escapeHtml(document.validity_date)}</div>
      <div><strong>Issued By:</strong> ${escapeHtml(document.issued_by)}</div>
      <div><strong>Revision:</strong> ${Number(document.revision || 0)}</div>
    </div></section>
  </header>
  <section class="customer"><div class="customer-title">TO:</div>${escapeHtml(document.customer_name)}<br>${escapeHtml(document.customer_email)}<br>${escapeHtml(document.customer_company)}<br>${escapeHtml(document.customer_address)}<br>Tax ID: ${escapeHtml(document.customer_tax_id)}</section>
  <table><thead><tr><th style="width:8%">No.</th><th>Description</th><th style="width:15%">Category</th><th style="width:12%">Qty</th><th style="width:16%">Unit Price</th><th style="width:18%">Amount</th></tr></thead><tbody>${rows}</tbody></table>
  <div class="summary-wrap"><table class="summary"><tbody>
    <tr><td>Goods</td><td class="right">${money(document.goods_total)}</td></tr>
    <tr><td>Labor</td><td class="right">${money(document.labor_total)}</td></tr>
    <tr><td>Discount</td><td class="right">-${money(document.discount)}</td></tr>
    <tr><td>Subtotal</td><td class="right">${money(document.subtotal)}</td></tr>
    <tr><td>Withholding tax (3% labor)</td><td class="right">-${money(document.withholding_tax)}</td></tr>
    <tr class="total"><td>Amount Payable</td><td class="right">${money(document.payable)}</td></tr>
  </tbody></table></div>
  ${document.notes ? `<div class="note"><strong>Note:</strong> ${escapeHtml(document.notes)}</div>` : ''}
  <div class="signatures"><div class="signature">Prepared by</div><div class="signature">Customer acceptance</div></div>
  <div class="footer">VAT 0% &nbsp; | &nbsp; ${label} No: ${escapeHtml(document.number)}</div>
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