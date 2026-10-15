# Prototype Instructions

Run the local server yourself and open the preview in the browser available to this environment. Do not give the user server-start instructions when you can run it.

Before making substantial visual changes, use the Product Design plugin's `get-context` skill when the visual source is unclear or no longer matches the current goal. When the user gives durable prototype-specific design feedback, preferences, or decisions, record them in `AGENTS.md`.

For the material library, classify images by AI-generated topic (including activities, products, and ordinary objects) and reliable image time. Prefer EXIF capture time, then a date parsed from the original filename; keep event date and upload time separate, and never use upload time as a substitute for image time. At upload, AI should suggest labels and metadata; uncertain topics or dates remain unconfirmed until reviewed. Let the user register a local folder once, then automatically scan for new or changed images whenever the agent page opens. Save a restorable browser directory handle; if browser permission needs renewal, pause scanning and offer a clear reauthorization/re-registration flow. Copy discovered images into app-managed local storage, preserve source files, and do not store or accept arbitrary source paths. Do not claim background watching while the agent is closed. Keep file access behind a storage interface so a future cloud object store and shared workspace can replace the local implementation. During article creation, recommend images from the current workspace based on requested topic and time scope, and let the user review the selection.

For the current low-cost deployment, use SQLite metadata and app-managed local files as the material library's default backend. Keep the Aliyun OSS/RDS adapter available for a later switch; do not require Aliyun credentials to run the SQLite mode.
For the Tencent Cloud Lighthouse Linux trial, serve the existing `/materials` page and API from one continuously running server at `https://gzh.101-33-35-233.sslip.io`, with SQLite and app-managed files on a persistent server volume. Keep the Aliyun adapter available for a later switch, but remove the former Feishu backend and temporary sharing path from this final cloud-server branch. Protect the shared demo workspace behind HTTPS access authentication, and verify uploads in real desktop and mobile browsers before claiming cross-device reliability. The `sslip.io` hostname is a temporary test domain; a later owned domain can replace it without moving the SQLite data volume.

For the current material-library iteration, keep AI classification low cost. Save uploads before background classification, process one image at a time, and leave old images untouched until a user explicitly requests reclassification. Preserve clear image-time and topic-review filters, safe bulk selection and deletion, and readable mobile cards. The isolated local mode may omit AI, but the shared cloud workflow requires automatic classification of newly uploaded images.
For the shared cloud workflow, local desktop pages from `main` must proxy their material API to the authenticated Tencent HTTPS backend by default, so a new upload enters the server's AI classification queue without collaborators supplying a model API key. Offer an in-page way to enter the shared website password if browser HTTP authentication does not appear. Mobile browsers use the same HTTPS site directly. `npm run start:local` is the explicitly separate SQLite workspace, and the UI must make that distinction clear. Never put the server's model API key in Git, client code, or collaborator handoff files. The model connection check must exercise an image request when a vision model is selected, and model IDs must match the TokenHub API Key's authorized service.
Allow selecting multiple files in one upload with visible progress and partial-failure feedback. On image cards, show only the topic below the image; keep filenames and all dates in the opened image details. Search images primarily by topic, and let users create or correct topic names manually when AI classification is wrong.
Allow desktop users to upload an already organized image folder. Use meaningful folder names as the initial topic, skip generic folders such as “照片” and year-only folders, and keep the original image-time rules. Every newly uploaded image must still enter the AI classification queue when the shared vision model is available. Preserve the folder topic if AI proposes a different one, show both in image details, and mark the conflict for review. Registered local-folder scans should apply the same topic rule to new images. Manual topic corrections take precedence over both folder and AI suggestions. Mobile users continue to have batch photo upload even where folder selection is unavailable.
Make the desktop folder-upload action visually distinct from ordinary file upload. Explain that users select or enter the desired folder and confirm it in the system picker, without selecting individual photos; a file picker that leads users to click photos is confusing.
For one-time folder uploads in browsers that support the File System Access API, open the explicit directory picker and read nested image files recursively; keep the legacy directory input as a compatibility fallback.
Let users find material by one exact image date as well as by year. Keep exact-date, year, and missing-time selections mutually exclusive and label the date source clearly.

Give the material library a direct mobile web entry at `/materials` so a future WeChat Mini Program can embed it with `web-view`. Mobile users browse and filter the same server-side workspace and upload supported images from their phone; automatic local-folder scanning remains a desktop browser capability. The production entry must use the authenticated HTTPS site on the single server holding the SQLite database and uploads.

