# 本地素材库自动同步 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 用户首次登记一个本地图片文件夹后，agent 每次打开时自动扫描并收录新图片及变更图片。

**Architecture:** 浏览器将目录句柄保存到 IndexedDB，并在 agent 页面启动且用户工作空间已登录后读取权限、递归扫描目录。前端只提交新增/变更图片内容和不含源路径的来源标识；本地 API 在当前工作空间中去重、复制、分类并保存。权限需要恢复时暂停扫描，用户点击操作恢复授权。

**Tech Stack:** React 19、浏览器 File System Access API、IndexedDB、Web Crypto、Express 5、Multer、Sharp、SQLite 现有 store。

**Spec:** `docs/superpowers/specs/2026-10-01-local-material-library-design.md`

## Global Constraints

- 图片时间优先来自 EXIF，其次来自原始文件名；不得以导入时间替代图片时间。
- 复制素材到 `.data/uploads`，保留源文件，不接受或保存绝对源路径。
- 目录句柄仅在页面有读取权限时使用；需要用户操作恢复授权时暂停扫描。
- 本地扫描不在 agent 关闭期间运行；云存储、多人权限和跨设备同步不在范围内。
- 不修改 `.openai/hosting.json`、`worker/index.js`、`scripts/prepare-sites-build.mjs` 或 `tests/sites-worker.test.mjs`。
- 按项目指令，不新增或运行自动化测试；用 build 与浏览器手动验证实现。

## Review Focus

- IndexedDB 中的句柄读出后返回 `prompt` 或 `denied`：启动时不能弹出无法响应的权限请求；显示可点击的恢复授权状态。
- 目录内混有非图片、损坏图片或超过 20 MB 的图片：逐项跳过/报告，不中断整轮扫描。
- 同一内容出现在多轮扫描或两个文件名下：按原始文件 SHA-256 去重，不重复分类。
- 同一路径图片内容发生变化：以新内容刷新对应素材，并重新提取时间和 AI 建议；已有草稿所引用的原素材必须仍能正确读取。
- 扫描途中关闭页面或 API 中断：已成功收录的图片保留，下次打开可继续，不能把中断当作全量成功。

---

### Task 1: 本地目录登记、授权与扫描模块

**Files:**
- Create: `src/localMaterialLibrary.js`

**Interfaces:**
- Produces: `registerMaterialDirectory() -> Promise<{name: string}>`；`getMaterialDirectoryStatus() -> Promise<'unregistered'|'granted'|'needs-permission'|'unsupported'>`；`requestMaterialDirectoryPermission() -> Promise<boolean>`；`scanMaterialDirectory(onFile: (entry: {file: File, sourceKey: string, contentHash: string}) => Promise<void>) -> Promise<{total: number, errors: Array<{name: string, message: string}>}>`。
- 保存 IndexedDB 数据库 `studio-local-materials`、对象仓库 `settings`、键 `directoryHandle`。
- `scanMaterialDirectory` 只返回 `.jpg/.jpeg/.png/.webp` 文件；递归遍历子目录，计算相对路径 SHA-256 来源键和文件内容 SHA-256，不返回绝对路径。

- [x] 实现 IndexedDB 打开、读取、保存目录句柄和最近同步摘要。
- [x] 实现浏览器能力检测、一次性目录登记及只读权限查询；权限恢复函数只由用户点击触发。
- [x] 实现递归扫描，逐项产出文件、来源键及内容哈希；遇到不可读子目录时记录单项错误并继续。
- [x] 确认浏览器端使用的依赖可被 Vite 打包，未引入 Node-only 模块。

### Task 2: 工作空间内自动收录、去重及更新

**Files:**
- Create: `server/materialStorage.mjs`
- Modify: `server/app.mjs`
- Modify: `server/index.mjs`
- Modify: `server/materials.mjs`
- Modify: `server/wechat.mjs`
- Modify: `server/store.mjs`（仅当需要新增按来源键查询/更新的 helper）

**Interfaces:**
- Consumes: 扫描器提交 `POST /api/materials/local-sync` 的 multipart 字段 `file`、`sourceKey`（64 位小写十六进制 SHA-256），不提交目录名或相对/绝对路径。
- Produces: 响应 `{status: 'created'|'updated'|'unchanged', asset}`；素材记录保存 `sourceKey` 和服务端计算的原始文件 `contentHash`。列表接口只向所属工作空间返回这些字段。

- [x] 为图片接收原始字节 SHA-256；保留现有 `ingestMaterial` 的 EXIF/文件名日期提取、图片规范化、本地副本逻辑和 AI 分类流程。
- [x] 增加按 workspace + sourceKey 的单图片同步处理，并按内容哈希去重及更新。
- [x] 增加本地存储实现及统一 save/read/remove 接口，素材处理、导出和公众号上传均通过适配器访问文件。
- [x] 若旧素材被草稿引用，保留该历史素材并让变更内容获得新的素材 ID。
- [x] 对上传类型、单文件 20 MB、工作空间容量沿用现有限制；本地同步使用独立的每小时 200 次限额，避免与手动上传共享 60 次额度；同步逐项处理错误。
- [x] 同步 API 复用当前工作空间认证，并验证客户端工作空间 ID 与会话一致。

### Task 3: 启动自动同步与素材库状态界面

**Files:**
- Modify: `src/App.jsx`
- Modify: `src/components/MaterialLibrary.jsx`
- Modify: `src/pages.css`
- Modify: `src/responsive.css`

**Interfaces:**
- Consumes: Task 1 的目录登记、状态、授权及扫描函数；Task 2 的 `POST /api/materials/local-sync` 响应。
- Produces: 用户可从素材库登记/更换本地文件夹；打开已有工作空间时自动扫描并逐项同步；页面显示最近扫描时间、扫描状态、已新增、已更新、未变化、跳过和失败数量。

- [x] 在 App 启动或登录已登录工作空间后检查目录句柄；权限有效时自动扫描并逐项同步；隔离工作空间并处理切换时的补扫。
- [x] 在素材库加入文件夹登记、更换、立即同步及状态摘要，不需要每次打开文件选择器。
- [x] 对需要授权状态显示重新授权操作；不支持目录句柄时保留手动上传入口。
- [x] 显示同步进度及逐项失败；保存最近完成摘要；源目录变更或文件消失不会删除素材副本。
- [x] 保持其他页面行为；生产构建通过，素材库页面已在浏览器预览。
- [x] 启动本地 API 和 Vite 开发服务器并打开浏览器预览。真实文件夹首次登记、重新打开扫描和授权恢复需用户选择文件夹后才能手动走通；此次未替用户打开文件选择器。

## Self-review

- Spec coverage: 目录登记与授权在 Task 1；自动扫描、逐项导入、去重/更新、存储接口、失败恢复与工作空间隔离在 Tasks 2–3；未来云存储仅保留接口边界，本次不实现云端。
- Step scan: 每个步骤是一项实现或核验动作；接口字段、状态值、限制数值与文件位置均已明确。
- Type consistency: 扫描器提供 `sourceKey` 和文件，服务端以 `sourceKey`/`contentHash` 返回 `created|updated|unchanged`，UI 负责同步和状态展示。
- Review Focus: 上述五种主要失败情形均对应 Task 1–3 的明确行为与手动核验。
- Proportion: 三个任务按浏览器存取、服务端持久化、UI 生命周期分层，均属于同一个本地自动同步功能。
