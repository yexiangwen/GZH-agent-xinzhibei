# Prototype Instructions

Run the local server yourself and open the preview in the browser available to this environment. Do not give the user server-start instructions when you can run it.

Before making substantial visual changes, use the Product Design plugin's `get-context` skill when the visual source is unclear or no longer matches the current goal. When the user gives durable prototype-specific design feedback, preferences, or decisions, record them in `AGENTS.md`.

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
