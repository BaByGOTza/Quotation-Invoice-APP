const $ = id => document.getElementById(id);
const state = { companies: [], customers: [], documents: [], editingId: '', editingCompanyId: '', editingCustomerId: '', selectedCustomerCompany: '', selectedDocumentCustomerCompany: '', customerModalMode: 'new', logoPath: '', lines: [{ category: 'goods', description: '', quantity: 1, unitPrice: 0 }] };
const escapeHtml = value => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const money = value => Number(value || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function calculatePreview() {
  const goodsTotal = state.lines.filter(line => line.category !== 'labor').reduce((sum, line) => sum + (Number(line.quantity) || 0) * (Number(line.unitPrice) || 0), 0);
  const laborTotal = state.lines.filter(line => line.category === 'labor').reduce((sum, line) => sum + (Number(line.quantity) || 0) * (Number(line.unitPrice) || 0), 0);
  const subtotal = goodsTotal + laborTotal;
  const requested = $('discountType').value === 'percent' ? subtotal * (Number($('discountValue').value) || 0) / 100 : Number($('discountValue').value) || 0;
  const discount = Math.min(Math.max(requested, 0), subtotal);
  const withholding = Math.max(laborTotal - (subtotal ? discount * laborTotal / subtotal : 0), 0) * 0.03;
  return { goodsTotal, laborTotal, subtotal, discount, withholding, payable: Math.max(subtotal - discount - withholding, 0) };
}
function renderTotals() { const totals = calculatePreview(); $('totalsPreview').innerHTML = `<div><span>สินค้า/วัสดุ</span><strong>${money(totals.goodsTotal)}</strong></div><div><span>ค่าแรง/บริการ</span><strong>${money(totals.laborTotal)}</strong></div><div><span>ส่วนลด</span><strong>-${money(totals.discount)}</strong></div><div><span>หัก ณ ที่จ่าย 3%</span><strong>-${money(totals.withholding)}</strong></div><div class="grand-total"><span>ยอดชำระ</span><strong>${money(totals.payable)}</strong></div>`; }

function showView(name) {
  document.querySelectorAll('.view').forEach(view => { view.hidden = view.id !== `${name}View`; });
  document.querySelectorAll('[data-view]').forEach(button => button.classList.toggle('active', button.dataset.view === name));
}
function renderCompanies() {
  $('companyPicker').innerHTML = state.companies.map(company => `<option value="${escapeHtml(company.id)}">${escapeHtml(company.name)}</option>`).join('') || '<option value="">เพิ่มบริษัทก่อน</option>';
  const selectedHistoryCompany = state.companies.some(company => company.id === $('historyCompanyPicker').value) ? $('historyCompanyPicker').value : '';
  $('historyCompanyPicker').innerHTML = '<option value="">เลือกบริษัทก่อน</option>' + state.companies.map(company => `<option value="${escapeHtml(company.id)}">${escapeHtml(company.name)}</option>`).join('');
  $('historyCompanyPicker').value = selectedHistoryCompany;
  $('companyRows').innerHTML = state.companies.map(company => `<div class="company-row"><span>${escapeHtml(company.name)}</span><span><button type="button" data-edit-company="${escapeHtml(company.id)}">แก้ไข</button><button type="button" data-deactivate-company="${escapeHtml(company.id)}">ปิดใช้งาน</button></span></div>`).join('') || '<p>ยังไม่มีบริษัทที่ใช้งานอยู่</p>';
}
function fillCustomer(customer) { if (!customer) return; $('customerName').value = customer.name || ''; $('customerCompany').value = customer.company || ''; $('customerEmail').value = customer.email || ''; $('customerAddress').value = customer.address || ''; $('customerTaxId').value = customer.tax_id || ''; }
function renderCustomers() { const companies = [...new Set(state.customers.map(customer => customer.company).filter(Boolean))]; if (!companies.includes(state.selectedCustomerCompany)) state.selectedCustomerCompany = companies[0] || ''; if (!companies.includes(state.selectedDocumentCustomerCompany)) state.selectedDocumentCustomerCompany = companies[0] || ''; $('companyCustomerPicker').innerHTML = companies.map(company => `<option value="${escapeHtml(company)}">${escapeHtml(company)}</option>`).join('') || '<option value="">ยังไม่มีบริษัทลูกค้า</option>'; $('companyCustomerPicker').value = state.selectedCustomerCompany; $('documentCustomerCompanyPicker').innerHTML = companies.map(company => `<option value="${escapeHtml(company)}">${escapeHtml(company)}</option>`).join('') || '<option value="">ยังไม่มีบริษัทลูกค้า</option>'; $('documentCustomerCompanyPicker').value = state.selectedDocumentCustomerCompany; renderDocumentCustomerPicker('', false); const visibleCustomers = state.customers.filter(customer => !state.selectedCustomerCompany || customer.company === state.selectedCustomerCompany); $('customerRows').innerHTML = visibleCustomers.map(customer => `<div class="customer-row"><div><strong>${escapeHtml(customer.company || 'ไม่ระบุบริษัท')}</strong><small>${escapeHtml(customer.name)}${customer.email ? ` · ${escapeHtml(customer.email)}` : ''}</small></div><button type="button" data-edit-customer="${escapeHtml(customer.id)}">แก้ไข</button></div>`).join('') || '<p>ยังไม่มีผู้ติดต่อของบริษัทนี้</p>'; renderCustomerCompanyOptions(); }
function renderDocumentCustomerPicker(selectedCustomerId = '', fillForm = false) { const visibleCustomers = state.customers.filter(customer => !state.selectedDocumentCustomerCompany || customer.company === state.selectedDocumentCustomerCompany); $('customerPicker').innerHTML = visibleCustomers.map(customer => `<option value="${escapeHtml(customer.id)}">${escapeHtml(customer.name || customer.email)}</option>`).join('') || '<option value="">ยังไม่มีผู้ติดต่อ</option>'; const selected = visibleCustomers.find(customer => customer.id === selectedCustomerId) || visibleCustomers[0]; if (selected) { $('customerPicker').value = selected.id; if (fillForm) fillCustomer(selected); } }
function renderCustomerCompanyOptions() { const companies = [...new Set(state.customers.map(customer => customer.company).filter(Boolean))]; $('customerModalCompanyMode').innerHTML = '<option value="new">สร้างบริษัทใหม่</option>' + companies.map(company => `<option value="${escapeHtml(company)}">${escapeHtml(company)}</option>`).join(''); }
async function loadCustomers(companyId, selectedCustomerId = '') { state.customers = companyId ? await window.quotationApp.listCustomers(companyId) : []; renderCustomers(); const selected = state.customers.find(customer => customer.id === selectedCustomerId) || state.customers[0]; if (selected) { state.selectedCustomerCompany = selected.company || ''; state.selectedDocumentCustomerCompany = selected.company || ''; $('companyCustomerPicker').value = state.selectedCustomerCompany; $('documentCustomerCompanyPicker').value = state.selectedDocumentCustomerCompany; renderCustomers(); renderDocumentCustomerPicker(selected.id, true); } }
async function fillCustomerDefaults() { const company = state.companies.find(item => item.id === $('companyPicker').value); if (!company) return; state.editingCustomerId = ''; $('sellerPhone').value = company.phone || ''; $('issuedBy').value = company.seller_name || ''; await loadCustomers(company.id); if (!state.customers.length && company.customer_company) fillCustomer({ name: company.customer_name, company: company.customer_company, email: company.customer_email, address: company.customer_address, tax_id: company.customer_tax_id }); }
function updateSellerFields() { state.editingCompanyId = ''; fillCustomerDefaults(); }
function ensureCustomerModal() { if ($('customerModal')) return; document.body.insertAdjacentHTML('beforeend', `<div id="customerModal" class="modal" hidden><div class="modal-backdrop" data-close-customer-modal></div><section class="modal-panel" role="dialog" aria-modal="true" aria-labelledby="customerModalTitle"><div class="modal-header"><div><span class="eyebrow">CUSTOMER DIRECTORY</span><h3 id="customerModalTitle">เพิ่มผู้ติดต่อ</h3></div><button type="button" class="modal-close" id="closeCustomerModal" aria-label="ปิด">×</button></div><p class="modal-help">เลือกบริษัทลูกค้าเดิมเพื่อใช้ข้อมูลเดิม หรือสร้างบริษัทใหม่</p><label>บริษัทลูกค้า<select id="customerModalCompanyMode"></select></label><div class="modal-grid"><label>Company ลูกค้า<input id="customerModalCompany"></label><label>Tax ID ลูกค้า<input id="customerModalTaxId"></label><label class="full-width">Address ลูกค้า<textarea id="customerModalAddress"></textarea></label><label>ชื่อผู้ติดต่อลูกค้า<input id="customerModalName"></label><label>E-mail ลูกค้า<input id="customerModalEmail" type="email"></label></div><p id="customerModalStatus" class="modal-status"></p><div class="modal-actions"><button type="button" class="button-secondary" id="cancelCustomerModal">ยกเลิก</button><button type="button" id="confirmCustomerModal">บันทึกผู้ติดต่อ</button></div></section></div>`); }
function closeCustomerModal() { $('customerModal').hidden = true; $('customerModalStatus').textContent = ''; }
function fillModalCompany(companyName) { const source = state.customers.find(customer => customer.company === companyName); $('customerModalCompany').value = companyName === 'new' ? '' : companyName || ''; $('customerModalTaxId').value = companyName === 'new' ? '' : source?.tax_id || ''; $('customerModalAddress').value = companyName === 'new' ? '' : source?.address || ''; }
function openCustomerModal(mode = 'new', customer = null) { ensureCustomerModal(); state.customerModalMode = mode; state.editingCustomerId = mode === 'edit' ? customer?.id || '' : ''; renderCustomerCompanyOptions(); $('customerModalTitle').textContent = mode === 'edit' ? 'แก้ไขผู้ติดต่อ' : 'เพิ่มผู้ติดต่อ'; $('customerModalCompanyMode').value = mode === 'edit' ? customer?.company || 'new' : 'new'; fillModalCompany($('customerModalCompanyMode').value); $('customerModalName').value = mode === 'edit' ? customer?.name || '' : ''; $('customerModalEmail').value = mode === 'edit' ? customer?.email || '' : ''; $('customerModal').hidden = false; $('customerModalName').focus(); }
async function saveCustomerFromModal() { const companyId = $('companyPicker').value; const name = $('customerModalName').value.trim(); const company = $('customerModalCompany').value.trim(); const email = $('customerModalEmail').value.trim(); if (!companyId || !company || !name || !email) { $('customerModalStatus').textContent = 'กรุณากรอก Company ลูกค้า ชื่อผู้ติดต่อ และ E-mail'; return; } try { const saved = await window.quotationApp.saveCustomer(companyId, { id: state.editingCustomerId || undefined, name, company, email, address: $('customerModalAddress').value.trim(), taxId: $('customerModalTaxId').value.trim() }); await loadCustomers(companyId, saved.id); closeCustomerModal(); $('companyStatus').textContent = state.customerModalMode === 'edit' ? 'แก้ไขผู้ติดต่อแล้ว' : 'เพิ่มผู้ติดต่อแล้ว'; } catch (error) { $('customerModalStatus').textContent = error.message; } }
function renderLines() {
  $('lineEditor').innerHTML = state.lines.map((line, index) => `<div class="line-row"><span class="item-number">${index + 1}</span><div><select data-index="${index}" data-key="category"><option value="goods" ${line.category === 'goods' ? 'selected' : ''}>สินค้า/วัสดุ</option><option value="labor" ${line.category === 'labor' ? 'selected' : ''}>ค่าแรง/บริการ</option></select><input data-index="${index}" data-key="description" placeholder="รายละเอียด" value="${escapeHtml(line.description)}"></div><input data-index="${index}" data-key="quantity" type="number" min="0" step="0.01" value="${line.quantity}"><input data-index="${index}" data-key="unitPrice" type="number" min="0" step="0.01" value="${line.unitPrice}"><output>${money((Number(line.quantity) || 0) * (Number(line.unitPrice) || 0))}</output><button type="button" data-remove="${index}" aria-label="ลบรายการ">ลบ</button></div>`).join('');
  renderTotals();
}
function renderHistory() {
  $('historyRows').innerHTML = state.documents.map(document => `<tr><td>${escapeHtml(document.issue_date)}</td><td>${escapeHtml(document.type)}</td><td>${escapeHtml(document.number)}</td><td>${document.revision}</td><td>${escapeHtml(document.customer_name)}</td><td class="right">${money(document.payable)}</td><td><button type="button" data-open-pdf="${escapeHtml(document.pdf_path)}">PDF</button><button type="button" data-edit-document="${escapeHtml(document.id)}">แก้ไข</button></td></tr>`).join('') || '<tr><td colspan="7">ยังไม่มีเอกสาร</td></tr>';
}
async function loadCompanies() { state.companies = await window.quotationApp.listCompanies(); renderCompanies(); updateSellerFields(); }
async function loadDocuments() {
  const companyId = $('historyCompanyPicker').value;
  const hasCompany = Boolean(companyId);
  $('historyTypePicker').disabled = !hasCompany;
  $('historyCustomerFilter').disabled = !hasCompany;
  state.documents = hasCompany ? await window.quotationApp.listDocuments({ companyId, type: $('historyTypePicker').value, customer: $('historyCustomerFilter').value }) : [];
  renderHistory();
}
document.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', () => { showView(button.dataset.view); if (button.dataset.view === 'history') loadDocuments(); }));
$('companyRows').addEventListener('click', async event => { const id = event.target.dataset.deactivateCompany; if (!id) return; if (!confirm('ต้องการปิดใช้งานบริษัทนี้หรือไม่ ข้อมูลเดิมจะยังคงอยู่')) return; await window.quotationApp.deactivateCompany(id); await loadCompanies(); $('companyStatus').textContent = 'ปิดใช้งานบริษัทแล้ว ข้อมูลเดิมยังคงอยู่'; });
$('companyRows').addEventListener('click', event => { const id = event.target.dataset.editCompany; if (!id) return; const company = state.companies.find(item => item.id === id); if (!company) return; state.editingCompanyId = company.id; state.logoPath = company.logo_path || ''; $('companyPicker').value = company.id; $('companyName').value = company.name || ''; $('sellerName').value = company.seller_name || ''; $('taxId').value = company.tax_id || ''; $('phone').value = company.phone || ''; $('email').value = company.email || ''; $('address').value = company.address || ''; $('defaultCustomerName').value = company.customer_name || ''; $('defaultCustomerCompany').value = company.customer_company || ''; $('defaultCustomerEmail').value = company.customer_email || ''; $('defaultCustomerAddress').value = company.customer_address || ''; $('defaultCustomerTaxId').value = company.customer_tax_id || ''; loadCustomers(company.id); showView('company'); });
$('lineEditor').addEventListener('input', event => { const index = event.target.dataset.index; const key = event.target.dataset.key; if (index !== undefined && key) { state.lines[index][key] = key === 'description' || key === 'category' ? event.target.value : Number(event.target.value); renderTotals(); } });
$('lineEditor').addEventListener('click', event => { const index = event.target.dataset.remove; if (index !== undefined && state.lines.length > 1) { state.lines.splice(Number(index), 1); renderLines(); } });
$('addLine').addEventListener('click', () => { state.lines.push({ category: 'goods', description: '', quantity: 1, unitPrice: 0 }); renderLines(); });
$('discountType').addEventListener('change', renderTotals);
$('discountValue').addEventListener('input', renderTotals);
$('companyPicker').addEventListener('change', updateSellerFields);
$('customerPicker').addEventListener('change', () => fillCustomer(state.customers.find(customer => customer.id === $('customerPicker').value)));
ensureCustomerModal();
$('companyCustomerPicker').addEventListener('change', () => { state.selectedCustomerCompany = $('companyCustomerPicker').value; renderCustomers(); });
$('documentCustomerCompanyPicker').addEventListener('change', () => { state.selectedDocumentCustomerCompany = $('documentCustomerCompanyPicker').value; renderDocumentCustomerPicker('', true); });
$('customerRows').addEventListener('click', event => { const customer = state.customers.find(item => item.id === event.target.dataset.editCustomer); if (customer) openCustomerModal('edit', customer); });
$('newCustomer').textContent = '+ เพิ่มผู้ติดต่อ';
$('newCustomer').addEventListener('click', () => openCustomerModal('new'));
$('saveCustomer').addEventListener('click', saveCustomerFromModal);
$('customerModalCompanyMode').addEventListener('change', () => { fillModalCompany($('customerModalCompanyMode').value); if (state.customerModalMode !== 'edit') { $('customerModalName').value = ''; $('customerModalEmail').value = ''; } });
['closeCustomerModal', 'cancelCustomerModal'].forEach(id => $(id).addEventListener('click', closeCustomerModal));
$('customerModal').addEventListener('click', event => { if (event.target.dataset.closeCustomerModal !== undefined) closeCustomerModal(); });
$('confirmCustomerModal').addEventListener('click', saveCustomerFromModal);
$('chooseLogo').addEventListener('click', async () => { const logo = await window.quotationApp.chooseLogo(); if (logo) { state.logoPath = logo.path; $('logoPreview').textContent = 'เลือกรูปโลโก้แล้ว'; $('logoPreview').style.backgroundImage = `url("${logo.dataUri}")`; $('logoPreview').classList.add('has-logo'); } });
$('historyRows').addEventListener('click', async event => {
  const pdfPath = event.target.dataset.openPdf;
  if (pdfPath) await window.quotationApp.openPdf(pdfPath);
  const id = event.target.dataset.editDocument;
  if (id) {
    const document = await window.quotationApp.getDocument(id);
    if (!document) return;
    state.editingId = document.id;
    $('documentType').value = document.type;
    $('issueDate').value = document.issue_date;
    $('companyPicker').value = document.company_id;
    $('customerName').value = document.customer_name;
    $('customerCompany').value = document.customer_company || '';
    $('customerEmail').value = document.customer_email || '';
    $('customerTaxId').value = document.customer_tax_id || '';
    $('customerAddress').value = document.customer_address || '';
    $('validityDate').value = document.validity_date || '';
    $('issuedBy').value = document.issued_by || '';
    $('discountType').value = document.discount_type;
    $('discountValue').value = document.discount_value;
    $('notes').value = document.notes || '';
    state.lines = document.lines.map(line => ({ category: line.category, description: line.description, quantity: line.quantity, unitPrice: line.unit_price }));
    $('saveDocument').textContent = `บันทึก Revision ${Number(document.revision) + 1}`;
    showView('document');
    renderLines();
  }
});
$('saveCompany').addEventListener('click', async () => { const company = { id: state.editingCompanyId || undefined, name: $('companyName').value.trim(), sellerName: $('sellerName').value.trim(), taxId: $('taxId').value.trim(), phone: $('phone').value.trim(), email: $('email').value.trim(), address: $('address').value.trim(), logoPath: state.logoPath, customerName: $('defaultCustomerName').value.trim(), customerCompany: $('defaultCustomerCompany').value.trim(), customerEmail: $('defaultCustomerEmail').value.trim(), customerAddress: $('defaultCustomerAddress').value.trim(), customerTaxId: $('defaultCustomerTaxId').value.trim() }; try { const saved = await window.quotationApp.saveCompany(company); state.editingCompanyId = saved.id; state.companies = [...state.companies.filter(item => item.id !== saved.id), saved]; renderCompanies(); $('companyPicker').value = saved.id; fillCustomerDefaults(); $('companyStatus').textContent = 'บันทึกบริษัทและข้อมูลลูกค้าแล้ว'; } catch (error) { $('companyStatus').textContent = error.message; } });
$('saveDocument').addEventListener('click', async () => { try { const result = await window.quotationApp.saveDocument({ id: state.editingId || undefined, companyId: $('companyPicker').value, type: $('documentType').value, issueDate: $('issueDate').value, customerName: $('customerName').value.trim(), customerCompany: $('customerCompany').value.trim(), customerEmail: $('customerEmail').value.trim(), customerTaxId: $('customerTaxId').value.trim(), customerAddress: $('customerAddress').value.trim(), validityDate: $('validityDate').value.trim(), issuedBy: $('issuedBy').value.trim(), discountType: $('discountType').value, discountValue: Number($('discountValue').value) || 0, notes: $('notes').value.trim(), lines: state.lines }); state.editingId = ''; $('saveDocument').textContent = 'บันทึกและสร้าง PDF'; $('documentStatus').textContent = `บันทึกแล้ว ${result.document.number} Rev.${result.document.revision} และสร้าง PDF แล้ว`; await loadDocuments(); } catch (error) { $('documentStatus').textContent = error.message; } });
$('refreshHistory').addEventListener('click', loadDocuments);
$('historyCompanyPicker').addEventListener('change', loadDocuments);
$('historyTypePicker').addEventListener('change', loadDocuments);
$('historyCustomerFilter').addEventListener('input', loadDocuments);
$('issueDate').value = new Date().toLocaleDateString('en-CA');
renderLines(); loadCompanies(); loadDocuments();
