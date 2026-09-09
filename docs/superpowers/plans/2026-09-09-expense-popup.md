# Expense Popup Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ให้ปุ่ม `+ เพิ่มรายจ่าย` เปิด popup สำหรับกรอกและบันทึกรายจ่ายของ Project ได้ชัดเจนและไม่ผูก event ซ้ำ

**Architecture:** ใช้ modal dynamic และฟอร์มเดิมใน renderer ต่อไป ไม่เพิ่ม schema หรือ IPC ใหม่ แยกเส้นทางเปิด modal ให้เหลือ event handler เดียว เติม Project selector ตอนเปิด และโหลดรายงานใหม่หลังบันทึกสำเร็จ

**Tech Stack:** Electron renderer, vanilla JavaScript, existing SQLite IPC bridge, Node.js test runner

## Global Constraints

- ใช้ฟิลด์เดิม: วันที่จ่าย, ประเภท, รายละเอียด, ผู้ขาย/ผู้รับเงิน, จำนวนเงิน และหมายเหตุ
- ต้องเลือก Project ก่อนบันทึก
- ไม่เปลี่ยน public IPC contract หรือ schema
- ไม่ commit หรือ push อัตโนมัติ

---

### Task 1: Make the expense modal opening path deterministic

**Files:**
- Modify: `desktop-app/src/renderer/app.js`

**Interfaces:**
- Consumes: `#addExpense`, `#expenseModal`, `#expenseForm`, `state.projects`, `toggleExpenseForm()`
- Produces: one click path from `#addExpense` to `toggleExpenseForm(true)`

- [ ] Remove the inline `onclick` assignment from `ensureExpenseModal()` and keep one delegated document handler for `#addExpense`.
- [ ] In `toggleExpenseForm(true)`, populate the Project selector and use the report Project as the default when it is still valid.
- [ ] Keep the modal open for user input even if no Project exists, while displaying an explanatory empty option; continue rejecting save without a Project.
- [ ] Add a modal-specific `Escape` close path without changing the existing logo viewer behavior.

### Task 2: Preserve save and refresh behavior

**Files:**
- Modify: `desktop-app/src/renderer/app.js`

**Interfaces:**
- Consumes: existing `saveExpenseFromForm()` and `window.quotationApp.saveExpense`
- Produces: popup closes, toast appears, and `loadReports()` refreshes after a successful save

- [ ] Trim text values before sending the save payload and reject missing date, description, or non-positive amount with a toast.
- [ ] Keep existing database validation as the final authority and preserve entered values on IPC errors.
- [ ] Close and clear the modal only after the IPC save succeeds.

### Task 3: Verify the focused renderer flow

**Files:**
- Validate: `desktop-app/src/renderer/app.js`
- Validate: `desktop-app/tests/reports.test.js`

- [ ] Run `node --check src/renderer/app.js` from `desktop-app`.
- [ ] Run `node --test tests/reports.test.js` from `desktop-app`.
- [ ] Run `git diff --check` and confirm only the focused renderer and plan changes are present.