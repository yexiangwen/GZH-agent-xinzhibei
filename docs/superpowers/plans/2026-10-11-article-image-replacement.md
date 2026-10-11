# Article image replacement implementation plan

> For agentic workers: use superpowers:executing-plans for inline execution. Follow the test-first steps below.

**Goal:** Replace an existing cover or section image from the draft's material library without regenerating article text.

**Architecture:** A dedicated draft API validates ownership, source library, reliable time scope, slot and revision. It lists bounded, searchable candidates with duplicate reasons and saves one replacement atomically after asynchronous checks. A modal in the existing article preview selects and confirms the replacement.

**Tech stack:** Existing React, Express, SQLite, Sharp and Node test runner; no new dependencies.

**Spec:** User request on 2026-10-11 and AGENTS.md article image/material-library decisions.

## Constraints and review focus

- Preserve title, digest, body, fact references, missing-fact reminders and draft source library.
- Reuse current topic and reliable capture-time rules, fuzzy search and transient fingerprints. No model request or persisted reclassification.
- Reject reused or visually similar placements. Never fill image quotas.
- Synced changes create a local copy; syncing/uncertain drafts cannot change.
- Reject foreign libraries, stale revisions, invalid slots and deleted files. Recheck state after awaited I/O.
- Keep the current visual style, keyboard operation and mobile usability.

## Tasks

- [x] Add API tests for single-slot persistence, text preservation, duplicates, date scope, ownership, version conflicts, concurrent edits and synced copies; run red.
- [x] Extract shared time filtering in src/articleMaterials.js; add server/articleImageReplacement.mjs and mount scoped candidate/save routes in server/app.mjs. Run focused tests green.
- [x] Add src/components/ArticleImagePicker.jsx and preview buttons; wire state and async-context guards in src/App.jsx; style the modal in src/material-library-updates.css.
- [x] Verify cover/body changes, cancellation, search and mobile layout in the local browser. Run all tests, client/Sites build and independent review.
- [x] Record durable product decisions and deployment instructions. Archive packaging follows the source commit and is hash-verified before delivery.

## Verification ledger

- 110 complete regression tests passed, including 11 new API tests. Initial route tests failed before implementation; reviewer reproductions failed before fixes and passed afterward.
- Vite production build and all 4 Sites checks passed; the three required build outputs exist.
- Local browser: cover and body replaced with text unchanged; fuzzy description search, duplicate禁选, cancellation and draft reopening verified. 390 × 844 layout has no horizontal overflow and visible confirmation controls.
- Missing cover placeholder successfully replaced; simulated synced draft saved as local copy, retaining original prose. No production WeChat action performed.
- Independent review findings resolved: preserve image time anchor across synced copies, retain existing reference snapshots, and keep replacement controls when the original material is missing. Final review found no remaining important issues.
