# Prototype Instructions

Run the local server yourself and open the preview in the browser available to this environment. Do not give the user server-start instructions when you can run it.

Before making substantial visual changes, use the Product Design plugin's `get-context` skill when the visual source is unclear or no longer matches the current goal. When the user gives durable prototype-specific design feedback, preferences, or decisions, record them in `AGENTS.md`.

For the material library, classify images by AI-generated topic (including activities, products, and ordinary objects) and reliable image time. Prefer EXIF capture time, then a date parsed from the original filename; keep event date and upload time separate, and never use upload time as a substitute for image time. At upload, AI should suggest labels and metadata; uncertain topics or dates remain unconfirmed until reviewed. Let the user register a local folder once, then automatically scan for new or changed images whenever the agent page opens. Save a restorable browser directory handle; if browser permission needs renewal, pause scanning and offer a clear reauthorization/re-registration flow. Copy discovered images into app-managed local storage, preserve source files, and do not store or accept arbitrary source paths. Do not claim background watching while the agent is closed. Keep file access behind a storage interface so a future cloud object store and shared workspace can replace the local implementation. During article creation, recommend images from the current workspace based on requested topic and time scope, and let the user review the selection.

For the current low-cost deployment, use SQLite metadata and app-managed local files as the material library's default backend. Keep the Aliyun OSS/RDS adapter available for a later switch; do not require Aliyun credentials to run the SQLite mode.
Keep the optional Feishu Bitable and attachment adapter for low-cost shared material trials. It is a storage backend, not a website host: switching to Feishu must not imply that a temporary tunnel URL becomes stable. Never put Feishu credentials in client code or collaborator handoff files.

For the current material-library iteration, defer connecting AI classification. Prioritize everyday management: clear image-time and topic-review filters, safe bulk selection and deletion, and readable mobile cards.
Let users find material by one exact image date as well as by year. Keep exact-date, year, and missing-time selections mutually exclusive and label the date source clearly.

Give the material library a direct mobile web entry at `/materials` so a future WeChat Mini Program can embed it with `web-view`. Mobile users browse and filter the same server-side workspace and upload supported images from their phone; automatic local-folder scanning remains a desktop browser capability. The production entry must use the authenticated HTTPS site on the single server holding the SQLite database and uploads.

For the immediate two-device prototype, the user wants to send a single handoff file to a collaborator using Codex. The collaborator must see the existing shared materials and upload an image from another network; this computer must then show the new image. Until the formal cloud service is ready, expose only material viewing and image upload through a temporary token-protected link. Do not expose articles, drafts, settings, deletion, or the full demo workspace. This is a short test, not the long-term Mini Program backend.

When implementing from a selected generated mock, treat that image as the source of truth for layout, component anatomy, density, spacing, color, typography, visible content, and hierarchy.

Build app UI in `src/`. Keep `.openai/hosting.json`, `worker/index.js`, `scripts/prepare-sites-build.mjs`, and `tests/sites-worker.test.mjs` intact so the same local prototype can be handed to Sites. Before a Sites handoff, run `npm run build` and `npm run test:sites`; the build must leave `dist/client/index.html`, `dist/server/index.js`, and `dist/.openai/hosting.json`.