On both desktop and mobile, show an obvious uploading indicator while a material is being sent and a clear success or actionable failure message afterward. If a temporary connection drops and the upload result is uncertain, ask the user to refresh the material list before retrying to avoid duplicates.
After a user selects a folder, keep the reading and per-image upload progress visible even if the material page is scrolled; report completion or partial failure clearly.
For a one-time folder upload, include supported PDF, DOCX, TXT and MD documents alongside images. Show the documents in the 文档 tab with their folder topic. Keep registered local-folder automatic scans limited to images.
Verify shared uploads with a real desktop browser as well as a phone; command-line requests alone do not establish browser compatibility.

When implementing from a selected generated mock, treat that image as the source of truth for layout, component anatomy, density, spacing, color, typography, visible content, and hierarchy.

Build app UI in `src/`. Keep `.openai/hosting.json`, `worker/index.js`, `scripts/prepare-sites-build.mjs`, and `tests/sites-worker.test.mjs` intact so the same local prototype can be handed to Sites. Before a Sites handoff, run `npm run build` and `npm run test:sites`; the build must leave `dist/client/index.html`, `dist/server/index.js`, and `dist/.openai/hosting.json`.

## Product decisions · 2026-10-01

The core article workflow must use the configured model to interpret a company promotion request, identify the intended product, retrieve matching facts and images from the workspace material library, compose and lay out the article, place the company logo appropriately, and append configured shop links, QR codes and sales contacts. Treat the Wencup thermos promotion as the baseline acceptance scenario. Product specifications and company contact details must come from verified supplied records; ambiguous product matches need clarification. Coordinate the material-library contract with the other member rather than rebuilding their subsystem.

Use provider-specific dropdowns for writing and optional vision models instead of manual model ID inputs. Show readable model names, save exact API IDs, allow no vision model, and preserve previously saved custom model IDs as selectable options.

Allow manual editing of article titles, digests, section headings and body text using the existing visual style. Saving updates local drafts and recomputes content risks. Editing a synced article creates a separate local draft and preserves the original WeChat record. Keep existing material references and missing-fact reminders during text editing.

Model settings support Anthropic, OpenAI, DeepSeek and GLM with separately saved API keys, root URLs, writing models and optional vision models. Users choose one active provider. Save encrypted credentials per workspace on the server, never echo keys, and apply settings without restart. Support compatible custom proxy URLs and distinguish saved configuration from a successful real connection test.

## Product decisions · 2026-10-03

Complete real email verification login with a local server SMTP configuration form and connection test. SMTP is server-wide, with encrypted credentials that never return to the browser and changes applied without restart. Restrict configuration to direct localhost access. Keep account workspaces isolated and distinguish saved SMTP configuration, successful connection verification, and actual receipt of a login code.

SMTP configuration and connection testing are developer-only operations. Do not render the mail-service configuration panel or SMTP setup instructions in user-facing settings or login flows. Preserve existing server configuration and email verification login.

The intended audience is ordinary end users accessing one shared deployed application and backend. The developer configures the sending mailbox once on that server; users only request and verify codes. Publishing a Git branch or opening another local checkout does not constitute deployment. Use live mode for the public application and persist account data and uploads on the deployed backend.

For the current development stage, continue building and testing locally without a cloud server. Defer public deployment until the developer has a server; do not require hosting setup to continue product work. Keep the ordinary-user email login flow and developer-only SMTP configuration while preserving a path to a shared server deployment later.

## Deployment decisions · 2026-10-03

The developer subsequently provisioned Tencent Cloud Lighthouse in China Hong Kong, Ubuntu 24.04, IPv4 101.33.35.233. The shared app is deployed under /opt/gzh-agent-5bd2a1a with the gzh-agent systemd service and gzhstudio user. Caddy serves the temporary HTTPS hostname gzh.101-33-35-233.sslip.io and proxies to 127.0.0.1:4174. Public /api/mail-settings routes return 404. Use APP_MODE=live and TRUST_PROXY=loopback behind that same-server proxy; keep credentials on the server. Preserve the deployment and data when continuing local development. The local-only phase above is historical, not a restriction on this now-authorized shared deployment.

## Seasonal reminders · 2026-10-06

