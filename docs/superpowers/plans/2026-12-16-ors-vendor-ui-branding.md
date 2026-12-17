# ORS Vendor UI Branding Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show `ORS` as the short vendor label and `ORS NASCO` as the full vendor name in the QC tool UI only.

**Architecture:** Vendor branding already flows from `src/config/qcTool.ts` defaults through `QcToolConfigContext` into header, export identity, and brand-alias copy. Change the defaults and stop padding short codenames; update the browser tab title. Touch no internal IDs, files, storage keys, or QC logic.

**Tech Stack:** React + TypeScript (Vite), Electron shell (unchanged).

## Global Constraints

- Short label must be exactly `ORS` (no trailing space or fourth character).
- Full display name must be `ORS NASCO`.
- Do not change package name, scrape/integration ids, file names, or `localStorage` keys.
- Do not change QC functionality beyond display strings.

---

### Task 1: Vendor config defaults and codename formatting

**Files:**
- Modify: `src/config/qcTool.ts`
- Spec: `docs/superpowers/specs/2026-12-16-ors-vendor-ui-branding-design.md`

**Interfaces:**
- Produces: `DEFAULT_QC_TOOL_CODENAME === 'ORS'`, `DEFAULT_QC_TOOL_VENDOR_DISPLAY_NAME === 'ORS NASCO'`, `formatQcToolCodename('ORS') === 'ORS'`

- [x] **Step 1: Update defaults and formatter**

Set:

```ts
export const DEFAULT_QC_TOOL_CODENAME = 'ORS'
export const DEFAULT_QC_TOOL_VENDOR_DISPLAY_NAME = 'ORS NASCO'
```

Change `formatQcToolCodename` to truncate to `QC_TOOL_CODENAME_LENGTH` without `padEnd`. Adjust the file comment so “at most four characters” is accurate.

- [x] **Step 2: Spot-check in Node**

```js
// expect formatQcToolCodename('ORS') === 'ORS'
// expect formatQcToolCodename('orsnasco') === 'ORSN'
```

- [ ] **Step 3: Commit** (only if the user asks)

---

### Task 2: Browser tab title

**Files:**
- Modify: `index.html`

- [x] **Step 1: Set `<title>` to `ORS NASCO QC Tool`**
- [x] **Step 2: Confirm no other UI-facing hardcoded “Standard Template” / “Grand QC Tool Template” remains** via ripgrep
- [ ] **Step 3: Commit** (only if the user asks)

---

### Task 3: Manual UI verification

- [ ] **Step 1: Run `npm run dev` (or reuse running app)**
- [ ] **Step 2: Confirm header center shows `ORS NASCO` and short chip shows `ORS`**
- [ ] **Step 3: Confirm Export vendor identity and Brand Filter copy use `ORS NASCO`**
