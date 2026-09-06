const $ = id => document.getElementById(id);
const state = { companies: [], lines: [{ category: 'goods', description: '', quantity: 1, unitPrice: 0 }] };

function showView(name) {
  document.querySelectorAll('.view').forEach(view => { view.hidden = view.id !== `${name}View`; });
  document.querySelectorAll('[data-view]').forEach(button => button.classList.toggle('active', button.dataset.view === name));
}
function renderCompanies() {
  $('companyPicker').innerHTML = state.companies.map(company => `<option value="${company.id}">${company.name}</option>`).join('') || '<option value="">เพิ่มบริษัทก่อน</option>';
}
function renderLines() {
  $('lineEditor').innerHTML = state.lines.map((line, index) => `<div class="line-row"><select data-index="${index}" data-key="category"><option value="goods" ${line.category === 'goods' ? 'selected' : ''}>สินค้า/วัสดุ</option><option value="labor" ${line.category === 'labor' ? 'selected' : ''}>ค่าแรง/บริการ</option></select><input data-index="${index}" data-key="description" placeholder="รายละเอียด" value="${line.description}"><input data-index="${index}" data-key="quantity" type="number" value="${line.quantity}"><input data-index="${index}" data-key="unitPrice" type="number" value="${line.unitPrice}"></div>`).join('');
}
async function loadCompanies() { state.companies = await window.quotationApp.listCompanies(); renderCompanies(); }
document.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', () => showView(button.dataset.view)));
$('lineEditor').addEventListener('input', event => { const index = event.target.dataset.index; const key = event.target.dataset.key; if (index !== undefined && key) state.lines[index][key] = key === 'description' || key === 'category' ? event.target.value : Number(event.target.value); });
$('addLine').addEventListener('click', () => { state.lines.push({ category: 'goods', description: '', quantity: 1, unitPrice: 0 }); renderLines(); });
$('saveCompany').addEventListener('click', async () => { const company = { name: $('companyName').value.trim(), sellerName: $('sellerName').value.trim(), taxId: $('taxId').value.trim(), phone: $('phone').value.trim(), email: $('email').value.trim(), address: $('address').value.trim() }; try { const saved = await window.quotationApp.saveCompany(company); state.companies = [...state.companies.filter(item => item.id !== saved.id), saved]; renderCompanies(); $('companyPicker').value = saved.id; $('companyStatus').textContent = 'บันทึกบริษัทแล้ว'; } catch (error) { $('companyStatus').textContent = error.message; } });
$('saveDocument').addEventListener('click', async () => { try { await window.quotationApp.saveDocument({ companyId: $('companyPicker').value, type: 'quotation', customerName: $('customerName').value.trim(), lines: state.lines }); $('documentStatus').textContent = 'บันทึกเอกสารแล้ว'; } catch (error) { $('documentStatus').textContent = error.message; } });
renderLines(); loadCompanies();
