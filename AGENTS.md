# Prototype Instructions

Run the local server yourself and open the preview in the browser available to this environment. Do not give the user server-start instructions when you can run it.

Before making substantial visual changes, use the Product Design plugin's `get-context` skill when the visual source is unclear or no longer matches the current goal. When the user gives durable prototype-specific design feedback, preferences, or decisions, record them in `AGENTS.md`.

For the material library, classify images by AI-generated topic (including activities, products, and ordinary objects) and reliable image time. Prefer EXIF capture time, then a date parsed from the original filename; keep event date and upload time separate, and never use upload time as a substitute for image time. At upload, AI should suggest labels and metadata; uncertain topics or dates remain unconfirmed until reviewed. Let the user register a local folder once, then automatically scan for new or changed images whenever the agent page opens. Save a restorable browser directory handle; if browser permission needs renewal, pause scanning and offer a clear reauthorization/re-registration flow. Copy discovered images into app-managed local storage, preserve source files, and do not store or accept arbitrary source paths. Do not claim background watching while the agent is closed. Keep file access behind a storage interface so a future cloud object store and shared workspace can replace the local implementation. During article creation, recommend images from the current workspace based on requested topic and time scope, and let the user review the selection.

For the current low-cost deployment, use SQLite metadata and app-managed local files as the material library's default backend. Keep the Aliyun OSS/RDS adapter available for a later switch; do not require Aliyun credentials to run the SQLite mode.
Keep the optional Feishu Bitable and attachment adapter for low-cost shared material trials. It is a storage backend, not a website host: switching to Feishu must not imply that a temporary tunnel URL becomes stable. Never put Feishu credentials in client code or collaborator handoff files.
For the Tencent Cloud Lighthouse Linux trial, serve the existing `/materials` page and API from one continuously running server at `https://gzh.101-33-35-233.sslip.io`, with SQLite and app-managed files on a persistent server volume. Keep Feishu and Aliyun adapters available. Protect the shared demo workspace behind HTTPS access authentication, and verify uploads in real desktop and mobile browsers before claiming cross-device reliability. The `sslip.io` hostname is a temporary test domain; a later owned domain can replace it without moving the SQLite data volume.

For the current material-library iteration, keep AI classification optional and low cost. Save uploads before background classification, process one image at a time, and leave old images untouched until a user explicitly requests reclassification. Preserve clear image-time and topic-review filters, safe bulk selection and deletion, and readable mobile cards.
Allow selecting multiple files in one upload with visible progress and partial-failure feedback. On image cards, show only the topic below the image; keep filenames and all dates in the opened image details. Search images primarily by topic, and let users create or correct topic names manually when AI classification is wrong.
Let users find material by one exact image date as well as by year. Keep exact-date, year, and missing-time selections mutually exclusive and label the date source clearly.

Give the material library a direct mobile web entry at `/materials` so a future WeChat Mini Program can embed it with `web-view`. Mobile users browse and filter the same server-side workspace and upload supported images from their phone; automatic local-folder scanning remains a desktop browser capability. The production entry must use the authenticated HTTPS site on the single server holding the SQLite database and uploads.

For the immediate two-device prototype, the user wants to send a single handoff file to a collaborator using Codex. The collaborator must see the existing shared materials and upload an image from another network; this computer must then show the new image. Until the formal cloud service is ready, expose only material viewing and image upload through a temporary token-protected link. Do not expose articles, drafts, settings, deletion, or the full demo workspace. This is a short test, not the long-term Mini Program backend.
On both desktop and mobile, show an obvious uploading indicator while a material is being sent and a clear success or actionable failure message afterward. If a temporary connection drops and the upload result is uncertain, ask the user to refresh the material list before retrying to avoid duplicates.
Verify shared uploads with a real desktop browser as well as a phone; command-line requests alone do not establish browser compatibility. For this temporary Cloudflare link, offer a Windows browser entry that bypasses a desktop proxy without changing system-wide proxy settings when proxy-mediated uploads hang.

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
