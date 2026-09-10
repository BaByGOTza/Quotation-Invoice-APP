const $ = id => document.getElementById(id);
const discountTypeSelect = $('discountType');
if (discountTypeSelect) discountTypeSelect.value = 'percent';
const issueDate = $('issueDate');
if (issueDate) issueDate.lang = 'en-GB';
if (issueDate) issueDate.addEventListener('click', () => { if (typeof issueDate.showPicker !== 'function') return; try { issueDate.showPicker(); } catch {} });
const datePickerStyle = document.createElement('style');
datePickerStyle.textContent = 'body.dark-mode input[type="date"]::-webkit-calendar-picker-indicator{filter:invert(1)}body.dark-mode .totals{background:#18272e;color:#d8f2f5;border-color:#49636c}body.dark-mode .totals div{border-color:#3c555e}body.dark-mode .totals .grand-total{color:#fff;border-color:transparent}body.dark-mode .line-row output{background:#18272e;color:#d8f2f5;border-color:#49636c}body.dark-mode .line-header{color:#9ed0df}.line-row>div{display:grid;grid-template-columns:185px minmax(360px,1fr);gap:8px;min-width:0}.line-row>div select,.line-row>div input{width:100%;min-width:0}.email-send-modal #emailBody{min-height:240px!important}.email-signature-preview{display:flex;align-items:center;gap:12px;margin:-4px 0 16px;padding:10px 12px;border:1px solid #3c555e;border-radius:6px;color:#a8bbc0;font-size:12px}.email-signature-preview img{max-width:220px;max-height:70px;object-fit:contain;background:#fff;padding:5px;border-radius:4px}.email-send-status.is-sending{color:#d6a83e;font-weight:600}';
document.head.appendChild(datePickerStyle);
$('monitoringRows').addEventListener('click', async event => {
  const createTrigger = event.target.closest('[data-monitoring-create-document]');
  if (createTrigger) {
    event.stopPropagation();
    const source = await window.quotationApp.getDocument(createTrigger.dataset.monitoringCreateDocument);
    if (source) await openNextDocument(source);
    return;
  }
  const stage = event.target.closest('[data-monitoring-stage]');
  if (!stage) return;
  event.stopPropagation();
  const documentRecord = await window.quotationApp.getDocument(stage.dataset.monitoringStage);
  if (!documentRecord) return;
  if (stage.dataset.monitoringCreate === 'true') {
    await openNextDocument(documentRecord);
    return;
  }
  if (documentRecord.pdf_path) {
    await window.quotationApp.openPdf(documentRecord.pdf_path);
  } else if (documentRecord.attachment_path) {
    await window.quotationApp.openAttachment(documentRecord.attachment_path);
  }
});
const state = { companies: [], customers: [], customerCompanies: [], projects: [], documents: [], monitoring: [], emailDocuments: [], monitoringFilters: { query: '', projectName: '', customerName: '', status: 'all', sort: 'updated_desc', page: 1, pageSize: 24 }, historySort: { key: 'issue_date', direction: 'desc' }, editingId: '', editingIssueDate: '', editingCompanyId: '', editingCustomerId: '', sourceDocumentId: '', attachmentPath: '', attachmentName: '', selectedCustomerCompany: '', selectedDocumentCustomerCompany: '', customerModalMode: 'new', logoPath: '', logoDataUri: '', signaturePath: '', signatureDataUri: '', lines: [{ category: 'goods', description: '', quantity: 1, unitPrice: 0 }] };
let isSavingDocument = false;
let documentStatusTimer;
let sourceSelectionPromise = Promise.resolve();
let toastTimer;
const themeStorageKey = 'quotation-invoice-theme';
const escapeHtml = value => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const money = value => Number(value || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const documentTypeLabel = type => ({ quotation: 'Quotation', invoice: 'Invoice', receipt: 'Receipt', withholding_certificate: '50 ทวิ' }[type] || type);
function todayIsoDate() { const now = new Date(); const offset = now.getTimezoneOffset() * 60000; return new Date(now.getTime() - offset).toISOString().slice(0, 10); }
function normalizeValidityDate(value) { const text = String(value || '').trim(); return /^\d+$/.test(text) ? `${text} days` : text; }
function setIssueDateConstraints(originalDate = '') { const input = $('issueDate'); const field = input.closest('label'); let previous = $('previousIssueDate'); if (!previous) { previous = document.createElement('small'); previous.id = 'previousIssueDate'; previous.className = 'previous-issue-date'; input.insertAdjacentElement('beforebegin', previous); } if (field) field.style.position = 'relative'; previous.style.cssText = 'position:absolute;top:0;right:0;color:#9ed0df;font-size:11px;font-weight:400;line-height:1.2;'; previous.hidden = !originalDate; const [year, month, day] = String(originalDate).split('-'); previous.textContent = originalDate ? `วันเดิม: ${day}/${month}/${year}` : ''; input.max = todayIsoDate(); input.min = originalDate || ''; if (field) field.classList.toggle('has-previous-date', Boolean(originalDate)); }
function setDocumentStatus(message) {
  clearTimeout(documentStatusTimer);
  $('documentStatus').textContent = message;
  documentStatusTimer = setTimeout(() => { $('documentStatus').textContent = ''; }, 5000);
}
const documentNumberLabel = document => document.type === 'receipt' && !String(document.number || '').startsWith('RC-') ? `RC-${document.number}` : document.number;
const sourceTypeFor = type => ({ invoice: 'quotation', receipt: 'invoice', withholding_certificate: 'receipt' }[type] || '');
async function openNextDocument(source) {
  const nextType = { quotation: 'invoice', invoice: 'receipt', receipt: 'withholding_certificate' }[source.type];
  if (!nextType) return;
  clearDocumentForm();
  state.sourceDocumentId = source.id;
  $('documentType').value = nextType;
  $('companyPicker').value = source.company_id;
  await loadCustomers(source.company_id);
  ensureSourceField();
  updateWithholdingFields();
  await loadSourceDocuments();
  await fillFromSource(source.id);
  $('sourceDocumentPicker').value = source.id;
  showView('document');
  updateSourceLocks();
  renderLines();
}
function ensureDocumentTypeOptions() { if (!$('documentType').querySelector('option[value="withholding_certificate"]')) $('documentType').insertAdjacentHTML('beforeend', '<option value="withholding_certificate">50 ทวิ</option>'); if (!$('historyTypePicker').querySelector('option[value="withholding_certificate"]')) $('historyTypePicker').insertAdjacentHTML('beforeend', '<option value="withholding_certificate">50 ทวิ</option>'); }
function prioritizePercentageDiscount() { const select = $('discountType'); const percent = select?.querySelector('option[value="percent"]'); if (select && percent) { select.insertBefore(percent, select.firstElementChild); select.value = 'percent'; } }
function ensureSourceField() { if ($('sourceDocumentPicker')) return; $('documentType').closest('label').insertAdjacentHTML('afterend', '<label id="sourceDocumentField" hidden>เอกสารต้นทาง<select id="sourceDocumentPicker"><option value="">เลือกเอกสารต้นทาง</option></select></label>'); }
function ensureWithholdingFields() { if ($('withholdingFields')) return; $('sourceDocumentField').insertAdjacentHTML('afterend', '<div id="withholdingFields" class="attachment-field" hidden><strong>เอกสาร 50 ทวิจากลูกค้า</strong><span id="attachmentName">ยังไม่ได้แนบไฟล์</span><button id="chooseAttachment" type="button">เลือกไฟล์ 50 ทวิ</button></div>'); }
function ensurePaymentFields() { if ($('paymentFields')) return; $('sourceDocumentField').insertAdjacentHTML('afterend', '<div id="paymentFields" class="payment-fields" hidden><h3>ข้อมูลการรับเงิน</h3><div class="grid"><label>วันที่รับเงินจริง<input id="paymentDate" type="date"></label><label>วิธีรับเงิน<select id="paymentMethod"><option value="">เลือกวิธีรับเงิน</option><option value="cash">เงินสด</option><option value="transfer">โอนเงิน</option><option value="cheque">เช็ค</option></select></label><label>สถานะการชำระ<select id="paymentStatus"><option value="">เลือกสถานะ</option><option value="paid">ชำระครบ</option><option value="partial">ชำระบางส่วน</option><option value="unpaid">ยังไม่ชำระ</option></select></label><label>ยอดรับครั้งนี้<input id="paymentAmount" type="number" min="0" step="0.01"></label><label>เลขที่ Invoice<input id="invoiceReference" readonly></label><label>เลขที่เช็ค<input id="chequeNumber"></label><label>ธนาคารเช็ค<input id="chequeBank"></label><label>วันที่เช็ค<input id="chequeDate" type="date"></label></div></div>'); }
function updateWithholdingFields() { ensureWithholdingFields(); $('withholdingFields').hidden = $('documentType').value !== 'withholding_certificate'; }
function updatePaymentFields() { ensurePaymentFields(); const visible = $('documentType').value === 'receipt'; $('paymentFields').hidden = !visible; const chequeVisible = visible && $('paymentMethod').value === 'cheque'; ['chequeNumber', 'chequeBank', 'chequeDate'].forEach(id => { $(id).closest('label').hidden = !chequeVisible; }); if (!visible) return; const source = state.sourceDocumentId ? $('sourceDocumentPicker').selectedOptions[0]?.textContent || '' : ''; if (!$('invoiceReference').value && source) $('invoiceReference').value = source.split(' · ')[0]; }
function updateSourceLocks() { const locked = Boolean(state.sourceDocumentId && sourceTypeFor($('documentType').value)); const selectIds = ['companyPicker', 'documentCustomerCompanyPicker', 'customerPicker', 'discountType']; const fieldIds = ['projectName', 'operationStation', 'customerName', 'customerCompany', 'customerEmail', 'customerTaxId', 'customerAddress', 'discountValue']; selectIds.forEach(id => { if ($(id)) $(id).disabled = locked; }); fieldIds.forEach(id => { if ($(id)) $(id).readOnly = locked; }); }
function ensureRelatedDocuments() { if ($('relatedDocuments')) return; $('documentStatus').insertAdjacentHTML('afterend', '<div id="relatedDocuments" class="related-documents" hidden></div>'); }
function renderRelatedDocuments(documents = []) { ensureRelatedDocuments(); $('relatedDocuments').hidden = !documents.length; $('relatedDocuments').innerHTML = documents.length ? `<strong>เอกสารที่เกี่ยวข้อง</strong>${documents.map(document => `<button type="button" ${document.attachment_path ? `data-related-attachment="${escapeHtml(document.attachment_path)}"` : `data-related-pdf="${escapeHtml(document.pdf_path || '')}"`}>${escapeHtml(documentTypeLabel(document.type))} ${escapeHtml(document.number)}</button>`).join('')}` : ''; }
async function loadRelatedDocuments(id) { if (!id) { renderRelatedDocuments(); return; } const document = await window.quotationApp.getDocument(id); renderRelatedDocuments(document?.linkedDocuments || []); }
async function loadSourceDocuments() { const sourceType = sourceTypeFor($('documentType').value); const field = $('sourceDocumentField'); if (!sourceType) { field.hidden = true; state.sourceDocumentId = ''; return; } field.hidden = false; $('sourceDocumentPicker').required = true; let documents = await window.quotationApp.listDocuments({ companyId: $('companyPicker').value, type: sourceType }); if ($('documentType').value === 'invoice') { const linked = await Promise.all(documents.map(document => window.quotationApp.listLinkedDocuments(document.id, 'outgoing'))); documents = documents.filter((_document, index) => !linked[index].some(target => target.type === 'invoice')); } $('sourceDocumentPicker').innerHTML = '<option value="">เลือกเอกสารต้นทาง</option>' + documents.filter(document => Number(document.revision) === Math.max(...documents.filter(item => item.number === document.number).map(item => Number(item.revision)))).map(document => `<option value="${escapeHtml(document.id)}">${escapeHtml(document.number)} · ${escapeHtml(document.customer_name)}${document.project_name ? ` · ${escapeHtml(document.project_name)}` : ''}</option>`).join(''); $('sourceDocumentPicker').value = state.sourceDocumentId; }
async function fillFromSource(id) { if (!id) return; const source = await window.quotationApp.getDocument(id); if (!source) return; state.sourceDocumentId = id; $('companyPicker').value = source.company_id; await loadCustomers(source.company_id); const customer = state.customers.find(item => item.name === source.customer_name && item.company === source.customer_company); if (customer) { state.selectedDocumentCustomerCompany = customer.company || ''; renderCustomers(); renderDocumentCustomerPicker(customer.id, false); $('customerPicker').value = customer.id; } $('projectName').value = source.project_name || ''; $('operationStation').value = source.operation_station || ''; $('customerName').value = source.customer_name || ''; $('customerCompany').value = source.customer_company || ''; $('customerEmail').value = source.customer_email || ''; $('customerTaxId').value = source.customer_tax_id || ''; $('customerAddress').value = source.customer_address || ''; $('validityDate').value = source.validity_date || ''; $('issuedBy').value = source.issued_by || ''; $('discountType').value = source.discount_type || 'fixed'; $('discountValue').value = source.discount_value || 0; $('notes').value = source.notes || ''; state.lines = source.lines.map(line => ({ category: line.category, description: line.description, quantity: line.quantity, unitPrice: line.unit_price })); if ($('documentType').value === 'receipt') { $('invoiceReference').value = source.number || ''; $('paymentAmount').value = source.payable || 0; } updateProjectSuggestions(); renderLines(); updateSourceLocks(); updatePaymentFields(); }
function ensureProjectField() { if (!$('projectName')) $('customerName').closest('label').insertAdjacentHTML('beforebegin', '<label>ชื่อ Project<input id="projectName" list="projectSuggestions" placeholder="พิมพ์หรือเลือก Project ที่ยังไม่จบ"><datalist id="projectSuggestions"></datalist></label><label>Operation / Station<input id="operationStation" placeholder="เช่น OP10"></label>'); }
function ensureBankFields() { if ($('bankName')) return; $('taxAddress').closest('.grid').insertAdjacentHTML('afterend', '<div class="bank-details"><h3>ข้อมูลรับโอนเงิน</h3><div class="grid"><label>ธนาคาร<input id="bankName" placeholder="ชื่อธนาคาร"></label><label>สาขา<input id="bankBranch" placeholder="สาขา"></label><label>ชื่อบัญชี<input id="bankAccountName" placeholder="ชื่อบัญชีรับเงิน"></label><label>เลขที่บัญชี<input id="bankAccountNumber" placeholder="เลขที่บัญชี"></label></div></div>'); }
function ensureSignatureField() { if ($('signaturePreview')) return; $('logoPreview').closest('.company-logo-field').insertAdjacentHTML('afterend', '<div class="company-logo-field signature-field"><div class="logo-preview" id="signaturePreview">ไม่มีลายเซ็น</div><div><strong>ลายเซ็นผู้ขาย</strong><p>ลายเซ็นนี้จะแสดงอัตโนมัติในเอกสาร PDF</p><button id="chooseSignature" type="button">เลือกรูปลายเซ็น</button></div></div>'); }
function showToast(message, duration = 2200) { const toast = $('toast'); toast.textContent = message; toast.hidden = false; toast.classList.add('is-visible'); clearTimeout(toastTimer); toastTimer = setTimeout(() => { toast.classList.remove('is-visible'); setTimeout(() => { toast.hidden = true; }, 220); }, duration); }
function applyTheme(theme) { const darkMode = theme === 'dark'; document.body.classList.toggle('dark-mode', darkMode); const toggle = $('themeToggle'); const icon = $('themeIcon'); if (!toggle || !icon) return; icon.textContent = darkMode ? '☀' : '☾'; const label = darkMode ? 'เปลี่ยนเป็นโหมดสว่าง' : 'เปลี่ยนเป็นโหมดมืด'; toggle.setAttribute('aria-pressed', String(darkMode)); toggle.setAttribute('aria-label', label); toggle.title = label; }
function toggleTheme() { const nextTheme = document.body.classList.contains('dark-mode') ? 'light' : 'dark'; localStorage.setItem(themeStorageKey, nextTheme); applyTheme(nextTheme); }
function setLogoPreview(dataUri) { state.logoDataUri = dataUri || ''; const preview = $('logoPreview'); preview.textContent = dataUri ? 'บันทึกโลโก้แล้ว' : 'ไม่มีโลโก้'; preview.style.backgroundImage = dataUri ? `url("${dataUri}")` : 'none'; preview.classList.toggle('has-logo', Boolean(dataUri)); }
function setSignaturePreview(dataUri) { state.signatureDataUri = dataUri || ''; const preview = $('signaturePreview'); preview.textContent = dataUri ? 'บันทึกลายเซ็นแล้ว' : 'ไม่มีลายเซ็น'; preview.style.backgroundImage = dataUri ? `url("${dataUri}")` : 'none'; preview.classList.toggle('has-logo', Boolean(dataUri)); }
function clearCompanyForm() { ['companyName', 'sellerName', 'taxId', 'phone', 'email', 'address', 'taxAddress', 'bankName', 'bankBranch', 'bankAccountName', 'bankAccountNumber', 'defaultCustomerName', 'defaultCustomerCompany', 'defaultCustomerEmail', 'defaultCustomerAddress', 'defaultCustomerTaxId'].forEach(id => { $(id).value = ''; }); state.editingCompanyId = ''; state.logoPath = ''; state.signaturePath = ''; setLogoPreview(null); setSignaturePreview(null); }
function clearDocumentForm() { state.editingId = ''; state.editingIssueDate = ''; state.sourceDocumentId = ''; state.attachmentPath = ''; state.attachmentName = ''; state.selectedCustomerCompany = ''; state.selectedDocumentCustomerCompany = ''; state.lines = [{ category: 'goods', description: '', quantity: 1, unitPrice: 0 }]; $('documentType').value = 'quotation'; $('companyPicker').value = ''; $('documentCustomerCompanyPicker').innerHTML = '<option value="">เลือกบริษัทลูกค้าก่อน</option>'; $('customerPicker').innerHTML = '<option value="">เลือกผู้ติดต่อ</option>'; $('sellerPhone').value = ''; $('projectName').value = ''; $('operationStation').value = ''; $('customerName').value = ''; $('customerCompany').value = ''; $('customerEmail').value = ''; $('customerTaxId').value = ''; $('customerAddress').value = ''; $('validityDate').value = ''; $('issuedBy').value = ''; $('discountType').value = 'fixed'; $('discountValue').value = '0'; $('notes').value = ''; $('issueDate').value = ''; setIssueDateConstraints(); $('saveDocument').textContent = 'บันทึกและสร้าง PDF'; if ($('paymentDate')) $('paymentDate').value = ''; if ($('paymentMethod')) $('paymentMethod').value = ''; if ($('paymentStatus')) $('paymentStatus').value = ''; if ($('paymentAmount')) $('paymentAmount').value = ''; if ($('invoiceReference')) $('invoiceReference').value = ''; if ($('chequeNumber')) $('chequeNumber').value = ''; if ($('chequeBank')) $('chequeBank').value = ''; if ($('chequeDate')) $('chequeDate').value = ''; if ($('attachmentName')) $('attachmentName').textContent = 'ยังไม่ได้แนบไฟล์'; if ($('sourceDocumentPicker')) { $('sourceDocumentPicker').value = ''; loadSourceDocuments(); } updateProjectSuggestions(); renderLines(); updateSourceLocks(); updatePaymentFields(); }
const resetDocumentForm = clearDocumentForm;
clearDocumentForm = function () { resetDocumentForm(); $('discountType').value = 'percent'; };
function openImageViewer(dataUri) { if (!dataUri) return; $('logoViewerImage').src = dataUri; $('logoViewer').hidden = false; $('closeLogoViewer').focus(); }
function openLogoViewer() { openImageViewer(state.logoDataUri); }
function closeLogoViewer() { $('logoViewer').hidden = true; $('logoViewerImage').removeAttribute('src'); }
function calculatePreview() {
  const goodsTotal = state.lines.filter(line => line.category !== 'labor').reduce((sum, line) => sum + (Number(line.quantity) || 0) * (Number(line.unitPrice) || 0), 0);
  const laborTotal = state.lines.filter(line => line.category === 'labor').reduce((sum, line) => sum + (Number(line.quantity) || 0) * (Number(line.unitPrice) || 0), 0);
  const subtotal = goodsTotal + laborTotal;
  const requested = $('discountType').value === 'percent' ? subtotal * (Number($('discountValue').value) || 0) / 100 : Number($('discountValue').value) || 0;
  const discount = Math.min(Math.max(requested, 0), subtotal);
  const laborDiscount = Math.min(discount, laborTotal);
  const goodsDiscount = discount - laborDiscount;
  const withholdingBase = Math.max(laborTotal - laborDiscount, 0);
  const withholding = withholdingBase * 0.03;
  return { goodsTotal, laborTotal, subtotal, discount, goodsDiscount, laborDiscount, withholdingBase, withholding, payable: Math.max(subtotal - discount - withholding, 0) };
}
function renderTotals() { const totals = calculatePreview(); const deduction = value => value > 0 ? `-${money(value)}` : money(0); const discountPercent = $('discountType').value === 'percent' ? ` (${money(Number($('discountValue').value) || 0)}%)` : ''; const discountRows = `${totals.goodsDiscount > 0 ? `<div><span>ส่วนลดค่าวัสดุ</span><strong>${deduction(totals.goodsDiscount)}</strong></div>` : ''}${totals.laborDiscount > 0 ? `<div><span>ส่วนลดค่าแรง${discountPercent}</span><strong>${deduction(totals.laborDiscount)}</strong></div>` : ''}`; $('totalsPreview').innerHTML = `<div><span>สินค้า/วัสดุ</span><strong>${money(totals.goodsTotal)}</strong></div><div><span>ค่าแรง/บริการ</span><strong>${money(totals.laborTotal)}</strong></div>${discountRows}<div><span>ฐานหัก ณ ที่จ่าย</span><strong>${money(totals.withholdingBase)}</strong></div><div><span>หัก ณ ที่จ่าย 3%</span><strong>${deduction(totals.withholding)}</strong></div><div class="grand-total"><span>ยอดชำระ</span><strong>${money(totals.payable)}</strong></div>`; }

function showView(name) {
  document.querySelectorAll('.view').forEach(view => { view.hidden = view.id !== `${name}View`; });
  document.querySelectorAll('[data-view]').forEach(button => button.classList.toggle('active', button.dataset.view === name));
}
function renderCompanies() {
  $('companyPicker').innerHTML = state.companies.map(company => `<option value="${escapeHtml(company.id)}">${escapeHtml(company.name)}</option>`).join('') || '<option value="">เพิ่มบริษัทก่อน</option>';
  $('reportCompanyPicker').innerHTML = state.companies.map(company => `<option value="${escapeHtml(company.id)}">${escapeHtml(company.name)}</option>`).join('') || '<option value="">เพิ่มบริษัทก่อน</option>';
  if ($('taxCompanyPicker')) $('taxCompanyPicker').innerHTML = state.companies.map(company => `<option value="${escapeHtml(company.id)}">${escapeHtml(company.name)}</option>`).join('') || '<option value="">เพิ่มบริษัทก่อน</option>';
  $('companyRows').innerHTML = state.companies.map(company => `<div class="company-row"><span>${escapeHtml(company.name)}</span><span><button type="button" data-edit-company="${escapeHtml(company.id)}">แก้ไข</button><button type="button" data-deactivate-company="${escapeHtml(company.id)}">ปิดใช้งาน</button></span></div>`).join('') || '<p>ยังไม่มีบริษัทที่ใช้งานอยู่</p>';
}
function fillCustomer(customer) { if (!customer) return; $('customerName').value = customer.name || ''; $('customerCompany').value = customer.company || ''; $('customerEmail').value = customer.email || ''; $('customerAddress').value = customer.address || ''; $('customerTaxId').value = customer.tax_id || ''; }
function renderCustomers() { const companies = [...new Set(state.customers.map(customer => customer.company).filter(Boolean))]; if (!companies.includes(state.selectedCustomerCompany)) state.selectedCustomerCompany = companies[0] || ''; if (!companies.includes(state.selectedDocumentCustomerCompany)) state.selectedDocumentCustomerCompany = companies[0] || ''; $('companyCustomerPicker').innerHTML = companies.map(company => `<option value="${escapeHtml(company)}">${escapeHtml(company)}</option>`).join('') || '<option value="">ยังไม่มีบริษัทลูกค้า</option>'; $('companyCustomerPicker').value = state.selectedCustomerCompany; $('documentCustomerCompanyPicker').innerHTML = companies.map(company => `<option value="${escapeHtml(company)}">${escapeHtml(company)}</option>`).join('') || '<option value="">ยังไม่มีบริษัทลูกค้า</option>'; $('documentCustomerCompanyPicker').value = state.selectedDocumentCustomerCompany; renderDocumentCustomerPicker('', false); const visibleCustomers = state.customers.filter(customer => !state.selectedCustomerCompany || customer.company === state.selectedCustomerCompany); $('customerRows').innerHTML = visibleCustomers.map(customer => `<div class="customer-row"><div><strong>${escapeHtml(customer.company || 'ไม่ระบุบริษัท')}</strong><small>${escapeHtml(customer.name)}${customer.email ? ` · ${escapeHtml(customer.email)}` : ''}</small></div><span class="customer-row-actions"><button type="button" data-edit-customer="${escapeHtml(customer.id)}">แก้ไข</button><button type="button" class="customer-delete-button" data-delete-customer="${escapeHtml(customer.id)}">ลบ</button></span></div>`).join('') || '<p>ยังไม่มีผู้ติดต่อของบริษัทนี้</p>'; renderCustomerCompanyOptions(); }
function renderDocumentCustomerPicker(selectedCustomerId = '', fillForm = false, selectFirst = false) { const visibleCustomers = state.customers.filter(customer => !state.selectedDocumentCustomerCompany || customer.company === state.selectedDocumentCustomerCompany); $('customerPicker').innerHTML = `<option value="">เลือกผู้ติดต่อ</option>${visibleCustomers.map(customer => `<option value="${escapeHtml(customer.id)}">${escapeHtml(customer.name || customer.email)}</option>`).join('')}`; const selected = visibleCustomers.find(customer => customer.id === selectedCustomerId) || (selectFirst ? visibleCustomers[0] : null); $('customerPicker').value = selected?.id || ''; if (selected && fillForm) fillCustomer(selected); updateProjectSuggestions(); }
function renderCustomerCompanyOptions() { const companies = [...new Set([...state.customerCompanies, ...state.customers.map(customer => customer.company)].filter(Boolean))].sort((first, second) => first.localeCompare(second)); $('customerModalCompanyMode').innerHTML = '<option value="new">สร้างบริษัทใหม่</option>' + companies.map(company => `<option value="${escapeHtml(company)}">${escapeHtml(company)}</option>`).join(''); }
async function loadCustomers(companyId, selectedCustomerId = '', selectFirst = false) { state.customerCompanies = await window.quotationApp.listCustomerCompanies(); state.customers = companyId ? await window.quotationApp.listCustomers(companyId) : []; renderCustomers(); const selected = state.customers.find(customer => customer.id === selectedCustomerId) || (selectFirst ? state.customers[0] : null); if (selected) { state.selectedCustomerCompany = selected.company || ''; state.selectedDocumentCustomerCompany = selected.company || ''; $('companyCustomerPicker').value = state.selectedCustomerCompany; $('documentCustomerCompanyPicker').value = state.selectedDocumentCustomerCompany; renderCustomers(); renderDocumentCustomerPicker(selected.id, true); } }
async function fillCustomerDefaults() { const company = state.companies.find(item => item.id === $('companyPicker').value); if (!company) return; state.editingCustomerId = ''; $('sellerPhone').value = company.phone || ''; $('issuedBy').value = company.seller_name || ''; fillCustomer({ name: '', company: '', email: '', address: '', tax_id: '' }); await loadCustomers(company.id); if (!state.customers.length && company.customer_company) fillCustomer({ name: company.customer_name, company: company.customer_company, email: company.customer_email, address: company.customer_address, tax_id: company.customer_tax_id }); }
function updateProjectSuggestions() { const customerCompany = ($('documentCustomerCompanyPicker')?.value || $('customerCompany')?.value || '').trim().toLocaleLowerCase(); const names = [...new Set(state.monitoring.filter(document => document.monitoring_status !== 'completed' && document.project_name && (!customerCompany || (document.customer_company || '').trim().toLocaleLowerCase() === customerCompany)).map(document => document.project_name.trim()))]; $('projectSuggestions').innerHTML = names.map(name => `<option value="${escapeHtml(name)}"></option>`).join(''); }
function ensureMonitoringProjectFilter() { if ($('monitoringProjectSearch')) return; $('monitoringSearch').closest('label').insertAdjacentHTML('beforebegin', '<label>เลือก Project<input id="monitoringProjectSearch" type="search" list="monitoringProjectOptions" placeholder="เลือกหรือพิมพ์ Project"><datalist id="monitoringProjectOptions"></datalist></label><label>ค้นหาลูกค้า<input id="monitoringCustomerSearch" type="search" list="monitoringCustomerOptions" placeholder="พิมพ์หรือเลือกชื่อลูกค้า"><datalist id="monitoringCustomerOptions"></datalist></label>'); $('monitoringSearch').setAttribute('list', 'monitoringSearchOptions'); $('monitoringSearch').insertAdjacentHTML('afterend', '<datalist id="monitoringSearchOptions"></datalist>'); const searchLabel = $('monitoringSearch').closest('label'); searchLabel.childNodes[0].textContent = 'ค้นหาเลขที่เอกสาร'; $('monitoringSearch').placeholder = 'เช่น QT-202607-003'; }
function updateMonitoringSearchOptions() { const values = [...new Set(state.monitoring.map(document => String(document.number || '').trim()).filter(Boolean))].sort((first, second) => first.localeCompare(second, 'th')); $('monitoringSearchOptions').innerHTML = values.map(value => `<option value="${escapeHtml(value)}"></option>`).join(''); }
function updateMonitoringCustomerOptions() { const values = [...new Set(state.monitoring.map(document => String(document.customer_name || '').trim()).filter(Boolean))].sort((first, second) => first.localeCompare(second, 'th')); $('monitoringCustomerOptions').innerHTML = values.map(value => `<option value="${escapeHtml(value)}"></option>`).join(''); }
function updateMonitoringProjectOptions() { ensureMonitoringProjectFilter(); const values = [...new Set(state.monitoring.map(document => String(document.project_name || '').trim()).filter(Boolean))].sort((first, second) => first.localeCompare(second, 'th')); $('monitoringProjectOptions').innerHTML = values.map(value => `<option value="${escapeHtml(value)}"></option>`).join(''); }
function updateSellerFields() { state.editingCompanyId = ''; fillCustomerDefaults(); loadSourceDocuments(); loadMonitoring(); }
function ensureCustomerModal() { if ($('customerModal')) return; document.body.insertAdjacentHTML('beforeend', `<div id="customerModal" class="modal" hidden><div class="modal-backdrop" data-close-customer-modal></div><section class="modal-panel" role="dialog" aria-modal="true" aria-labelledby="customerModalTitle"><div class="modal-header"><div><span class="eyebrow">CUSTOMER DIRECTORY</span><h3 id="customerModalTitle">เพิ่มผู้ติดต่อ</h3></div><button type="button" class="modal-close" id="closeCustomerModal" aria-label="ปิด">×</button></div><p class="modal-help">เลือกบริษัทลูกค้าเดิมเพื่อใช้ข้อมูลเดิม หรือสร้างบริษัทใหม่</p><label>บริษัทลูกค้า<select id="customerModalCompanyMode"></select></label><div class="modal-grid"><label>Company ลูกค้า<input id="customerModalCompany"></label><label>Tax ID ลูกค้า<input id="customerModalTaxId"></label><label class="full-width">Address ลูกค้า<textarea id="customerModalAddress"></textarea></label><label>ชื่อผู้ติดต่อลูกค้า<input id="customerModalName"></label><label>E-mail ลูกค้า<input id="customerModalEmail" type="email"></label></div><p id="customerModalStatus" class="modal-status"></p><div class="modal-actions"><button type="button" class="button-secondary" id="cancelCustomerModal">ยกเลิก</button><button type="button" id="confirmCustomerModal">บันทึกผู้ติดต่อ</button></div></section></div>`); }
function ensureEmailModal() { if ($('emailModal')) return; document.body.insertAdjacentHTML('beforeend', '<div id="emailModal" class="modal email-send-modal" hidden><div class="modal-backdrop" data-close-email-modal></div><section class="modal-panel email-modal-panel" role="dialog" aria-modal="true" aria-labelledby="emailModalTitle"><div class="modal-header"><h3 id="emailModalTitle">เขียนอีเมล</h3><button type="button" class="modal-close" id="closeEmailModal" aria-label="ปิด">×</button></div><div class="modal-grid"><label>ถึง<input id="emailRecipient" type="email"></label><label>หัวข้อ<input id="emailSubject"></label><label class="full-width">ข้อความ<textarea id="emailBody"></textarea></label></div><div class="email-attachment-heading"><strong>ไฟล์แนบ</strong><span id="emailSelectionCount">เลือกแล้ว 0 ไฟล์</span><div class="email-attachment-actions"><label class="email-document-filter">ประเภทเอกสาร<select id="emailDocumentFilter"><option value="all">ทั้งหมด</option><option value="quotation">Quotation</option><option value="invoice">Invoice</option><option value="receipt">Receipt</option></select></label></div></div><div id="emailAttachmentList" class="email-attachment-list"></div><p id="emailModalStatus" class="modal-status"></p><div class="modal-actions"><button type="button" class="button-secondary" id="cancelEmailModal">ยกเลิก</button><button type="button" id="confirmEmailModal">ส่ง</button></div></section></div>'); }
function ensureGmailSettings() { if ($('gmailSettings')) return; $('databaseSettings').querySelector('.database-settings-content').insertAdjacentHTML('afterend', '<section id="gmailSettings" class="gmail-settings"><div><strong>ตั้งค่า Gmail สำหรับส่งเอกสาร</strong><p>ใช้ App Password ของ Google แทนรหัสผ่าน Gmail ปกติ</p></div><div class="grid"><label>Gmail ผู้ส่ง<input id="gmailSender" type="email" placeholder="yourname@gmail.com"></label><label>ชื่อผู้ส่ง<input id="gmailDisplayName" placeholder="ชื่อบริษัทหรือชื่อผู้ส่ง"></label><label>อีเมลกู้คืนรหัสผ่าน<input id="gmailRecoveryEmail" type="email" placeholder="อีเมลสำหรับรับรหัสกู้คืน"></label><label>App Password<input id="gmailAppPassword" type="password" placeholder="กรอกใหม่เฉพาะเมื่อต้องการเปลี่ยน App Password"></label></div><p id="gmailSettingsStatus" class="modal-status"></p><button id="saveGmailSettings" type="button">บันทึกการตั้งค่า Gmail</button></section>'); }
async function loadGmailSettings() { ensureGmailSettings(); const settings = await window.quotationApp.getGmailSettings(); $('gmailSender').value = settings.sender || ''; $('gmailDisplayName').value = settings.displayName || ''; $('gmailRecoveryEmail').value = settings.recoveryEmail || ''; $('gmailSettingsStatus').textContent = settings.configured ? 'ตั้งค่า Gmail แล้ว' : 'ยังไม่ได้ตั้งค่า Gmail'; }
async function saveGmailSettings() { try { const settings = await window.quotationApp.saveGmailSettings({ sender: $('gmailSender').value.trim(), displayName: $('gmailDisplayName').value.trim(), recoveryEmail: $('gmailRecoveryEmail').value.trim(), appPassword: $('gmailAppPassword').value }); $('gmailSettingsStatus').className = 'modal-status gmail-settings-success'; $('gmailSettingsStatus').textContent = settings.configured ? 'บันทึกการตั้งค่า Gmail แล้ว' : ''; $('gmailAppPassword').value = ''; showToast('บันทึกการตั้งค่า Gmail แล้ว'); } catch (error) { $('gmailSettingsStatus').className = 'modal-status'; $('gmailSettingsStatus').textContent = error.message; } }
function closeEmailModal() { $('emailModal').hidden = true; $('emailModalStatus').textContent = ''; }
function updateEmailSelectionCount() { const count = document.querySelectorAll('[data-email-document]:checked').length; $('emailSelectionCount').textContent = `เลือกแล้ว ${count} ไฟล์`; }
function filterEmailAttachments() { const type = $('emailDocumentFilter').value; document.querySelectorAll('.email-attachment').forEach(item => { item.hidden = type !== 'all' && item.dataset.emailType !== type; }); }
function renderEmailAttachments(selectedId = '') { $('emailAttachmentList').innerHTML = state.emailDocuments.map(document => `<label class="email-attachment" data-email-type="${escapeHtml(document.type)}"><input type="checkbox" data-email-document="${escapeHtml(document.id)}" ${document.id === selectedId ? 'checked' : ''}><span><strong>${escapeHtml(documentTypeLabel(document.type))} ${escapeHtml(documentNumberLabel(document))}</strong><small>${escapeHtml(document.pdf_path ? document.pdf_path.split(/[\\/]/).pop() : 'ยังไม่มี PDF')}</small></span></label>`).join('') || '<p>ไม่พบ PDF ในโปรเจกต์นี้</p>'; updateEmailSelectionCount(); }
function buildEmailSignature(company) { return [company?.seller_name, company?.phone ? `Tel. ${company.phone}` : '', company?.email ? `Email: ${company.email}` : ''].filter(Boolean).join('\n'); }
function latestEmailDocuments(documents) { const latestByNumber = new Map(); documents.filter(document => document.pdf_path).forEach(document => { const current = latestByNumber.get(document.number); if (!current || Number(document.revision) > Number(current.revision)) latestByNumber.set(document.number, document); }); return [...latestByNumber.values()]; }
async function openEmailModal(documentId) { ensureEmailModal(); const document = await window.quotationApp.getDocument(documentId); if (!document) return; const projectDocuments = await window.quotationApp.listProjectDocuments(document.project_id || '', { companyId: document.company_id, customerCompany: document.customer_company, customerName: document.customer_name, projectName: document.project_name }); const linked = (document.linkedDocuments || []).filter(item => item.pdf_path); const allDocuments = [document, ...projectDocuments, ...linked]; state.emailDocuments = latestEmailDocuments(allDocuments); const company = state.companies.find(item => item.id === document.company_id); const signature = buildEmailSignature(company); const customerName = document.customer_name || 'Customer'; const documentType = documentTypeLabel(document.type); const documentTypePlural = `${documentType} Documents`; $('emailRecipient').value = document.customer_email || ''; $('emailSubject').value = `${documentTypePlural}${document.project_name ? ` - ${document.project_name}` : ''}`; $('emailBody').value = `Dear ${customerName},\n\nPlease find attached the ${documentType.toLowerCase()} documents${document.project_name ? ` for the ${document.project_name} Project` : ''} for your review and records.\n\nShould you have any questions or require any further information, please do not hesitate to contact us.\n\nThank you.\n\nBest regards,${signature ? `\n${signature}` : ''}`; $('emailDocumentFilter').value = 'all'; const selectedDocument = state.emailDocuments.find(item => item.number === document.number) || state.emailDocuments.find(item => item.id === document.id); renderEmailAttachments(selectedDocument?.id || ''); $('emailModal').hidden = false; $('emailRecipient').focus(); }
function showEmailConfirmation(selectedIds, recipient) { state.pendingEmail = { documentIds: selectedIds, recipient, subject: $('emailSubject').value.trim(), body: $('emailBody').value }; const confirmation = document.createElement('div'); confirmation.id = 'emailConfirmation'; confirmation.style.cssText = 'display:grid;gap:8px;margin-top:16px;padding:16px;border:1px solid #d6a83e;border-radius:8px;background:#fff8e5;color:#14324b'; confirmation.innerHTML = `<strong>ยืนยันการส่งอีเมล</strong><span>ผู้รับ: ${escapeHtml(recipient)}</span><span>ไฟล์ PDF ที่เลือก: ${selectedIds.length} ไฟล์</span><div style="display:flex;justify-content:flex-end;gap:8px"><button type="button" class="button-secondary" data-cancel-email-confirm>กลับไปแก้ไข</button><button type="button" data-confirm-email-send>ยืนยันส่ง</button></div>`; $('emailModal').querySelector('.email-modal-panel').appendChild(confirmation); }
async function confirmEmailSend() { const payload = state.pendingEmail; if (!payload) return; $('emailConfirmation')?.remove(); const status = $('emailModalStatus'); status.style.display = 'block'; status.className = 'modal-status email-send-status is-sending'; status.textContent = 'กำลังส่งอีเมล...'; $('cancelEmailModal').disabled = true; $('closeEmailModal').disabled = true; try { await window.quotationApp.sendGmail(payload); state.pendingEmail = null; closeEmailModal(); showToast('ส่ง E-mail สำเร็จ', 5000); } catch (error) { state.pendingEmail = null; status.className = 'modal-status email-send-status'; status.style.display = 'block'; status.textContent = error.message || 'ไม่สามารถส่ง Gmail ได้'; $('cancelEmailModal').disabled = false; $('closeEmailModal').disabled = false; } }
async function sendEmailFromModal() { const selectedIds = [...document.querySelectorAll('[data-email-document]:checked')].map(input => input.dataset.emailDocument); const status = $('emailModalStatus'); status.style.display = 'block'; if (!selectedIds.length) { status.textContent = 'กรุณาติ๊กเลือก PDF อย่างน้อย 1 ไฟล์ก่อนส่ง'; return; } const recipient = $('emailRecipient').value.trim(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) { status.textContent = 'กรุณากรอกอีเมลผู้รับให้ถูกต้อง เช่น customer@example.com'; return; } if (state.emailDocuments.filter(document => selectedIds.includes(document.id)).some(document => !document.pdf_path)) { status.textContent = 'เอกสารที่เลือกยังไม่มี PDF กรุณาบันทึกเอกสารเพื่อสร้าง PDF ก่อนส่งอีเมล'; return; } if ($('emailConfirmation')) return; status.textContent = ''; showEmailConfirmation(selectedIds, recipient); }
document.addEventListener('click', event => { if (event.target.closest('#confirmEmailModal')) sendEmailFromModal(); if (event.target.closest('[data-cancel-email-confirm]')) $('emailConfirmation')?.remove(); if (event.target.closest('[data-confirm-email-send]')) confirmEmailSend(); });
document.addEventListener('change', event => { if (event.target.matches('[data-email-document]')) updateEmailSelectionCount(); if (event.target.id === 'emailDocumentFilter') filterEmailAttachments(); });
document.addEventListener('input', event => { if (event.target.id === 'emailDocumentFilter') filterEmailAttachments(); });
function closeCustomerModal() { $('customerModal').hidden = true; $('customerModalStatus').textContent = ''; }
async function fillModalCompany(companyName) { const local = state.customers.find(customer => customer.company === companyName); const source = local || (companyName !== 'new' ? await window.quotationApp.getCustomerCompanyDetails(companyName) : null); $('customerModalCompany').value = companyName === 'new' ? '' : companyName || ''; $('customerModalTaxId').value = companyName === 'new' ? '' : source?.tax_id || ''; $('customerModalAddress').value = companyName === 'new' ? '' : source?.address || ''; }
async function openCustomerModal(mode = 'new', customer = null) { ensureCustomerModal(); state.customerModalMode = mode; state.editingCustomerId = mode === 'edit' ? customer?.id || '' : ''; renderCustomerCompanyOptions(); $('customerModalTitle').textContent = mode === 'edit' ? 'แก้ไขผู้ติดต่อ' : 'เพิ่มผู้ติดต่อ'; $('customerModalCompanyMode').value = mode === 'edit' ? customer?.company || 'new' : 'new'; $('customerModalName').value = mode === 'edit' ? customer?.name || '' : ''; $('customerModalEmail').value = mode === 'edit' ? customer?.email || '' : ''; await fillModalCompany($('customerModalCompanyMode').value); $('customerModal').hidden = false; $('customerModalName').focus(); }
async function saveCustomerFromModal() { const companyId = $('companyPicker').value; const name = $('customerModalName').value.trim(); const company = $('customerModalCompany').value.trim(); const email = $('customerModalEmail').value.trim(); if (!companyId || !company || !name || !email) { $('customerModalStatus').textContent = 'กรุณากรอก Company ลูกค้า ชื่อผู้ติดต่อ และ E-mail'; return; } try { const saved = await window.quotationApp.saveCustomer(companyId, { id: state.editingCustomerId || undefined, name, company, email, address: $('customerModalAddress').value.trim(), taxId: $('customerModalTaxId').value.trim() }); await loadCustomers(companyId, saved.id); closeCustomerModal(); $('companyStatus').textContent = state.customerModalMode === 'edit' ? 'แก้ไขผู้ติดต่อแล้ว' : 'เพิ่มผู้ติดต่อแล้ว'; } catch (error) { $('customerModalStatus').textContent = error.message; } }
function renderLines() {
  state.lines.forEach(line => { line.quantity = Math.max(0, Math.round(Number(line.quantity) || 0)); });
  const locked = Boolean(state.sourceDocumentId && sourceTypeFor($('documentType').value));
  $('lineEditor').innerHTML = state.lines.map((line, index) => `<div class="line-row"><span class="item-number">${index + 1}</span><div><select data-index="${index}" data-key="category" ${locked ? 'disabled' : ''}><option value="goods" ${line.category === 'goods' ? 'selected' : ''}>Goods &amp; Equipment</option><option value="labor" ${line.category === 'labor' ? 'selected' : ''}>Labor &amp; Services</option></select><input data-index="${index}" data-key="description" placeholder="รายละเอียด" value="${escapeHtml(line.description)}" ${locked ? 'readonly' : ''}></div><input data-index="${index}" data-key="quantity" type="number" min="0" step="1" value="${line.quantity}" ${locked ? 'readonly' : ''}><input data-index="${index}" data-key="unitPrice" type="number" min="0" step="0.01" value="${line.unitPrice}" ${locked ? 'readonly' : ''}><output>${money((Number(line.quantity) || 0) * (Number(line.unitPrice) || 0))}</output><button type="button" data-remove="${index}" aria-label="ลบรายการ" ${locked ? 'disabled' : ''}>ลบ</button></div>`).join('');
  $('addLine').disabled = locked;
  renderTotals();
}
function renderHistory() {
  ensureHistoryTotal();
  const header = document.querySelector('.history-table thead tr');
  const sortKeys = ['issue_date', 'type', 'number', 'revision', 'project_name', 'operation_station', 'reference_number', 'customer_name', 'payable'];
  if (header) [...header.children].forEach((cell, index) => { const key = sortKeys[index]; if (!key || cell.dataset.sortReady) return; cell.dataset.sortReady = 'true'; const label = cell.textContent.trim(); cell.innerHTML = `<button type="button" class="history-sort" data-history-sort="${key}" data-history-label="${escapeHtml(label)}">${escapeHtml(label)}</button>`; });
  const groups = [...state.documents.reduce((map, document) => { const items = map.get(document.number) || []; items.push(document); map.set(document.number, items); return map; }, new Map()).values()];
  const sortableGroups = groups.map(documents => ({ documents, latest: documents.slice().sort((first, second) => Number(second.revision) - Number(first.revision))[0] }));
  $('historyTotalAmount').textContent = money(sortableGroups.reduce((total, group) => total + (Number(group.latest.payable) || 0), 0));
  const direction = state.historySort.direction === 'asc' ? 1 : -1;
  sortableGroups.sort((first, second) => { const key = state.historySort.key; const firstValue = key === 'reference_number' ? (first.latest.reference_number || first.latest.quotation_number || first.latest.invoice_reference || '') : first.latest[key]; const secondValue = key === 'reference_number' ? (second.latest.reference_number || second.latest.quotation_number || second.latest.invoice_reference || '') : second.latest[key]; const firstNumber = Number(firstValue); const secondNumber = Number(secondValue); if (Number.isFinite(firstNumber) && Number.isFinite(secondNumber) && key !== 'issue_date') return (firstNumber - secondNumber) * direction; return String(firstValue ?? '').localeCompare(String(secondValue ?? ''), 'th') * direction; });
  const sortedGroups = sortableGroups.map(item => item.documents);
  if (header) header.querySelectorAll('[data-history-sort]').forEach(button => { const active = button.dataset.historySort === state.historySort.key; button.textContent = `${button.dataset.historyLabel} ${active ? (state.historySort.direction === 'desc' ? '▼' : '▲') : '↕'}`; });
  const isEditLocked = document => Boolean(document.edit_locked || (document.type === 'quotation' && document.reference_type === 'invoice') || (document.type === 'invoice' && document.reference_type === 'receipt'));
  const actions = document => { const locked = isEditLocked(document); return `<button type="button" data-open-pdf="${escapeHtml(document.pdf_path)}">PDF</button><button type="button" data-open-email="${escapeHtml(document.id)}"${document.pdf_path ? '' : ' title="ยังไม่มี PDF แต่เปิดเพื่อดูข้อมูลก่อนส่งได้"'}>ส่งอีเมล</button><button type="button" ${locked ? `disabled title="${document.type === 'quotation' ? 'ลบ Invoice ก่อนแก้ไข Quotation' : 'ลบ Receipt ก่อนแก้ไข Invoice'}"` : `data-edit-document="${escapeHtml(document.id)}"`}>แก้ไข</button><button type="button" data-delete-document="${escapeHtml(document.id)}">ลบ</button>`; };
  $('historyRows').innerHTML = sortedGroups.map((documents, groupIndex) => {
    const ordered = documents.slice().sort((first, second) => Number(second.revision) - Number(first.revision));
    const latest = ordered[0];
    const older = ordered.slice(1);
    const group = `revision-${groupIndex}`;
    const toggle = older.length ? `<button type="button" class="revision-toggle" data-toggle-revisions="${group}">ดู Revision (${older.length})</button>` : '';
    const typeBadge = document => `<span class="document-type-badge ${escapeHtml(document.type)}">${escapeHtml(documentTypeLabel(document.type))}</span>`;
    const documentReference = document => { const referenceNumber = document.reference_number || document.quotation_number || document.invoice_reference || ''; const referenceId = document.reference_id || document.quotation_id || ''; const referenceType = document.reference_type || (document.quotation_number ? 'quotation' : document.invoice_reference ? 'invoice' : ''); const referenceLocked = document.reference_edit_locked; return referenceNumber ? `<button type="button" class="reference-button" ${referenceLocked ? 'disabled title="ลบ Invoice ก่อนแก้ไข Quotation"' : referenceId ? `data-edit-document="${escapeHtml(referenceId)}"` : ''}>${escapeHtml(documentTypeLabel(referenceType))} ${escapeHtml(referenceNumber)}</button>` : '-'; };
    const numberLabel = document => `${escapeHtml(documentNumberLabel(document))}${Number(document.discount || 0) > 0 ? '<span class="discount-indicator" title="เอกสารนี้มีส่วนลด" aria-label="เอกสารนี้มีส่วนลด">🏷️</span>' : ''}`;
    const latestRow = `<tr><td>${escapeHtml(latest.issue_date)}</td><td>${typeBadge(latest)}</td><td>${numberLabel(latest)}</td><td>${latest.revision}</td><td>${escapeHtml(latest.project_name || '-')}</td><td>${escapeHtml(latest.operation_station || '-')}</td><td>${documentReference(latest)}</td><td>${escapeHtml(latest.customer_name)}</td><td class="right">${money(latest.payable)}</td><td>${actions(latest)}${toggle}</td></tr>`;
    const olderRows = older.map(document => `<tr class="revision-detail" data-revision-group="${group}" hidden><td>${escapeHtml(document.issue_date)}</td><td>${typeBadge(document)}</td><td>${numberLabel(document)}</td><td>Rev.${document.revision}</td><td>${escapeHtml(document.project_name || '-')}</td><td>${escapeHtml(document.operation_station || '-')}</td><td>${documentReference(document)}</td><td>${escapeHtml(document.customer_name)}</td><td class="right">${money(document.payable)}</td><td>${actions(document)}</td></tr>`).join('');
    return latestRow + olderRows;
  }).join('') || '<tr><td colspan="10">ยังไม่มีเอกสาร</td></tr>';
}
function ensureHistoryTotal() {
  if ($('historyTotalToggle')) return;
  const heading = $('historyView').querySelector('.section-heading');
  const refreshButton = heading.querySelector('#refreshHistory');
  if (refreshButton) refreshButton.insertAdjacentHTML('beforebegin', '<button id="historyTotalToggle" type="button">แสดงยอดรวม</button>');
  else heading.insertAdjacentHTML('beforeend', '<button id="historyTotalToggle" type="button">แสดงยอดรวม</button>');
  heading.insertAdjacentHTML('afterend', '<div class="history-total" id="historyTotal" hidden><span>ยอดรวมตามรายการที่กรอง</span><strong id="historyTotalAmount">0.00</strong></div>');
  $('historyTotalToggle').addEventListener('click', () => { const total = $('historyTotal'); total.hidden = !total.hidden; $('historyTotalToggle').textContent = total.hidden ? 'แสดงยอดรวม' : 'ซ่อนยอดรวม'; });
}
function renderMonitoring() {
  updateMonitoringProjectOptions();
  updateMonitoringSearchOptions();
  updateMonitoringCustomerOptions();
  const labels = { quotation_pending_invoice: 'รอสร้าง Invoice', invoice_pending_receipt: 'รอสร้าง Receipt', receipt_pending_withholding_certificate: 'รอออก 50 ทวิ', completed: 'เสร็จแล้ว' };
  const stageMap = { quotation: 1, invoice: 2, receipt: 3, withholding_certificate: 4 };
  const allProjects = prepareMonitoringPage(state.monitoring, { query: '', status: 'all', sort: 'updated_desc', page: 1, pageSize: Math.max(state.monitoring.length, 1) });
  const page = prepareMonitoringPage(state.monitoring, state.monitoringFilters);
  const grouped = page.projects;
  const pending = allProjects.projects.filter(project => project.status !== 'completed').length;
  $('metricCompanies').textContent = state.companies.length;
  $('metricProjects').textContent = allProjects.total;
  $('metricDocuments').textContent = state.monitoring.length;
  $('metricPending').textContent = pending;
  $('dashboardUpdated').textContent = `อัปเดต ${new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })}`;
  $('monitoringResultCount').textContent = `แสดง ${grouped.length} จาก ${page.total} โปรเจกต์`;
  $('monitoringPageLabel').textContent = `หน้า ${page.page} / ${page.totalPages}`;
  $('monitoringPrevious').disabled = page.page <= 1;
  $('monitoringNext').disabled = page.page >= page.totalPages;
  $('monitoringRows').innerHTML = grouped.map(group => {
    const documents = group.documents;
    const document = documents.slice().sort((first, second) => Number(second.revision) - Number(first.revision))[0];
    const currentStage = stageMap[document.type] || 1;
    const statusClass = document.monitoring_status === 'completed' ? 'is-complete' : 'is-pending';
    const stages = ['quotation', 'invoice', 'receipt', 'withholding_certificate'];
    const stageLabels = { quotation: 'Quotation', invoice: 'Invoice', receipt: 'Receipt', withholding_certificate: '50 ทวิ' };
    const stageCounts = stages.reduce((counts, stage) => { counts[stage] = documents.filter(item => item.type === stage).length; return counts; }, {});
    const latestByType = stages.reduce((map, stage) => {
      const latest = documents.filter(item => item.type === stage).sort((first, second) => Number(second.revision) - Number(first.revision))[0];
      if (latest) map[stage] = latest;
      return map;
    }, {});
    const documentTrail = stages.map((stage, index) => {
      const stageDocument = latestByType[stage];
      const isAvailable = Boolean(stageDocument);
      const isNext = !isAvailable && index === currentStage;
      const stageClass = `${index + 1 <= currentStage ? 'is-done' : ''} ${index + 1 === currentStage ? 'is-current' : ''} ${isAvailable || isNext ? 'is-clickable' : 'is-disabled'}`;
      const stageData = isAvailable ? `data-monitoring-stage="${escapeHtml(stageDocument.id)}"` : isNext ? `data-monitoring-stage="${escapeHtml(document.id)}" data-monitoring-create="true"` : '';
      const stageText = `${stageLabels[stage]} (${stageCounts[stage] || 0})`;
      return `<button type="button" class="trail-step ${stageClass}" ${stageData} aria-label="${escapeHtml(stageText)}${isNext ? ' สร้าง' : isAvailable ? ' เปิดเอกสาร' : ''}" ${isAvailable || isNext ? '' : 'disabled'}><i>${index + 1 <= currentStage ? '✓' : index + 1}</i><span>${stageText}</span></button>`;
    }).join('<span class="document-arrow" aria-hidden="true">→</span>');
    const quotationChoices = documents.filter(item => item.type === 'quotation').sort((first, second) => `${second.issue_date}|${second.updated_at}|${second.revision}`.localeCompare(`${first.issue_date}|${first.updated_at}|${first.revision}`));
    const documentPairs = quotationChoices.map(quotation => {
      const invoice = quotation.linkedInvoice;
      const invoiceAction = invoice ? `<button type="button" class="project-document-link invoice" data-monitoring-stage="${escapeHtml(invoice.id)}">Invoice ${escapeHtml(invoice.number)} Rev.${escapeHtml(invoice.revision)}</button>` : `<button type="button" class="project-document-link pending" data-monitoring-create-document="${escapeHtml(quotation.id)}">รอสร้าง Invoice</button>`;
      const receipt = invoice?.linkedReceipt;
      const receiptAction = invoice ? (receipt ? `<button type="button" class="project-document-link receipt" data-monitoring-stage="${escapeHtml(receipt.id)}">Receipt ${escapeHtml(receipt.number)} Rev.${escapeHtml(receipt.revision)}</button>` : `<button type="button" class="project-document-link pending" data-monitoring-create-document="${escapeHtml(invoice.id)}">รอสร้าง Receipt</button>`) : '';
      return `<div class="project-document-pair"><button type="button" class="project-document-link quotation" data-monitoring-stage="${escapeHtml(quotation.id)}">Quotation ${escapeHtml(quotation.number)} Rev.${escapeHtml(quotation.revision)}</button><span class="document-arrow" aria-hidden="true">→</span>${invoiceAction}${receiptAction ? '<span class="document-arrow" aria-hidden="true">→</span>' + receiptAction : ''}</div>`;
    }).join('');
    const status = document.monitoring_status === 'completed' ? `<span class="project-status ${statusClass}">${escapeHtml(labels[document.monitoring_status] || document.monitoring_status)}</span>` : `<button type="button" class="project-status ${statusClass}" data-monitoring-create-document="${escapeHtml(document.id)}">${escapeHtml(labels[document.monitoring_status] || document.monitoring_status)}</button>`;
    const discountIndicator = Number(document.discount || 0) > 0 ? '<span class="discount-indicator" title="เอกสารนี้มีส่วนลด" aria-label="เอกสารนี้มีส่วนลด">🏷️</span>' : '';
    const quotationTotal = [...documents.filter(item => item.type === 'quotation').reduce((latest, item) => {
      const current = latest.get(item.number);
      if (!current || Number(item.revision) > Number(current.revision)) latest.set(item.number, item);
      return latest;
    }, new Map()).values()].reduce((total, item) => total + (Number(item.payable) || 0), 0);
    return `<article class="project-card ${statusClass}"><div class="project-card-top"><div><span class="company-kicker">${escapeHtml(document.company_name || 'บริษัทผู้ขาย')}</span><h4>${escapeHtml(document.customer_company || document.customer_name || 'ไม่ระบุลูกค้า')}</h4><p>${escapeHtml(document.project_name || 'ไม่ระบุชื่อโปรเจกต์')}</p></div>${status}</div><div class="project-meta"><span><small>เอกสารล่าสุด</small><strong>${escapeHtml(documentTypeLabel(document.type))} ${escapeHtml(documentNumberLabel(document))}${discountIndicator}</strong></span><span><small>ยอดรวม Quotation</small><strong>${money(quotationTotal)}</strong></span><span><small>ยอดชำระ</small><strong>${money(document.payable)}</strong></span></div><div class="document-trail" aria-label="สถานะเอกสาร">${documentTrail}</div>${documentPairs}<div class="project-card-footer"><span>${documents.length} เอกสารในโปรเจกต์นี้</span></div></article>`;
  }).join('') || '<div class="dashboard-empty"><strong>ยังไม่มีโปรเจกต์ที่ต้องติดตาม</strong><span>สร้าง Quotation แรกเพื่อเริ่มดูสถานะงานที่นี่</span></div>';
}
async function loadMonitoring() {
  try {
    const documents = await window.quotationApp.listMonitoring('');
    state.monitoring = await Promise.all(documents.map(async document => {
      if (document.type !== 'quotation') return document;
      const linked = await window.quotationApp.listLinkedDocuments(document.id, 'outgoing');
      const linkedInvoice = linked.find(item => item.type === 'invoice') || null;
      const linkedReceipt = linkedInvoice ? (await window.quotationApp.listLinkedDocuments(linkedInvoice.id, 'outgoing')).find(item => item.type === 'receipt') || null : null;
      return { ...document, linkedInvoice: linkedInvoice ? { ...linkedInvoice, linkedReceipt } : null };
    }));
    renderMonitoring();
    updateProjectSuggestions();
  } catch (error) {
    state.monitoring = [];
    $('monitoringResultCount').textContent = `โหลดข้อมูลไม่สำเร็จ: ${error.message}`;
    $('monitoringRows').innerHTML = '<div class="dashboard-empty"><strong>ไม่สามารถโหลดข้อมูลโปรเจกต์ได้</strong><span>ตรวจสอบตำแหน่งฐานข้อมูลหรือการเชื่อมต่อ Drive แล้วลองรีเฟรชอีกครั้ง</span></div>';
  }
}
function updateMonitoringFilters() { state.monitoringFilters.query = $('monitoringSearch').value; state.monitoringFilters.projectName = $('monitoringProjectSearch')?.value || ''; state.monitoringFilters.customerName = $('monitoringCustomerSearch')?.value || ''; state.monitoringFilters.status = $('monitoringStatus').value; state.monitoringFilters.sort = $('monitoringSort').value; state.monitoringFilters.page = 1; renderMonitoring(); }
function moveMonitoringPage(delta) { const page = prepareMonitoringPage(state.monitoring, state.monitoringFilters); state.monitoringFilters.page = Math.min(Math.max(1, page.page + delta), page.totalPages); renderMonitoring(); }
async function loadCompanies() { state.companies = await window.quotationApp.listCompanies(); renderCompanies(); updateSellerFields(); await loadReports(); }
let databaseInfo = null;
function ensureDatabaseSettings() {
  if ($('databaseSettings')) return;
  document.querySelector('#themeToggle').insertAdjacentHTML('beforebegin', '<button id="databaseSettingsToggle" class="database-settings-toggle" type="button" aria-label="ตั้งค่าระบบ" title="ตั้งค่าระบบ">⚙</button>');
  document.body.insertAdjacentHTML('beforeend', '<div class="modal database-settings-modal" id="databaseSettings" hidden><div class="modal-backdrop" data-close-database-settings></div><section class="modal-panel" role="dialog" aria-modal="true" aria-labelledby="databaseSettingsTitle"><div class="modal-header"><div><span class="eyebrow">SYSTEM SETTINGS</span><h3 id="databaseSettingsTitle">ตั้งค่าระบบ</h3></div><button id="closeDatabaseSettings" class="modal-close" type="button" aria-label="ปิด">×</button></div><p class="modal-help">จัดการตำแหน่งฐานข้อมูลและการส่งอีเมลของแอป</p><div class="database-settings-content"><p id="databaseLocationStatus">กำลังตรวจสอบฐานข้อมูล...</p><code id="databaseLocationPath"></code><div class="database-settings-actions"><button id="chooseDatabaseLocation" type="button">เลือกโฟลเดอร์</button><button id="openDatabaseLocation" class="button-secondary" type="button">เปิดโฟลเดอร์</button></div></div></section></div>');
  $('openDatabaseLocation').remove();
}
function renderDatabaseInfo(info) {
  databaseInfo = info;
  $('databaseLocationPath').textContent = info.directory;
  $('databaseLocationStatus').textContent = info.exists ? `${info.copiedCurrentDatabase ? 'คัดลอกฐานข้อมูลปัจจุบันมาไว้ที่นี่แล้ว · ' : ''}พบฐานข้อมูลพร้อมใช้งาน · บริษัท ${info.companies} · เอกสาร ${info.documents}` : 'ยังไม่มีฐานข้อมูล จะสร้างใหม่เมื่อเปิดแอปอีกครั้ง';
}
async function loadDatabaseInfo() { renderDatabaseInfo(await window.quotationApp.getDatabaseInfo()); }
async function chooseDatabaseLocation() {
  renderDatabaseInfo(selected);
  const restart = confirm(selected.exists ? 'พบฐานข้อมูลเดิมในโฟลเดอร์นี้ ต้องการใช้ฐานข้อมูลนี้และรีสตาร์ตแอปหรือไม่' : 'โฟลเดอร์นี้ยังไม่มีฐานข้อมูล ต้องการสร้างฐานข้อมูลใหม่และรีสตาร์ตแอปหรือไม่');
  if (restart) await window.quotationApp.restartApp();
}
async function loadCustomerCompanies() { const selected = $('historyCompanyPicker').value; const companies = await window.quotationApp.listCustomerCompanies(); $('historyCompanyPicker').innerHTML = '<option value="">เลือกบริษัทลูกค้าก่อน</option>' + companies.map(company => `<option value="${escapeHtml(company)}">${escapeHtml(company)}</option>`).join(''); $('historyCompanyPicker').value = companies.includes(selected) ? selected : (companies[0] || ''); }
function ensureHistoryProjectFilter() {
  if ($('historyProjectPicker')) return;
  $('historyCustomerFilter').closest('label').insertAdjacentHTML('beforebegin', '<label>ค้นหา Project<input id="historyProjectPicker" list="historyProjectOptions" placeholder="พิมพ์หรือเลือก Project" disabled><datalist id="historyProjectOptions"></datalist></label>');
  $('historyProjectPicker').addEventListener('change', loadDocuments);
  $('historyProjectPicker').addEventListener('input', loadDocuments);
}
function renderHistoryProjectOptions(documents) {
  const picker = $('historyProjectPicker');
  const projects = [...new Set(documents.map(document => String(document.project_name || '').trim()).filter(Boolean))].sort((first, second) => first.localeCompare(second, 'th'));
  $('historyProjectOptions').innerHTML = projects.map(project => `<option value="${escapeHtml(project)}"></option>`).join('');
  picker.disabled = !$('historyCompanyPicker').value || !projects.length;
}
function renderHistoryCustomerOptions(documents) {
  const customers = [...new Set(documents.map(document => String(document.customer_name || '').trim()).filter(Boolean))].sort((first, second) => first.localeCompare(second, 'th'));
  $('historyCustomerOptions').innerHTML = customers.map(customer => `<option value="${escapeHtml(customer)}"></option>`).join('');
}
async function loadDocuments() {
  ensureHistoryTotal();
  ensureHistoryProjectFilter();
  $('historyTotal').hidden = true;
  $('historyTotalToggle').textContent = 'แสดงยอดรวม';
  const customerCompany = $('historyCompanyPicker').value;
  const hasCompany = Boolean(customerCompany);
  $('historyTypePicker').disabled = !hasCompany;
  $('historyNumberFilter').disabled = !hasCompany;
  $('historyCustomerFilter').disabled = !hasCompany;
  $('historyProjectPicker').disabled = !hasCompany;
  state.documents = hasCompany ? await window.quotationApp.listDocuments({ customerCompany, type: $('historyTypePicker').value, number: $('historyNumberFilter').value, customer: $('historyCustomerFilter').value }) : [];
  if (state.documents.length) {
    state.documents = await Promise.all(state.documents.map(async document => {
      if (document.reference_number || document.quotation_number || document.invoice_reference) return document;
      const fullDocument = await window.quotationApp.getDocument(document.id);
      const source = fullDocument?.linkedDocuments?.find(item => item.type === 'quotation' || item.type === 'invoice');
      return source ? { ...document, reference_number: source.number, reference_id: source.id, reference_type: source.type } : document;
    }));
  }
  renderHistoryProjectOptions(state.documents);
  renderHistoryCustomerOptions(state.documents);
  const projectQuery = $('historyProjectPicker').value.trim().toLocaleLowerCase();
  if (projectQuery) state.documents = state.documents.filter(document => String(document.project_name || '').trim().toLocaleLowerCase().includes(projectQuery));
  renderHistory();
}
function reportMoney(value) { return money(value); }
function ensureTaxView() {
  if ($('taxView')) return;
  $('refreshReports')?.remove();
  const reportTaxPanel = $('withholdingRows')?.closest('.report-panel');
  if (reportTaxPanel) { reportTaxPanel.hidden = true; reportTaxPanel.parentElement.classList.add('finance-only-layout'); }
  $('reportsView').insertAdjacentHTML('afterend', '<section id="taxView" class="view" hidden><div class="section-heading"><div><span class="eyebrow">PERSONAL INCOME TAX</span><h2>รายงานภาษี 50 ทวิ</h2><p>สรุปเงินได้ที่บริษัทหัก ณ ที่จ่าย 3% จากคุณ เพื่อเตรียมยื่นภาษีบุคคลธรรมดา</p></div></div><div class="report-filters"><label>บริษัทผู้ขาย<select id="taxCompanyPicker"></select></label><label>ปีภาษี<input id="taxYear" type="number" min="2000" step="1"></label><label>เลือก Project<select id="taxProjectPicker"><option value="">รวมทุก Project</option></select></label></div><div class="report-metrics"><article><span>เงินได้รวมตาม 50 ทวิ</span><strong id="taxIncome">0.00</strong></article><article><span>ภาษีหัก ณ ที่จ่าย 3%</span><strong id="taxWithholding">0.00</strong></article><article><span>เงินรับสุทธิ</span><strong id="taxNetReceived">0.00</strong></article><article><span>จำนวนเอกสาร</span><strong id="taxCount">0</strong></article></div><section class="report-panel"><h3>รายการ 50 ทวิ</h3><div class="history-table-wrap"><table class="history-table"><thead><tr><th>วันที่</th><th>เลขที่</th><th>ผู้จ่ายเงิน</th><th>Project</th><th>เงินได้ก่อนหัก</th><th>หัก 3%</th><th>รับสุทธิ</th></tr></thead><tbody id="taxRows"></tbody></table></div></section></section>');
  $('taxYear').value = new Date().getFullYear();
  $('taxCompanyPicker').innerHTML = state.companies.map(company => `<option value="${escapeHtml(company.id)}">${escapeHtml(company.name)}</option>`).join('') || '<option value="">เพิ่มบริษัทก่อน</option>';
  $('taxCompanyPicker').addEventListener('change', loadTaxReport); $('taxYear').addEventListener('change', loadTaxReport); $('taxProjectPicker').addEventListener('change', loadTaxReport);
}
function ensureExpenseModal() {
  if ($('expenseModal')) return;
  const form = $('expenseForm'); if (!form) return; form.hidden = false;
  const expensePanel = form.closest('.report-panel'); const expenseTable = $('expenseRows')?.closest('.history-table-wrap'); const addButton = $('addExpense');
  document.body.insertAdjacentHTML('beforeend', '<div id="expenseModal" class="modal expense-modal" hidden><div class="modal-backdrop" data-close-expense-modal></div><section class="modal-panel expense-modal-panel" role="dialog" aria-modal="true" aria-labelledby="expenseModalTitle"><div class="modal-header"><div><span class="eyebrow">PROJECT EXPENSE</span><h3 id="expenseModalTitle">เพิ่มรายจ่าย</h3></div><button id="closeExpenseModal" class="modal-close" type="button" aria-label="ปิด">×</button></div><p class="modal-help">เลือก Project ก่อน แล้วกรอกรายจ่ายของ Project นั้น</p><div id="expenseModalContent"></div></section></div>');
  $('expenseModalContent').appendChild(form);
  if (expenseTable) { $('expenseModalContent').insertAdjacentHTML('beforeend', '<h4 class="expense-list-title">รายการรายจ่ายของ Project</h4>'); $('expenseModalContent').appendChild(expenseTable); }
  if (expensePanel) expensePanel.parentElement.hidden = true;
  if (addButton) { addButton.classList.add('top-expense-button'); addButton.type = 'button'; $('reportsView').querySelector('.section-heading').appendChild(addButton); }
  $('expenseProjectPicker')?.remove();
  form.insertAdjacentHTML('afterbegin', '<label>เลือก Project<select id="expenseProjectPicker"></select></label>');
  $('closeExpenseModal').addEventListener('click', () => toggleExpenseForm(false)); $('expenseModal').addEventListener('click', event => { if (event.target.dataset.closeExpenseModal !== undefined) toggleExpenseForm(false); });
}
const expenseCategoryLabel = category => ({ labor: 'ค่าแรง', materials: 'ค่าวัสดุ/อุปกรณ์', transport: 'ค่าขนส่ง', other: 'ค่าใช้จ่ายอื่น ๆ' }[category] || category);
async function loadTaxReport() {
  ensureTaxView(); const companyId = $('taxCompanyPicker').value; const year = Number($('taxYear').value) || new Date().getFullYear(); const projects = companyId ? await window.quotationApp.listProjects(companyId) : []; const selected = $('taxProjectPicker').value;
  $('taxProjectPicker').innerHTML = '<option value="">รวมทุก Project</option>' + projects.map(project => `<option value="${escapeHtml(project.id)}">${escapeHtml(project.name)}</option>`).join(''); $('taxProjectPicker').value = projects.some(project => project.id === selected) ? selected : '';
  const report = await window.quotationApp.getWithholdingReport({ companyId, year }); const rows = $('taxProjectPicker').value ? report.rows.filter(row => row.projectId === $('taxProjectPicker').value) : report.rows; const totals = rows.reduce((sum, row) => ({ income: sum.income + row.income, withholdingTax: sum.withholdingTax + row.withholdingTax, netReceived: sum.netReceived + row.netReceived }), { income: 0, withholdingTax: 0, netReceived: 0 });
  $('taxIncome').textContent = reportMoney(totals.income); $('taxWithholding').textContent = reportMoney(totals.withholdingTax); $('taxNetReceived').textContent = reportMoney(totals.netReceived); $('taxCount').textContent = rows.length; $('taxRows').innerHTML = rows.map(row => `<tr><td>${escapeHtml(row.date)}</td><td>${escapeHtml(row.number)}</td><td>${escapeHtml(row.companyName || '-')}</td><td>${escapeHtml(row.projectName)}</td><td class="right">${reportMoney(row.income)}</td><td class="right">${reportMoney(row.withholdingTax)}</td><td class="right">${reportMoney(row.netReceived)}</td></tr>`).join('') || '<tr><td colspan="7">ยังไม่มีเอกสาร 50 ทวิในปีนี้</td></tr>';
}
let editingExpenseId = '';
function renderReports(report, withholding, expenses) {
  const selectedProject = $('reportProjectPicker').value;
  const rows = selectedProject ? report.rows.filter(row => row.projectId === selectedProject) : report.rows;
  const totals = rows.reduce((sum, row) => ({ income: sum.income + row.total.income, expense: sum.expense + row.total.expense, net: sum.net + row.total.net }), { income: 0, expense: 0, net: 0 });
  const taxRows = selectedProject ? withholding.rows.filter(row => row.projectId === selectedProject) : withholding.rows;
  const taxTotals = taxRows.reduce((sum, row) => ({ income: sum.income + row.income, withholdingTax: sum.withholdingTax + row.withholdingTax }), { income: 0, withholdingTax: 0 });
  $('reportIncome').textContent = reportMoney(taxTotals.income);
  $('reportWithholding').textContent = reportMoney(taxTotals.withholdingTax);
  $('reportExpense').textContent = reportMoney(totals.expense);
  $('reportNet').textContent = reportMoney(totals.net);
  $('addExpense').disabled = false;
  const visibleExpenses = selectedProject ? expenses.filter(expense => expense.project_id === selectedProject) : expenses;
  window.currentReportExpenses = expenses;
  const expenseHeader = $('expenseRows').closest('table').querySelector('tr'); if (expenseHeader && !expenseHeader.querySelector('[data-expense-action]')) expenseHeader.insertAdjacentHTML('beforeend', '<th data-expense-action>การทำงาน</th>');
  $('expenseRows').innerHTML = visibleExpenses.map(expense => `<tr><td>${escapeHtml(expense.expense_date)}</td><td>${escapeHtml(expenseCategoryLabel(expense.category))}</td><td>${escapeHtml(expense.description)}</td><td>${escapeHtml(expense.vendor_name || '-')}</td><td class="right">${reportMoney(expense.amount)}</td><td><button type="button" data-edit-expense="${escapeHtml(expense.id)}">แก้ไข</button></td></tr>`).join('') || '<tr><td colspan="6">ยังไม่มีรายจ่าย</td></tr>';
  $('withholdingRows').innerHTML = taxRows.map(row => `<tr><td>${escapeHtml(row.date)}</td><td>${escapeHtml(row.number)}</td><td>${escapeHtml(row.companyName || '-')}</td><td>${escapeHtml(row.projectName)}</td><td class="right">${reportMoney(row.income)}</td><td class="right">${reportMoney(row.withholdingTax)}</td></tr>`).join('') || '<tr><td colspan="6">ยังไม่มีเอกสาร 50 ทวิในปีนี้</td></tr>';
  const monthly = rows.reduce((months, row) => { row.months.forEach(month => { months[month.month - 1].income += month.income; months[month.month - 1].expense += month.expense; }); return months; }, Array.from({ length: 12 }, (_value, index) => ({ month: index + 1, income: 0, expense: 0 })));
  const monthLabels = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  const maximum = Math.max(1, ...monthly.flatMap(month => [month.income, month.expense, Math.max(month.income - month.expense, 0)]));
  $('monthlyReportChart').innerHTML = monthly.map((month, index) => { const net = month.income - month.expense; const bar = (value, className) => `<span class="chart-bar ${className}" style="height:${Math.max(value, 0) / maximum * 100}%" title="${escapeHtml(monthLabels[index])}: ${reportMoney(value)} บาท"></span>`; return `<div class="chart-column"><div class="chart-values"><strong>${reportMoney(net)}</strong><span>${reportMoney(month.income)}</span><span>${reportMoney(month.expense)}</span></div><div class="chart-bars">${bar(month.income, 'income-bar')}${bar(month.expense, 'expense-bar')}${bar(net, 'net-bar')}</div><small>${monthLabels[index]}</small></div>`; }).join('');
}
async function loadReports() {
  const companyId = $('reportCompanyPicker').value;
  const year = Number($('reportYear').value) || new Date().getFullYear();
  state.projects = companyId ? await window.quotationApp.listProjects(companyId) : [];
  const selected = $('reportProjectPicker').value;
  $('reportProjectPicker').innerHTML = '<option value="">รวมทุก Project</option>' + state.projects.map(project => `<option value="${escapeHtml(project.id)}">${escapeHtml(project.name)}</option>`).join('');
  $('reportProjectPicker').value = state.projects.some(project => project.id === selected) ? selected : '';
  const [report, withholding, expenses] = await Promise.all([
    window.quotationApp.getProjectFinancialReport({ companyId, year }),
    window.quotationApp.getWithholdingReport({ companyId, year }),
    window.quotationApp.listExpenses({ companyId, year, projectId: $('reportProjectPicker').value || undefined })
  ]);
  renderReports(report, withholding, expenses);
}
function clearExpenseForm() { editingExpenseId = ''; $('expenseModalTitle').textContent = 'เพิ่มรายจ่าย'; ['expenseDate', 'expenseDescription', 'expenseVendor', 'expenseAmount', 'expenseNotes'].forEach(id => { $(id).value = ''; }); $('expenseCategory').value = 'labor'; }
async function saveExpenseFromForm() {
  const companyId = $('reportCompanyPicker').value; const projectId = $('expenseProjectPicker').value;
  if (!projectId) { showToast('กรุณาเลือก Project ก่อนบันทึกรายจ่าย'); return; }
  const expenseDate = $('expenseDate').value;
  const description = $('expenseDescription').value.trim();
  const amount = Number($('expenseAmount').value);
  if (!expenseDate || !description || !Number.isFinite(amount) || amount <= 0) { showToast('กรุณากรอกวันที่ รายละเอียด และจำนวนเงินให้ถูกต้อง'); return; }
  try {
    await window.quotationApp.saveExpense({ id: editingExpenseId || undefined, companyId, projectId, expenseDate, category: $('expenseCategory').value, description, vendorName: $('expenseVendor').value.trim(), amount, notes: $('expenseNotes').value.trim() });
    clearExpenseForm(); toggleExpenseForm(false); showToast('บันทึกรายจ่ายแล้ว'); await loadReports();
  } catch (error) { showToast(error.message); }
}
ensureTaxView();
ensureExpenseModal();
ensureDatabaseSettings();
loadDatabaseInfo();
$('databaseSettingsToggle').addEventListener('click', () => { $('databaseSettings').hidden = false; });
$('closeDatabaseSettings').addEventListener('click', () => { $('databaseSettings').hidden = true; });
$('databaseSettings').addEventListener('click', event => { if (event.target.dataset.closeDatabaseSettings !== undefined) $('databaseSettings').hidden = true; });
$('chooseDatabaseLocation').addEventListener('click', chooseDatabaseLocation);
['refreshMonitoring', 'refreshHistory', 'refreshReports'].forEach(id => $(id)?.remove());
document.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', () => { if (button.dataset.view === 'document') { clearDocumentForm(); state.customers = []; state.selectedDocumentCustomerCompany = ''; $('companyPicker').value = ''; $('documentCustomerCompanyPicker').innerHTML = '<option value="">เลือกบริษัทลูกค้าก่อน</option>'; $('customerPicker').innerHTML = '<option value="">เลือกผู้ติดต่อ</option>'; $('sellerPhone').value = ''; $('issuedBy').value = ''; } showView(button.dataset.view); if (button.dataset.view === 'history') loadDocuments(); if (button.dataset.view === 'dashboard') loadMonitoring(); if (button.dataset.view === 'reports') loadReports(); if (button.dataset.view === 'tax') loadTaxReport(); }));
$('companyRows').addEventListener('click', async event => { const id = event.target.dataset.deactivateCompany; if (!id) return; if (!confirm('ต้องการปิดใช้งานบริษัทนี้หรือไม่ ข้อมูลเดิมจะยังคงอยู่')) return; await window.quotationApp.deactivateCompany(id); await loadCompanies(); $('companyStatus').textContent = 'ปิดใช้งานบริษัทแล้ว ข้อมูลเดิมยังคงอยู่'; });
$('companyRows').addEventListener('click', async event => { const id = event.target.dataset.editCompany; if (!id) return; const company = state.companies.find(item => item.id === id); if (!company) return; ensureBankFields(); state.editingCompanyId = company.id; state.logoPath = company.logo_path || ''; state.signaturePath = company.signature_path || ''; $('companyPicker').value = company.id; $('companyName').value = company.name || ''; $('sellerName').value = company.seller_name || ''; $('taxId').value = company.tax_id || ''; $('phone').value = company.phone || ''; $('email').value = company.email || ''; $('address').value = company.address || ''; $('taxAddress').value = company.tax_address || company.address || ''; $('bankName').value = company.bank_name || ''; $('bankBranch').value = company.bank_branch || ''; $('bankAccountName').value = company.bank_account_name || ''; $('bankAccountNumber').value = company.bank_account_number || ''; $('defaultCustomerName').value = company.customer_name || ''; $('defaultCustomerCompany').value = company.customer_company || ''; $('defaultCustomerEmail').value = company.customer_email || ''; $('defaultCustomerAddress').value = company.customer_address || ''; $('defaultCustomerTaxId').value = company.customer_tax_id || ''; setLogoPreview(await window.quotationApp.readLogo(company.logo_path)); setSignaturePreview(await window.quotationApp.readLogo(company.signature_path)); loadCustomers(company.id); showView('company'); });
$('lineEditor').addEventListener('input', event => { const index = event.target.dataset.index; const key = event.target.dataset.key; if (index !== undefined && key) { state.lines[index][key] = key === 'description' || key === 'category' ? event.target.value : Number(event.target.value); const row = event.target.closest('.line-row'); const total = row?.querySelector('output'); if (total) total.textContent = money((Number(state.lines[index].quantity) || 0) * (Number(state.lines[index].unitPrice) || 0)); renderTotals(); } });
$('lineEditor').addEventListener('click', event => { const index = event.target.dataset.remove; if (index !== undefined && state.lines.length > 1) { state.lines.splice(Number(index), 1); renderLines(); } });
 $('addLine').addEventListener('click', () => { const lastCategory = state.lines.at(-1)?.category || 'goods'; state.lines.push({ category: lastCategory, description: '', quantity: 1, unitPrice: 0 }); renderLines(); });
$('lineEditor').addEventListener('input', event => { if (event.target.dataset.key !== 'quantity') return; const value = Math.max(0, Math.round(Number(event.target.value) || 0)); event.target.value = value; });
$('lineEditor').addEventListener('change', event => {
  if (event.target.dataset.key !== 'quantity') return;
  const index = Number(event.target.dataset.index);
  const value = Math.max(0, Math.round(Number(event.target.value) || 0));
  event.target.value = value;
  state.lines[index].quantity = value;
  const row = event.target.closest('.line-row');
  const total = row?.querySelector('output');
  if (total) total.textContent = money(value * (Number(state.lines[index].unitPrice) || 0));
  renderTotals();
});
$('discountType').addEventListener('change', renderTotals);
$('discountValue').addEventListener('input', renderTotals);
$('companyPicker').addEventListener('change', updateSellerFields);
ensureProjectField();
$('documentType').addEventListener('change', () => { state.sourceDocumentId = ''; if ($('sourceDocumentPicker')) $('sourceDocumentPicker').value = ''; ensureDocumentTypeOptions(); updateWithholdingFields(); updatePaymentFields(); updateSourceLocks(); loadSourceDocuments(); });
document.addEventListener('click', async event => { if (event.target.id !== 'chooseAttachment') return; const file = await window.quotationApp.chooseAttachment(); if (!file) return; state.attachmentPath = file.path; state.attachmentName = file.name; $('attachmentName').textContent = file.name; });
$('customerPicker').addEventListener('change', () => { fillCustomer(state.customers.find(customer => customer.id === $('customerPicker').value)); updateProjectSuggestions(); });
ensureCustomerModal();
ensureEmailModal();
ensureGmailSettings();
ensureSignatureField();
$('companyCustomerPicker').addEventListener('change', () => { state.selectedCustomerCompany = $('companyCustomerPicker').value; renderCustomers(); });
 $('documentCustomerCompanyPicker').addEventListener('change', () => { state.selectedDocumentCustomerCompany = $('documentCustomerCompanyPicker').value; renderDocumentCustomerPicker('', false); });
  $('customerRows').addEventListener('click', async event => { const deleteId = event.target.dataset.deleteCustomer; if (deleteId) { const customer = state.customers.find(item => item.id === deleteId); if (!customer || !confirm(`ต้องการลบผู้ติดต่อ ${customer.name} หรือไม่`)) return; await window.quotationApp.deleteCustomer(deleteId); await loadCustomers($('companyPicker').value); showToast('ลบผู้ติดต่อแล้ว'); return; } const customer = state.customers.find(item => item.id === event.target.dataset.editCustomer); if (customer) openCustomerModal('edit', customer); });
$('newCustomer').textContent = '+ เพิ่มผู้ติดต่อ';
$('newCustomer').addEventListener('click', () => openCustomerModal('new'));
$('saveCustomer').addEventListener('click', saveCustomerFromModal);
$('customerModalCompanyMode').addEventListener('change', async () => { await fillModalCompany($('customerModalCompanyMode').value); if (state.customerModalMode !== 'edit') { $('customerModalName').value = ''; $('customerModalEmail').value = ''; } });
['closeCustomerModal', 'cancelCustomerModal'].forEach(id => $(id).addEventListener('click', closeCustomerModal));
$('customerModal').addEventListener('click', event => { if (event.target.dataset.closeCustomerModal !== undefined) closeCustomerModal(); });
$('confirmCustomerModal').addEventListener('click', saveCustomerFromModal);
$('logoPreview').addEventListener('click', openLogoViewer);
$('closeLogoViewer').addEventListener('click', closeLogoViewer);
$('logoViewer').addEventListener('click', event => { if (event.target.dataset.closeLogoViewer !== undefined) closeLogoViewer(); });
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  if (!$('logoViewer').hidden) { closeLogoViewer(); return; }
  const openModals = [...document.querySelectorAll('.modal:not([hidden])')];
  const modal = openModals[openModals.length - 1];
  if (!modal) return;
  const closeButton = modal.querySelector('.modal-close');
  if (closeButton) { closeButton.click(); return; }
  if (modal.id === 'expenseModal') { toggleExpenseForm(false); return; }
  modal.hidden = true;
});
$('chooseLogo').addEventListener('click', async () => { const logo = await window.quotationApp.chooseLogo(); if (logo) { state.logoPath = logo.path; setLogoPreview(logo.dataUri); } });
$('signaturePreview').addEventListener('click', () => openImageViewer(state.signatureDataUri));
$('chooseSignature').addEventListener('click', async () => { const signature = await window.quotationApp.chooseSignature(); if (signature) { state.signaturePath = signature.path; setSignaturePreview(signature.dataUri); } });
$('saveGmailSettings').addEventListener('click', saveGmailSettings);
$('historyRows').addEventListener('click', async event => {
  const toggleGroup = event.target.dataset.toggleRevisions;
  if (toggleGroup) { document.querySelectorAll(`[data-revision-group="${toggleGroup}"]`).forEach(row => { row.hidden = !row.hidden; }); event.target.textContent = event.target.textContent.startsWith('ดู') ? 'ซ่อน Revision' : `ดู Revision (${document.querySelectorAll(`[data-revision-group="${toggleGroup}"]`).length})`; return; }
  const deleteId = event.target.dataset.deleteDocument;
  if (deleteId) { if (!confirm('ต้องการลบ Revision นี้หรือไม่ ข้อมูล Revision และรายการสินค้าของ Revision นี้จะถูกลบ โดย Revision อื่นยังคงอยู่')) return; await window.quotationApp.deleteDocument(deleteId); await loadDocuments(); return; }
  const emailId = event.target.closest('[data-open-email]')?.dataset.openEmail;
  if (emailId) { await openEmailModal(emailId); return; }
  const pdfPath = event.target.dataset.openPdf;
  if (pdfPath) await window.quotationApp.openPdf(pdfPath);
  const id = event.target.dataset.editDocument;
  if (id) {
    const document = await window.quotationApp.getDocument(id);
    if (!document) return;
    state.editingId = document.id;
    state.editingIssueDate = document.issue_date;
    $('documentType').value = document.type;
    setIssueDateConstraints(document.issue_date);
    $('issueDate').value = '';
    $('projectName').value = document.project_name || '';
    $('operationStation').value = document.operation_station || '';
    $('companyPicker').value = document.company_id;
    await loadCustomers(document.company_id);
    state.selectedDocumentCustomerCompany = document.customer_company || '';
    renderCustomers();
    const selectedCustomer = state.customers.find(customer => customer.name === document.customer_name && customer.company === document.customer_company);
    renderDocumentCustomerPicker(selectedCustomer?.id || '', false);
    $('customerName').value = document.customer_name;
    $('customerCompany').value = document.customer_company || '';
    $('customerEmail').value = document.customer_email || '';
    $('customerTaxId').value = document.customer_tax_id || '';
    $('customerAddress').value = document.customer_address || '';
    $('validityDate').value = document.validity_date || '';
    $('issuedBy').value = document.issued_by || '';
    const storedDiscountType = document.discount_type || 'fixed';
    const storedDiscountValue = Number(document.discount_value) || 0;
    const storedSubtotal = Number(document.subtotal) || 0;
    $('discountType').value = 'percent';
    $('discountValue').value = storedDiscountType === 'percent'
      ? storedDiscountValue
      : storedSubtotal > 0 ? Math.round(((Number(document.discount) || 0) / storedSubtotal) * 10000) / 100 : 0;
    $('notes').value = document.notes || ''; ensureWithholdingFields(); ensurePaymentFields(); $('paymentDate').value = document.payment_date || ''; $('paymentMethod').value = document.payment_method || ''; $('paymentStatus').value = document.payment_status || ''; $('paymentAmount').value = document.payment_amount || ''; $('invoiceReference').value = document.invoice_reference || ''; $('chequeNumber').value = document.cheque_number || ''; $('chequeBank').value = document.cheque_bank || ''; $('chequeDate').value = document.cheque_date || ''; state.attachmentPath = document.attachment_path || ''; state.attachmentName = document.attachment_name || ''; $('attachmentName').textContent = state.attachmentName || 'ยังไม่ได้แนบไฟล์';
    state.lines = document.lines.map(line => ({ category: line.category, description: line.description, quantity: line.quantity, unitPrice: line.unit_price }));
    $('saveDocument').textContent = `บันทึก Revision ${Number(document.revision) + 1}`;
    showView('document'); updateWithholdingFields(); updatePaymentFields(); updateSourceLocks();
    loadRelatedDocuments(document.id);
    renderLines();
  }
});
$('historyView').addEventListener('click', event => { const sortButton = event.target.closest('[data-history-sort]'); if (!sortButton) return; const key = sortButton.dataset.historySort; if (state.historySort.key === key) state.historySort.direction = state.historySort.direction === 'desc' ? 'asc' : 'desc'; else { state.historySort.key = key; state.historySort.direction = 'desc'; } renderHistory(); });
$('closeEmailModal').addEventListener('click', closeEmailModal);
$('cancelEmailModal').addEventListener('click', closeEmailModal);
$('emailModal').addEventListener('click', event => { if (event.target.dataset.closeEmailModal !== undefined) closeEmailModal(); });
$('documentView').addEventListener('click', event => { const pdfPath = event.target.dataset.relatedPdf; const attachmentPath = event.target.dataset.relatedAttachment; if (pdfPath) window.quotationApp.openPdf(pdfPath); if (attachmentPath) window.quotationApp.openAttachment(attachmentPath); });
$('saveCompany').addEventListener('click', async () => { const company = { id: state.editingCompanyId || undefined, name: $('companyName').value.trim(), sellerName: $('sellerName').value.trim(), taxId: $('taxId').value.trim(), phone: $('phone').value.trim(), email: $('email').value.trim(), address: $('address').value.trim(), taxAddress: $('taxAddress').value.trim(), bankName: $('bankName').value.trim(), bankBranch: $('bankBranch').value.trim(), bankAccountName: $('bankAccountName').value.trim(), bankAccountNumber: $('bankAccountNumber').value.trim(), logoPath: state.logoPath, signaturePath: state.signaturePath, customerName: $('defaultCustomerName').value.trim(), customerCompany: $('defaultCustomerCompany').value.trim(), customerEmail: $('defaultCustomerEmail').value.trim(), customerAddress: $('defaultCustomerAddress').value.trim(), customerTaxId: $('defaultCustomerTaxId').value.trim() }; try { const saved = await window.quotationApp.saveCompany(company); state.companies = [...state.companies.filter(item => item.id !== saved.id), saved]; renderCompanies(); $('companyPicker').value = saved.id; fillCustomerDefaults(); clearCompanyForm(); $('companyStatus').textContent = ''; showToast('บันทึกบริษัทเรียบร้อยแล้ว'); } catch (error) { $('companyStatus').textContent = error.message; } });
$('saveDocument').addEventListener('click', async () => {
  if (isSavingDocument) return;
  isSavingDocument = true;
  $('saveDocument').disabled = true;
  try {
    await sourceSelectionPromise;
    const selectedIssueDate = $('issueDate').value;
    if (!selectedIssueDate) throw new Error('กรุณาเลือก Issued Date ก่อนบันทึก');
    if (selectedIssueDate > todayIsoDate()) throw new Error('ห้ามเลือกวันที่เกินวันปัจจุบัน');
    if (state.editingIssueDate && selectedIssueDate < state.editingIssueDate) throw new Error('Revision ห้ามเลือกวันที่ย้อนหลังจากเอกสารเดิม');
    const selectedSourceId = $('sourceDocumentPicker')?.value || '';
    if (selectedSourceId && selectedSourceId !== state.sourceDocumentId) {
      sourceSelectionPromise = fillFromSource(selectedSourceId);
      await sourceSelectionPromise;
    }
    const input = { id: state.editingId || undefined, companyId: $('companyPicker').value, type: $('documentType').value, issueDate: selectedIssueDate, projectName: $('projectName').value.trim(), operationStation: $('operationStation').value.trim(), customerName: $('customerName').value.trim(), customerCompany: $('customerCompany').value.trim(), customerEmail: $('customerEmail').value.trim(), customerTaxId: $('customerTaxId').value.trim(), customerAddress: $('customerAddress').value.trim(), validityDate: normalizeValidityDate($('validityDate').value), issuedBy: $('issuedBy').value.trim(), discountType: $('discountType').value, discountValue: Number($('discountValue').value) || 0, notes: $('notes').value.trim(), paymentDate: $('paymentDate')?.value || '', paymentMethod: $('paymentMethod')?.value || '', paymentStatus: $('paymentStatus')?.value || '', paymentAmount: Number($('paymentAmount')?.value) || 0, invoiceReference: $('invoiceReference')?.value || '', chequeNumber: $('chequeNumber')?.value || '', chequeBank: $('chequeBank')?.value || '', chequeDate: $('chequeDate')?.value || '', lines: state.lines };
    if (!state.editingId && sourceTypeFor(input.type) && !state.sourceDocumentId) throw new Error('กรุณาเลือกเอกสารต้นทางก่อนบันทึก');
    if (input.type === 'receipt') { if (!input.paymentDate || !input.paymentMethod || !input.paymentStatus || !input.invoiceReference) throw new Error('กรุณากรอกข้อมูลการรับเงินให้ครบ'); if (input.paymentStatus !== 'unpaid' && input.paymentAmount <= 0) throw new Error('กรุณากรอกยอดรับเงินจริง'); if (input.paymentStatus === 'paid' && input.paymentAmount > calculatePreview().payable) throw new Error('ยอดรับเงินจริงเกินยอดที่ต้องชำระ'); if (input.paymentMethod === 'cheque' && (!input.chequeNumber || !input.chequeBank || !input.chequeDate)) throw new Error('กรุณากรอกข้อมูลเช็คให้ครบ'); }
    let result;
    if (input.type === 'withholding_certificate' && state.sourceDocumentId && !state.editingId) {
      if (!state.attachmentPath) throw new Error('กรุณาแนบไฟล์ 50 ทวิจากลูกค้า');
      result = await window.quotationApp.createAttachmentFrom({ sourceId: state.sourceDocumentId, filePath: state.attachmentPath, fileName: state.attachmentName });
    } else {
      result = state.sourceDocumentId && !state.editingId ? await window.quotationApp.createDocumentFrom({ sourceId: state.sourceDocumentId, type: input.type, overrides: input }) : await window.quotationApp.saveDocument(input);
    }
    await loadSourceDocuments();
    setDocumentStatus(input.type === 'withholding_certificate' ? `เก็บไฟล์ 50 ทวิแล้ว ${result.document.attachment_name}` : `บันทึกแล้ว ${result.document.number} Rev.${result.document.revision} และสร้าง PDF แล้ว`);
    await loadCustomerCompanies();
    $('historyCompanyPicker').value = result.document.customer_company || '';
    await loadDocuments();
    await loadMonitoring();
    clearDocumentForm();
  } catch (error) {
    setDocumentStatus(error.message);
  } finally {
    isSavingDocument = false;
    $('saveDocument').disabled = false;
  }
});
 $('refreshHistory')?.addEventListener('click', async () => { await loadCustomerCompanies(); await loadDocuments(); });
