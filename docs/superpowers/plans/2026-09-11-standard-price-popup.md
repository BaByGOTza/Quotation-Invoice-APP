# Standard Price Popup Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a read-only Standard price popup beside `+ เพิ่มรายการ`, populated from the supplied `STD Prices.xlsx` workbook and searchable by category.

**Architecture:** Import valid workbook rows into a local SQLite master table once at app startup, expose only a list IPC method, and render the results in a dynamic renderer modal. The popup never mutates `state.lines` or the source workbook.

**Tech Stack:** Electron, vanilla JavaScript, SQLite via better-sqlite3, `xlsx` package, Node test runner.

## Global Constraints

- Popup is read-only: no selecting items into document lines and no CRUD controls.
- Workbook is seed data, not read on every popup open.
- Search and category filtering are required.
- Skip blank item rows and reject invalid price rows during import.
- Do not change document line schema or existing document behavior.
- Do not commit or push automatically.

### Task 1: Import workbook rows and persist standard prices

**Files:**
- Create: `desktop-app/src/core/standard-prices.js`
- Modify: `desktop-app/src/core/database.js`
- Modify: `desktop-app/package.json`
- Test: `desktop-app/tests/standard-prices.test.js`

- [ ] Add `xlsx` dependency and parser functions that map `Category`, `Name`, `Part No`, `Brand`, `Price`, `Price for sell`, and `สำหรับ เสนอราคา`.
- [ ] Add `standard_prices` table and `importStandardPrices(rows)` / `listStandardPrices(filters)` methods.
- [ ] Test valid rows, formula-cached sell price, blank rows, invalid prices, category filters, and case-insensitive search.

### Task 2: Expose the read-only data through Electron

**Files:**
- Modify: `desktop-app/src/main.js`
- Modify: `desktop-app/src/preload.js`
- Modify: `desktop-app/package.json`

- [ ] Seed from bundled `assets/STD Prices.xlsx` only when the table is empty.
- [ ] Add `standardPrices:list` IPC handler and `listStandardPrices(filters)` preload API.
- [ ] Return a clear empty/error result without breaking app startup when the seed workbook is absent or malformed.

### Task 3: Add the renderer popup

**Files:**
- Modify: `desktop-app/src/renderer/index.html`
- Modify: `desktop-app/src/renderer/app.js`
- Modify: `desktop-app/src/renderer/styles.css`

- [ ] Add a `Standard price` button beside `#addLine`.
- [ ] Build a dynamic modal with search, category filter, result count, table, loading, empty, and error states.
- [ ] Open and close via button, close button, backdrop, and Escape; never alter `state.lines`.
- [ ] Keep the table readable on narrow windows and align the existing dark-mode palette.

### Task 4: Verify the focused feature and regression suite

- [ ] Run `node --test tests/standard-prices.test.js` from `desktop-app`.
- [ ] Run `node --check src/renderer/app.js` from `desktop-app`.
- [ ] Run `npm test` from `desktop-app`.
- [ ] Run `git diff --check` and confirm the source workbook is unchanged.