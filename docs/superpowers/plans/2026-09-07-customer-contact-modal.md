# Customer Contact Modal Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** ปรับหน้าบริษัทของ Desktop App ให้เพิ่มผู้ติดต่อผ่าน popup ที่เลือกบริษัทลูกค้าเดิมหรือสร้างบริษัทใหม่ได้ พร้อมลดความซ้ำซ้อนของข้อมูลและทำให้หน้าจออ่านง่ายขึ้น

**Architecture:** คง SQLite `customers` และ IPC เดิมเป็นแหล่งข้อมูลหลัก เพิ่ม modal ใน renderer สำหรับเลือก/กรอกบริษัทลูกค้า และปรับ state ให้ยึด seller company ที่เลือกอยู่จริง การเลือกบริษัทเดิมจะเติมข้อมูลบริษัทให้แก้ไขได้ ส่วนการเพิ่ม contact จะบันทึก customer record ใหม่ภายใต้ seller company ปัจจุบัน

**Tech Stack:** Electron renderer, vanilla HTML/CSS/JavaScript, existing preload IPC, Node.js built-in test runner

## Global Constraints

- แก้เฉพาะ `desktop-app` สำหรับฟีเจอร์นี้
- คง public IPC contracts `listCustomers(companyId)` และ `saveCustomer(companyId, data)`
- ใช้ ASCII ในโค้ดใหม่ ยกเว้นข้อความภาษาไทยที่จำเป็นต่อ UI
- ไม่เปลี่ยนข้อมูลเอกสารย้อนหลังและไม่ลบ legacy customer columns

---

### Task 1: Add focused customer modal markup and styling

**Files:**
- Modify: `desktop-app/src/renderer/index.html`
- Modify: `desktop-app/src/renderer/styles.css`

**Interfaces:**
- Produces elements with IDs `customerModal`, `customerModalCompanyMode`, `customerModalCompany`, `customerModalTaxId`, `customerModalAddress`, `customerModalName`, `customerModalEmail`, `closeCustomerModal`, `cancelCustomerModal`, `confirmCustomerModal`, and `openCustomerModal`.

- [ ] **Step 1: Replace the inline customer data-entry grid with a compact customer summary and add modal markup.**

  Keep the existing customer picker and rows. Add a clear `+ เพิ่มผู้ติดต่อ` button and a modal containing:
  - radio/select mode for existing or new customer company
  - company selector for existing companies derived from current customer list
  - editable company, tax ID, address, contact name, and email fields
  - cancel and save buttons

- [ ] **Step 2: Add modal, summary, and responsive styles.**

  Style the customer panel as a bordered section, use a two-column modal form on wide screens, stack fields below 760px, and keep buttons and labels readable without introducing external dependencies.

- [ ] **Step 3: Run renderer diagnostics.**

  Run: `node --check desktop-app/src/renderer/app.js`
  Expected: PASS after markup-only changes; no JavaScript syntax errors.

### Task 2: Implement modal state and company/contact flow

**Files:**
- Modify: `desktop-app/src/renderer/app.js`

**Interfaces:**
- Consumes: modal element IDs from Task 1 and existing `window.quotationApp.listCustomers/saveCustomer`.
- Produces: `openCustomerModal(mode, customer)`, `closeCustomerModal()`, `renderCustomerCompanyOptions()`, and awaited seller/customer switching behavior.

- [ ] **Step 1: Make active seller company explicit and remove stale seller-company selection from customer saves.**

  Use `$('companyPicker').value` as the seller company ID for customer operations, clear `state.editingCustomerId` when switching seller companies, and make `loadCustomers(companyId, selectedCustomerId)` awaitable without selecting a stale first customer.

- [ ] **Step 2: Add modal open/close and mode switching behavior.**

  For a new contact, default to existing-company mode when customer companies exist. For a new company, clear company fields. For an existing company, copy company, tax ID, and address from the selected customer while clearing contact name and email. For editing an existing contact, fill all fields and preserve its ID.

- [ ] **Step 3: Save modal data through the existing IPC API.**

  Validate the active seller company, customer company, contact name, and email before calling `saveCustomer`. Pass `{ id, name, company, email, address, taxId }`, reload customers, select the saved contact, close the modal, and update status text. Show errors in the modal or status without losing entered values.

- [ ] **Step 4: Update customer rows and picker labels.**

  Show customer company as the primary label and contact name/email as secondary metadata. Add an edit action to each row that opens the modal. Keep document customer selection behavior unchanged except for the corrected awaited loading.

- [ ] **Step 5: Run JavaScript syntax validation.**

  Run: `node --check desktop-app/src/renderer/app.js`
  Expected: PASS with exit code 0.

### Task 3: Add database-level regression coverage for reusable company contacts

**Files:**
- Modify: `desktop-app/tests/documents.test.js`

**Interfaces:**
- Consumes: existing `AppDatabase.upsertCustomer` and `listCustomers`.
- Produces: regression coverage proving two contacts can share one customer company while retaining independent contact details.

- [ ] **Step 1: Add a failing regression test for shared customer company data.**

  Create one seller company, save two customers with the same `company`, different `name` and `email`, then assert both records are returned and their contact fields remain distinct.

- [ ] **Step 2: Run the focused test.**

  Run: `npm test -- --test-name-pattern="shares one customer company"`
  Expected: FAIL only if current persistence cannot retain both distinct contacts.

- [ ] **Step 3: Make the smallest persistence adjustment only if the focused test fails.**

  Preserve the existing uniqueness rule for `(company_id, name, company)` and ensure the save path does not collapse contacts that differ by name.

- [ ] **Step 4: Run the focused test again.**

  Run: `npm test -- --test-name-pattern="shares one customer company"`
  Expected: PASS.

### Task 4: Verify the complete desktop feature

**Files:**
- Test: `desktop-app/tests/documents.test.js`
- Validate: `desktop-app/src/renderer/index.html`, `desktop-app/src/renderer/app.js`, `desktop-app/src/renderer/styles.css`

- [ ] **Step 1: Run all desktop tests.**

  Run: `npm test`
  Expected: all existing and new tests PASS.

- [ ] **Step 2: Check diagnostics on changed files.**

  Run the workspace diagnostics for the changed renderer and test files. Expected: no new errors related to the modal, state flow, or test code.

- [ ] **Step 3: Review the final diff for scope.**

  Confirm only the Desktop renderer, focused database regression test, and this plan are changed; do not commit or push unless explicitly requested.