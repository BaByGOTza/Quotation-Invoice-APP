# Standard Price Management Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Allow users to add, edit, and delete standard-price master records from the existing Standard price modal.

**Architecture:** SQLite remains the editable source of truth after startup seeding from the bundled workbook. Main-process database methods validate and calculate sell prices, IPC exposes save/delete operations, and the renderer adds a compact form plus row actions without changing document lines.

**Tech Stack:** Electron IPC, better-sqlite3, vanilla JavaScript, Node test runner.

## Global Constraints

- Keep the workbook as seed data; CRUD operations must persist in SQLite.
- Calculate sell price as cost price multiplied by 1.4, rounded to two decimals.
- Require category, name, and a non-negative numeric cost price when saving.
- Require confirmation before deletion.
- Preserve existing Standard price search, filter, and add-to-document behavior.
- Do not commit or push automatically.

### Task 1: Database CRUD

**Files:**
- Modify: `desktop-app/src/core/database.js`
- Test: `desktop-app/tests/standard-prices.test.js`

- [ ] Add `saveStandardPrice(input)` with insert/update behavior and calculated sell price.
- [ ] Add `deleteStandardPrice(id)` and reject missing ids.
- [ ] Add tests for insert, update, calculated sell price, delete, and invalid cost.

### Task 2: Electron bridge

**Files:**
- Modify: `desktop-app/src/main.js`
- Modify: `desktop-app/src/preload.js`

- [ ] Add `standard-prices:save` and `standard-prices:delete` handlers.
- [ ] Expose `saveStandardPrice` and `deleteStandardPrice` in the preload API.
- [ ] Keep errors visible to the renderer without crashing startup.

### Task 3: Renderer management controls

**Files:**
- Modify: `desktop-app/src/renderer/app.js`
- Modify: `desktop-app/src/renderer/styles.css`

- [ ] Add an add/edit form with the master fields.
- [ ] Add edit and delete row actions.
- [ ] Refresh search results and category options after save/delete.
- [ ] Keep the existing document-line add mode separate from master-data CRUD.

### Task 4: Verification

- [ ] Run the focused workbook test and CRUD test.
- [ ] Run JavaScript syntax checks.
- [ ] Run `git diff --check`.
- [ ] Report the existing `better-sqlite3` Node ABI blocker if the full suite remains unavailable.