$('historyCompanyPicker').addEventListener('change', loadDocuments);
$('historyTypePicker').addEventListener('change', loadDocuments);
$('historyNumberFilter').addEventListener('input', loadDocuments);
$('historyCustomerFilter').addEventListener('input', loadDocuments);
$('refreshMonitoring')?.addEventListener('click', loadMonitoring);
ensureMonitoringProjectFilter();
$('monitoringSearch').addEventListener('input', updateMonitoringFilters);
$('monitoringProjectSearch')?.addEventListener('input', updateMonitoringFilters);
$('monitoringCustomerSearch')?.addEventListener('input', updateMonitoringFilters);
$('monitoringStatus').addEventListener('change', updateMonitoringFilters);
$('monitoringSort').addEventListener('change', updateMonitoringFilters);
$('monitoringPrevious').addEventListener('click', () => moveMonitoringPage(-1));
$('monitoringNext').addEventListener('click', () => moveMonitoringPage(1));
function toggleExpenseForm(visible, expense = null) { ensureExpenseModal(); if (!$('expenseModal')) return; if (!visible) { $('expenseModal').hidden = true; clearExpenseForm(); return; } const selectedProject = $('reportProjectPicker').value; $('expenseProjectPicker').innerHTML = state.projects.map(project => `<option value="${escapeHtml(project.id)}">${escapeHtml(project.name)}</option>`).join('') || '<option value="">ยังไม่มี Project ให้เลือก</option>'; $('expenseProjectPicker').value = expense?.project_id || (state.projects.some(project => project.id === selectedProject) ? selectedProject : ''); editingExpenseId = expense?.id || ''; $('expenseModalTitle').textContent = expense ? 'แก้ไขรายจ่าย' : 'เพิ่มรายจ่าย'; $('expenseDate').value = expense?.expense_date || new Date().toISOString().slice(0, 10); $('expenseCategory').value = expense?.category || 'labor'; $('expenseDescription').value = expense?.description || ''; $('expenseVendor').value = expense?.vendor_name || ''; $('expenseAmount').value = expense?.amount || ''; $('expenseNotes').value = expense?.notes || ''; $('expenseModal').hidden = false; $('expenseProjectPicker').focus(); }
$('reportCompanyPicker').addEventListener('change', loadReports);
$('reportYear').addEventListener('change', loadReports);
$('reportProjectPicker').addEventListener('change', loadReports);
document.addEventListener('click', event => { if (event.target.closest('#addExpense')) { event.preventDefault(); toggleExpenseForm(true); } });
$('cancelExpense')?.addEventListener('click', () => toggleExpenseForm(false));
$('saveExpense')?.addEventListener('click', saveExpenseFromForm);
$('expenseRows').addEventListener('click', event => { const expense = window.currentReportExpenses?.find(item => item.id === event.target.dataset.editExpense); if (expense) toggleExpenseForm(true, expense); });
async function initializeApp() {
  applyTheme(localStorage.getItem(themeStorageKey) || 'dark');
  $('issueDate').required = true;
  $('documentView').querySelector('.vat-note').textContent = 'ไม่ได้จดทะเบียน VAT';
  $('issueDate').value = '';
  setIssueDateConstraints();
  ensureProjectField(); ensureBankFields(); ensureDocumentTypeOptions(); prioritizePercentageDiscount(); ensureSourceField(); ensureWithholdingFields(); ensurePaymentFields(); updateWithholdingFields(); updatePaymentFields();
  $('paymentMethod').addEventListener('change', updatePaymentFields);
  if ($('sourceDocumentPicker')) $('sourceDocumentPicker').addEventListener('change', event => { sourceSelectionPromise = fillFromSource(event.target.value); });
  renderLines(); $('reportYear').value = new Date().getFullYear(); loadCompanies(); loadGmailSettings(); await loadCustomerCompanies(); await loadDocuments(); loadMonitoring();
}

document.addEventListener('app-authenticated', initializeApp, { once: true });
$('themeToggle').addEventListener('click', toggleTheme);
