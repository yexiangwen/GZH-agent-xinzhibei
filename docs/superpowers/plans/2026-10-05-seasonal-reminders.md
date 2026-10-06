# Seasonal Reminders Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Send opted-in festival and solar-term suggestions by email and create one reviewable article draft after a confirmed approval.

**Architecture:** A pure calendar module produces upcoming events. A SQLite-backed reminder service handles preferences, deduplicated delivery, one-time decisions, and queued drafting. The existing SMTP and article-generation/WeChat draft functions are reused. Settings exposes the opt-in controls.

**Tech Stack:** Node.js, Express, SQLite, Nodemailer, React, `lunar-javascript`.

**Spec:** `docs/superpowers/specs/2026-10-05-seasonal-reminders-design.md`

## Global Constraints

- No auto-publishing, no credentials in client code, and no Feishu backend.
- All dates and trigger times use Asia/Shanghai.
- GET confirmation pages are read-only; POST commits a decision.
- Preserve the existing login-code email path and all workspaces' data isolation.

## Review Focus

- Duplicate scheduler ticks must not send duplicate mail or generate duplicate drafts.
- A forwarded, expired, or already-used decision link cannot access another workspace or repeat an action.
- If SMTP or WeChat returns an uncertain result, preserve an inspectable status.
- A missing model, cover image, or verified activity facts cannot silently create a publication-ready draft.
- A restart after approval resumes work without losing the decision.

---

### Task 1: Calendar and preferences

**Files:** Create `server/reminderCalendar.mjs`, `server/reminders.mjs`; test `tests/reminders.test.mjs`.

**Interfaces:** `upcomingEvents(date,days)` returns dated event records; `createReminders({store,mail,origin,generate,clock})` exposes `settings`, `saveSettings`, `tick`, `decision`, `respond`, and `resume`.

- [ ] Write tests for upcoming events, opt-in, workspace scope, and one-send-per-event.
- [ ] Run the focused test and observe failure.
- [ ] Implement calendar and SQLite-backed preferences/deduplication.
- [ ] Run the focused test and observe success.

### Task 2: Shared email and confirmation

**Files:** Modify `server/mail-settings.mjs`, `server/app.mjs`; test `tests/reminders-api.test.mjs`.

**Interfaces:** Existing `mail.send(email,code)` remains; add `mail.sendMessage({to,subject,text,html})`. App exposes authenticated reminder settings and read-only decision GET plus confirming POST.

- [ ] Write tests proving OTP compatibility, no mutation on GET, single-use POST, invalid/expired links.
- [ ] Run tests and observe failure.
- [ ] Add shared SMTP sender and route wiring with no-store/no-referrer policies.
- [ ] Run tests and observe success.

### Task 3: Background draft and UI

**Files:** Modify `server/app.mjs`, `server/index.mjs`, `src/components/Settings.jsx`; create `src/components/ReminderSettings.jsx`; test `tests/reminders-draft.test.mjs`.

**Interfaces:** Approved reminder schedules existing article generation for the same workspace and saves a local draft for review. Server hourly tick starts on boot and resumes pending jobs.

- [ ] Write tests for one draft, same-workspace materials, restart, missing facts, and failure status.
- [ ] Run tests and observe failure.
- [ ] Implement drafting, scheduler, settings panel, and completion mail.
- [ ] Run tests and observe success.

### Task 4: Verification and handoff

**Files:** Modify `README.md` and deployment docs only as needed.

- [ ] Run full Node tests and Sites tests.
- [ ] Run the production build.
- [ ] Start the local server and inspect the Settings/reminder flow in a browser.
- [ ] Review diff and commit to `codex/seasonal-reminders`. Do not merge to `main` until the user accepts the preview.
