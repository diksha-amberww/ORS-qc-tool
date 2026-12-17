# ORS Vendor UI Branding Design

**Date:** 2026-12-16  
**Status:** Approved (Approach 2)

## Goal

Show vendor branding in the QC tool UI as short label `ORS` and full name `ORS NASCO`, without changing internal IDs, file names, storage keys, package name, or QC behavior.

## Decisions

| Item | Value |
|---|---|
| Short vendor label | `ORS` (exactly three characters; no padding) |
| Full vendor display name | `ORS NASCO` |
| Scope | UI-facing vendor strings and the shared defaults/formatter that feed them |
| Out of scope | `package.json` name, `VENDOR_INTEGRATION_ID`, scrape registry, file renames, `localStorage` keys, Electron comment headers, QC logic |

## Design

1. Update `DEFAULT_QC_TOOL_CODENAME` to `'ORS'` and `DEFAULT_QC_TOOL_VENDOR_DISPLAY_NAME` to `'ORS NASCO'` in `src/config/qcTool.ts`.
2. Update `formatQcToolCodename` so it uppercases/strips spaces and truncates to at most 4 characters, but does **not** pad shorter values. Required so the header chip shows exactly `ORS`.
3. Update the browser document title in `index.html` to `ORS NASCO QC Tool`.
4. Leave all consumers unchanged; they already read vendor name/codename from `QcToolConfigContext`.

## Non-goals

- Renaming `standard-template` package id
- Renaming `template` scrape/integration ids or `templateVendorScrape.mjs`
- Changing storage key strings
- Any functional QC/export/scrape behavior changes beyond display text

## Spec self-review

- No placeholders left.
- No contradictions with “UI only” / “exact ORS”.
- Scope matches Approach 2 approval.
- Formatter change is display-format only; no IDs or persistence keys change.
