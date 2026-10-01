# Prototype Instructions

Run the local server yourself and open the preview in the browser available to this environment. Do not give the user server-start instructions when you can run it.

Before making substantial visual changes, use the Product Design plugin's `get-context` skill when the visual source is unclear or no longer matches the current goal. When the user gives durable prototype-specific design feedback, preferences, or decisions, record them in `AGENTS.md`.

For the material library, classify images by AI-generated topic (including activities, products, and ordinary objects) and reliable image time. Prefer EXIF capture time, then a date parsed from the original filename; keep event date and upload time separate, and never use upload time as a substitute for image time. At upload, AI should suggest labels and metadata; uncertain topics or dates remain unconfirmed until reviewed. The local-first library imports a user-selected folder by copying supported images into the app-managed local directory; do not monitor the source folder or save absolute local paths. Keep file access behind a storage interface so a future cloud object store and shared workspace can replace the local implementation. During article creation, recommend images from the current workspace based on requested topic and time scope, and let the user review the selection.

When implementing from a selected generated mock, treat that image as the source of truth for layout, component anatomy, density, spacing, color, typography, visible content, and hierarchy.

Build app UI in `src/`. Keep `.openai/hosting.json`, `worker/index.js`, `scripts/prepare-sites-build.mjs`, and `tests/sites-worker.test.mjs` intact so the same local prototype can be handed to Sites. Before a Sites handoff, run `npm run build` and `npm run test:sites`; the build must leave `dist/client/index.html`, `dist/server/index.js`, and `dist/.openai/hosting.json`.
