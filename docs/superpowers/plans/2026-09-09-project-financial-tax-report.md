# Project Financial and 50 Thawi Report Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (or subagent-driven-development) to implement this plan task-by-task.

**Goal:** เพิ่มรายงานรายรับรายจ่ายตาม Project และรายงาน 50 ทวิสำหรับสรุปเงินได้บุคคลธรรมดาที่บริษัทหัก ณ ที่จ่าย 3% จากผู้ใช้

**Architecture:** เพิ่ม `expenses` เป็นตารางแยกจากเอกสารขาย เก็บรายจ่ายครั้งเดียวโดยผูกกับ Project; รวมรายรับภาษีจากเอกสาร `withholding_certificate` ที่สร้างจาก Receipt และใช้ยอดหักภาษี/เงินได้จากเอกสารนั้นเป็นหลัก. Core จะ aggregate ข้อมูล แล้วเปิดผ่าน IPC ให้ renderer แสดงหน้าใหม่.

**Tech Stack:** Electron, SQLite ผ่าน better-sqlite3, vanilla HTML/CSS/JavaScript, Node.js built-in test runner.

## Global Constraints

- รายรับภาษีต้องอ้างอิงเอกสาร 50 ทวิที่บริษัทออกให้และหัก 3% จากผู้ใช้ ไม่คำนวณจาก Receipt แทน
- รายจ่ายต้องเลือก Project ก่อนบันทึก และรองรับอย่างน้อยค่าแรงกับค่าวัสดุ/อุปกรณ์
- Revision เก่าต้องไม่ถูกนับซ้ำ
- ไม่มีการ commit หรือ push อัตโนมัติ

---

### Task 1: Add tested report and expense data behavior

**Files:**
- Create: `desktop-app/src/core/reports.js`
- Modify: `desktop-app/src/core/database.js`
- Modify: `desktop-app/tests/reports.test.js`

**Interfaces:**
- `AppDatabase.createExpense(input)` returns the saved expense row.
- `AppDatabase.listExpenses(filters)` returns expense rows filtered by company, project, year, and month.
- `AppDatabase.getProjectFinancialReport(filters)` returns monthly project totals for income, expense, and net.
- `AppDatabase.getWithholdingReport(filters)` returns 50 Thawi rows and totals for income, withheld tax, and net received.

- [ ] Write failing tests for saving expenses, monthly Project aggregation, 50 Thawi 3% aggregation, and revision exclusion.
- [ ] Run `node --test tests/reports.test.js` and confirm the missing API failure.
- [ ] Add the expenses schema, report queries, and pure aggregation helpers.
- [ ] Run the focused tests again and confirm they pass.

### Task 2: Expose report operations through Electron IPC

**Files:**
- Modify: `desktop-app/src/main.js`
- Modify: `desktop-app/src/preload.js`

**Interfaces:**
- Renderer calls `window.quotationApp.saveExpense`, `listExpenses`, `getProjectFinancialReport`, and `getWithholdingReport`.

- [ ] Register IPC handlers that validate the payload through `AppDatabase`.
- [ ] Expose the four methods through the isolated preload bridge.
- [ ] Run `node --check src/main.js` and `node --check src/preload.js`.

### Task 3: Add the Project financial and 50 Thawi report view

**Files:**
- Modify: `desktop-app/src/renderer/index.html`
- Modify: `desktop-app/src/renderer/app.js`
- Modify: `desktop-app/src/renderer/styles.css`

**Interfaces:**
- New tab `รายรับรายจ่าย / ภาษี`.
- Select company, year, and Project before adding an expense.
- Show monthly income, expense, net, expense categories, and 50 Thawi totals.

- [ ] Add the tab, selectors, expense form, summary metrics, monthly tables, and withholding table.
- [ ] Load Projects and report data when filters change.
- [ ] Require a selected Project before saving an expense and refresh totals after saving.
- [ ] Run renderer syntax validation and a manual Electron smoke check.

### Task 4: Verify the complete feature

**Files:**
- Validate: `desktop-app/src/core/database.js`
- Validate: `desktop-app/src/core/reports.js`
- Validate: `desktop-app/src/main.js`
- Validate: `desktop-app/src/preload.js`
- Validate: `desktop-app/src/renderer/app.js`

- [ ] Run all desktop tests with `npm test` from `desktop-app`.
- [ ] Run `node --check` on changed JavaScript files.
- [ ] Review the diff for unrelated changes and leave commit/push to the user.