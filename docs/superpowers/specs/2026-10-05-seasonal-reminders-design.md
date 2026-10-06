# Seasonal publishing reminders

## Goal

Help each opted-in workspace owner prepare timely WeChat articles from their own verified materials. The email decision authorizes draft creation only; it never publishes an article.

## User flow

The owner enables reminders in Settings, selecting festivals and/or solar terms. The server checks the next events in Asia/Shanghai every hour, sends at most one suggestion per workspace and event seven days before its date, and catches up after short downtime before the event passes. The email contains the event, date, suggested angle, and links for “Generate a draft” and “Skip this time”. A link opens a read-only confirmation page. A POST records the one-time choice. Skipping stops there. Approval queues background drafting and shows its status. A completion email links to the saved draft or explains why drafting could not proceed.

## Content and safety

The first version uses a small curated event list plus the project's existing `lunar-javascript` solar-term calculation. User-specific recurring events can follow later. The owner can opt out. Drafting uses material from that workspace only, prioritizing matching confirmed topics. Uncertain photos and missing activity facts must not become asserted facts. If evidence is insufficient, save a local draft with explicit missing facts or report what must be supplied. The email action saves a local draft for review; syncing it to WeChat remains an explicit action in the application. The user reviews and publishes manually.

## Delivery and durability

Reuse the SMTP configuration and transport used by login codes. Keep the reminder sender separate from OTP semantics. Store preferences, reminder state, token hashes, send attempts, and draft links in SQLite. Never put API or SMTP credentials in mail links. A unique workspace/event/year key prevents duplicate messages; a unique reminder-to-draft link prevents duplicate generation. Restart resumes queued approvals and checks due events. Ambiguous SMTP or WeChat results remain visible for manual review rather than blindly retrying. The decision token expires and grants only the single reminder action. GET never mutates state; POST confirms. Responses use no-store and no-referrer policies.

## Scope and acceptance

First release supports email only, festival and solar-term categories, a seven-day lead, one reminder per event, approve/skip, background local draft generation, and status reporting. No automatic publication, no Feishu integration, and no AI call merely to decide when to remind. Tests cover calendar boundaries, opt-in, deduplication, expiry, safe GET, one-time POST, workspace isolation, server restart, and drafting failure. Merge to main only after build and tests pass and the user accepts the preview.
