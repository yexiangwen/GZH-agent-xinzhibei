# Material Library Topic And Edition Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Upgrade only the material library and its article asset-selection handoff so workspace images receive AI topic metadata and image-derived dates, can be filtered by topic/year, and can be reviewed as automatic article recommendations.

**Architecture:** Extend the existing JSON material records with separate capture, event, and upload time fields plus persisted classification suggestions. Reuse the configured vision model for image descriptions/classification and the current workspace-scoped material store for retrieval. Keep the existing article generation and draft flows intact; add only an asset recommendation/review step before selected asset IDs enter the existing generation endpoint.

**Tech Stack:** React 19, Vite, Express 5, SQLite JSON records, existing compatible vision-model adapter.

**Spec:** `docs/superpowers/specs/2026-10-01-material-library-topic-editions-design.md`

## Global Constraints

- Only change the material library, image-material APIs/classification, and the minimum article asset-selection handoff required for the feature.
- Keep topic and image/event time as distinct searchable dimensions; do not require manually naming a “current edition.”
- Prefer EXIF capture time, then a date in the source filename; keep explicit event date and upload time separate. Never infer image/event time from upload time.
- Keep all image retrieval scoped to the current workspace.
- If vision is unavailable or classification is uncertain, save the upload and show pending/uncertain state; do not imply classification succeeded.
- Keep `.openai/hosting.json`, `worker/index.js`, `scripts/prepare-sites-build.mjs`, and `tests/sites-worker.test.mjs` intact.
- Do not modify drafts, inspiration calendar, settings, or unrelated creation/preview behavior.
- Do not add or run automated tests unless the user asks; verify the requested material-library behavior in the running browser preview.

## Review Focus

- Images without reliable EXIF or filename dates: leave image time unknown and expose a review/manual correction state.
- Vision unavailable or malformed response: preserve the image and expose a retry/manual classification state.
- “往期回顾” selects dates earlier than the newest available time period for the matched topic. “本届/今年” is a natural-language shortcut for that newest period, not a manual setting.
- Workspace isolation: recommendations must only include assets returned from the active workspace.

## Files

- Modify `server/materials.mjs` to extract EXIF capture time or a date in the original filename before image normalization and return structured image classification metadata.
- Modify `server/app.mjs` to persist upload classification, allow material metadata edits, and provide workspace-scoped recommendations while preserving existing API checks.
- Modify `src/components/MaterialLibrary.jsx` for topic branches, edition/time filters, visible timestamps, status labels, and metadata editing.
- Modify `src/components/Composer.jsx` and the minimum state/handler surface in `src/App.jsx` to show and review topic/time recommendations before generation.
- Modify `src/pages.css` and `src/responsive.css` only for the new material-library controls and cards.
- Do not modify `server/sample.mjs`; keep existing demo article and asset content unchanged.

### Task 1: Persist AI classification and distinct image times

**Files:** `server/materials.mjs`, `server/app.mjs`

**Interfaces:**
- Add `classifyImage(config, asset, directory) -> Promise<ClassificationResult>` in `server/materials.mjs`.
- `ClassificationResult` carries `summary`, hierarchical `topicPath` (for example `['上海大学', '体育节']`), `tags`, `eventName`, optional explicit `eventDate`, `confidence`, `status`, and `reviewReason`.
- Image material records retain `createdAt` as upload time and add `capturedAt` from EXIF or a date in the original filename (nullable), with the source recorded separately.
- `POST /api/materials` continues returning the saved material shape; no credentials or source data are returned beyond normal material fields.

- [ ] Read original image metadata before normalization; if EXIF time is absent, parse a full date from the original filename. Store time separately from `createdAt` and retain its source.
- [ ] Ask the configured vision model for factual description/topic/tag suggestions and only clearly visible event dates in JSON; require unknown/null for unsupported dates.
- [ ] Validate model fields, cap text/tag lengths, and mark malformed or unavailable classification as pending/failed without rejecting an otherwise valid upload.
- [ ] Add PATCH handling for the new topic, tags, event, edition, and date fields; mark user-confirmed edits as confirmed.
- [ ] Verify in the browser that a sample image upload remains available when vision is not configured and presents a pending classification state.

### Task 2: Browse topics, years, and dates in the material library

**Files:** `src/components/MaterialLibrary.jsx`, `src/pages.css`, `src/responsive.css`

**Interfaces:**
- Keep existing material props and selection callbacks.
- Add local filters for topic and image year (`YYYY`, `needs-review`) using persisted metadata.
- Continue filtering documents and terminology through the existing type tabs.
- Add `GET /api/material-topics -> { topics: Array<{ topicPath: string[], years: string[], latestDate: string | null }> }`, derived from image dates.

- [ ] Derive topic branches from stored `topicPath` values so a root search such as “上海大学” shows child branches such as “体育节” and “迎新活动”.
- [ ] Show dynamic year and needs-review filters; order image years newest first.
- [ ] Display clearly labeled event date, capture date, and upload date; omit unknown dates rather than reusing another timestamp.
- [ ] Extend the material editor with topic, tags, event, event date, and image date fields while keeping document behavior intact.
- [ ] Add empty, pending, and failed classification states scoped to the library; do not alter other navigation pages.
- [ ] Verify filtering and editing on desktop and narrow viewport using the running preview.

### Task 3: Recommend and review images from the writing request

**Files:** `server/app.mjs`, `src/App.jsx`, `src/components/Composer.jsx`

**Interfaces:**
- Add a workspace-scoped `POST /api/materials/recommend` taking `{ prompt: string }` and returning `{ assets: Material[], scope: 'latest' | 'history' | 'any', topicPath: string[] | null }`.
- Recommendation uses stored topic/event/date/description metadata; “往期/历届/回顾” restricts results to dates before the newest available year, while “本届/今年” selects that newest year.
- Existing `POST /api/generate` continues to receive confirmed `assetIds` and retains its workspace validation.

- [ ] Implement deterministic topic/time-scope retrieval and rank matches by topic, event name, tags, and description; limit recommendations to four images.
- [ ] Add only the minimum composer state to request recommendations from the entered prompt and display the returned images with date labels.
- [ ] Allow removing a recommendation and opening the existing material picker to replace or add images.
- [ ] Send only the reviewed IDs through the existing generation path; if there are no matches, show an empty recommendation state and preserve manual selection.
- [ ] Verify “体育节往期回顾” and “最新体育节” recommendations only show matching workspace images and can be adjusted before generation.

### Task 4: Preview and scope check

**Files:** material-library feature files only.

- [ ] Start the local app and open the current feature branch preview in the in-app browser.
- [ ] Inspect the material-library page at desktop and mobile widths; confirm other navigation pages keep their existing layout and behavior.
- [ ] Confirm the changes are limited to the material-library feature and its necessary image-selection handoff; leave generated dependency artifacts unstaged.