Let signed-in users opt in to festival and solar-term suggestions sent to their login mailbox through the existing SMTP service. The email decision link opens a read-only confirmation page; a one-time POST can approve or skip. Approval creates a local article draft from that workspace's relevant verified materials, with missing facts flagged for review. Do not automatically sync or publish it to WeChat from an email action. Keep reminder state and settings in SQLite, prevent duplicate sends, and resume queued drafts after restart.
Festival reminders are the default. When two festivals are close together, suggest one combined theme that uses both elements, such as Mid-Autumn Festival and National Day. Solar terms remain an optional separate category; do not label combined holidays as solar terms.
For real email testing, a signed-in user may send a rate-limited test message only to their own login address through the server's existing SMTP configuration. The local simulated preview must clearly distinguish its mailbox from real delivery.

## Product decisions · 2026-10-07

A verified email account owns one persistent workspace and its material library. Uploads, topic lists, file downloads, edits, deletion, recommendations and generated drafts must stay within that workspace. Switching accounts clears the previous account's materials from the page before loading the next account. Do not reassign existing materials between accounts automatically; the shared demo account remains a separate demo-only workspace.

## Article creation · 2026-10-08

When a user asks for an article about a material-library topic, such as an annual meeting, the first generate action should automatically find matching images in the active material library, use their AI or folder topic and available descriptions as writing context, and place relevant images in the draft. Show the selected images for review before sending the article to WeChat. Do not require a second prompt submission to apply the recommendations, and do not invent activity facts absent from the materials.

## Product decisions · 2026-10-08

An email account may create or join multiple material libraries using a one-time invitation code, and switch between them. A joined library shares its images and documents with members, including uploads and editing; drafts, model settings, and seasonal reminders remain private to each email account. Keep each account's existing material library as its personal library and never move old materials automatically. Remember the selected library per account, clear old material state when switching, and retain the source library on generated drafts so their images remain available later.

Seasonal reminder email has one actionable link, “接受”, which opens a read-only confirmation page before draft generation. “忽略” is an informational choice that needs no click and causes no navigation; the same event is not resent.

## Article images and material search · 2026-10-08

Automatic article image candidates use the requested count or length as an advisory ceiling (for example, around six for 800 Chinese characters and twelve for 2000), with a maximum of sixteen automatic images within the twenty-material limit. Prefer different supported scenes across the activity process and suppress identical or visually similar pictures; never fill a quota with duplicates or invent an activity process. Preserve manual reference choices, topic and reliable image-time boundaries, and review before WeChat sync. Existing images may receive transient local visual fingerprints without AI reclassification or changing their stored topics.

Image counts are advisory ceilings, including explicit counts; use fewer or no images when relevant distinct material or natural paragraph slots are unavailable. Never split or expand prose just to fill an image quota. Deduplicate cover and all body placements for both automatic and manual selections while retaining manual reference materials. At generation, a configured vision model may inspect a bounded shortlist of compressed images from the active library, identify visible content, irrelevant pictures and duplicate scenes, and pass transient evidence to the writer. Do not persist this as reclassification, guess missing facts, or make vision availability a requirement for writing; degrade to existing metadata with a clear review status.

Material search should support partial words, common aliases, small typos, tags, descriptions and document contents, with current topics ranked first. Offer an explicit AI search action for natural-language descriptions using the configured writing model and only the active material library. Do not invoke a model on every keystroke, reclassify old photos, modify materials through search, or use upload time as image time. Preserve filters and clear stale results and bulk selections when search or library context changes.

Material search must recognize the existing event-topic shorthand “125”, “12.5”, “12·5”, “12月5日” and “十二五” without requiring the user to enter a complete topic name. Match these as topic/metadata aliases rather than confirmed capture dates. Avoid fuzzy numeric matches against unrelated filename years. Do not place `set -e` directly in deployment commands intended for an interactive SSH terminal; use explicit `&&` failure stops so a missing file does not close the user's session.

## Article image replacement · 2026-10-11

Allow users to replace an existing cover or body image directly from the article preview with a searchable material picker. Only change that image slot; preserve title, digest, all prose, verified references and missing-fact reminders. Use the draft's source material library and current topics, with its requested reliable image-time scope; relative years refer to the draft creation year. Check identical and visually similar images against all other placements again when saving. Do not call a model or reclassify materials for manual replacement. Save locally and retain review before WeChat sync. A synced article creates a new local draft with the original WeChat record preserved; syncing and uncertain drafts cannot change. Reject stale versions and lost library permissions after asynchronous material/file checks.

## Creation UI visual alignment · 2026-10-12

The first UI refinement pass unifies the existing 新建文章 screen, using its current green style as the visual reference. Align conversation content and input gutters, use a consistent responsive type and spacing scale, and align the input/publish action areas and button sizes. Keep existing article, material, editing, image replacement and sync behavior. Preserve all referenced-material cards on narrow desktop screens; let toolbars wrap on small phones without horizontal overflow. Scope these styles to article creation so the material library and other pages retain their current layout.

## Login UI · 2026-10-13

Use a shadcn-inspired restrained card and muted backdrop for login, adapted to the existing green brand rather than copied wholesale. Keep the existing email OTP behavior and its server calls intact. For now, present only email verification login; do not show a phone-login entry or any SMS configuration until a compliant sender and product decision are in place. Keep the login design scoped to the auth dialog and responsive on phones.

## Material library folders · 2026-10-13

Use independent green desktop folder icons with centered names and counts, inspired by the supplied operating-system folder reference. The user explicitly prefers a desktop file-manager layout over category cards. The default library view shows image/document/terminology folders; opening a folder shows its contents, with larger image thumbnails and file icons for documents. Search, active filters and bulk management can show all relevant materials in separate type sections. Category folders filter the current library without moving stored files. Preserve the compact material picker and existing upload, image-time, AI search and bulk-selection controls. Add restrained hover feedback and honor reduced-motion preferences.

## Login entry and code lifetime · 2026-10-13

Automatically open the email-login dialog after startup for unsigned users, including the local demo account. Preserve valid verified-email sessions so signed-in users enter the workspace directly. Email login codes expire after exactly one minute on the server; show the remaining time and keep resend disabled until the cooldown ends. Include an obvious “重新发送” action and a missed-mail hint in the login panel. Update email copy alongside the UI, clear the entered code after a new request, and keep the existing seven-day session lifetime and developer-only SMTP setup.

On 新建文章, show 登录 and 邀请码 as a prominent pair of equal-sized adjacent buttons above the creation panes, outside the scrolling conversation. Keep both visible on phones. Verified accounts show a signed-in/switch-account label. The invitation button opens the existing material-library invite/join flow with the join field first; unsigned and demo users authenticate by email first, then continue to that dialog. Cancelling login cancels that pending continuation. Do not generate invitations or join a library merely by opening the dialog.

## Tencent update packaging · 2026-10-15

The more recent handoff and terminal screenshots identify the current application as Docker under `/home/ubuntu/GZH-agent-xinzhibei/deploy/tencent`, commonly `tencent-app-1` with host port 4175 and the existing material data volume. Treat the earlier `/opt/gzh-agent-5bd2a1a` systemd record as historical and confirm the current directory/container before updating. For the UI release, provide the source from merged main and preserve server `.env`, Caddyfile, Compose/override files, session secret and persistent data. Keep credentials and local data out of release ZIPs; publishing Git commits is separate from the user's manual deployment.

Source ZIPs must carry Unix permissions (ordinary files 0644, executable files 0755); Python ZipFile defaults produced 0600 and caused a confirmed Linux EACCES on /app/server/index.mjs. Use scripts/package-tencent-release.py and verify_tencent_release.py for subsequent Tencent source releases. Keep COPY --chown=node:node for application source and USER node in the Dockerfile. Verify startup-file readability as that user before recreating the application; build success alone does not confirm service startup. Do not repair this by running the application as root or changing the persistent data volume permissions.

The app Dockerfile is `deploy/tencent/Dockerfile`, not a root-level `Dockerfile`. Verify backup input paths before deployment and use the actual nested path in source backup commands.

## Contextual online article images · 2026-10-15

The user approved exploring automatic online images for requested seasonal or expressive elements, with candidate review and replacement. Prioritize natural semantic connections between an image and its adjacent article text. Keep actual product and activity images from verified library materials primary. Do not insert decorations merely because a broad keyword matches, fill image quotas, expand prose for pictures, or imply that an online illustration records the user's real activity. Preserve factual grounding and image deduplication. Source availability and failure must be visible; failures must not block the original article workflow. Provider and implementation details remain subject to the written design review.

The user clarified that product/activity facts must come from user-uploaded records; online search is for seasonal illustrations, expressive pictures and similar visual elements only. Do not use web trends, image descriptions or model memory to fill missing specifications. Keep “资料不足”, “本次资料没有收录”, “待审核” and similar editorial disclosures out of the publishable title, digest, headings and body. Put necessary missing facts and optional review notes in the existing review UI outside the article, labeled 待审核, preserve them through editing, and never invent facts merely to remove a disclosure. Do not silently rewrite saved historical drafts.
