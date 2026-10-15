# Contextual online article images Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** 根据用户要求为已有文章补充自然衔接的网络示意图，事实始终来自用户上传资料，核查事项不进入正文。

**Architecture:** 复用 materialRepository、storage、草稿图片 ID 和现有换图权限检查。独立模块处理来源、受限下载与文章匹配；所有外部请求均在服务端，下载的候选不直接成为文章事实。先完成正文质量修复，再按顺序实现网络功能。

**Tech Stack:** Node.js、Express、React、Vite、SQLite、sharp、node:test；保留 Aliyun 存储适配。

**Spec:** [2026-10-15-contextual-online-images-design.md](../specs/2026-10-15-contextual-online-images-design.md)

## Global Constraints

- 事实仅以用户上传可靠资料为依据；联网只用于视觉元素，不返回网页研究资料供正文编写。
- 两组查询、六张候选、默认最多采用两张网络图；零张可成功。全部图片继续受自动十六图/二十素材上限约束。
- 单图最多 8 MiB、40 MP；仅静态 JPEG/PNG/WebP。搜索每组 8 秒、下载合计 15 秒、视觉与匹配合计 30 秒、补图总计 65 秒。
- 下载只允许 Commons API 返回的 HTTPS upload.wikimedia.org 地址；不得接受任意模型或客户端 URL，不允许重定向及私网目标。
- 只支持可明确核验的 CC0 或公共领域，无冲突/额外限制；其他许可和来源不允许用户绕过。
- 网络图为 illustration，不能证明产品参数、活动现场和日期；不以检索/网站上传时间填入拍摄时间。
- 保留原文、人工选图和本地素材优先级；网络图进入草稿后必须人工检查再同步。
- API、缓存、候选、导入、换图全部检查账户、源库与版本；禁止把真实密钥和用户数据加入测试或打包。

## Review Focus

1. 修复缺料说明时不能丢失必要缺失事实、原封面或素材引用；Task 1 已覆盖。
2. 来源页面许可字段含 HTML、矛盾条件或过期记录时，不能凭关键词认定可用；Task 2 测试权威元数据与导入时复核。
3. 两个同时确认或生成的请求不能绕过库容量、重复下载/保存或替换过期草稿；Task 4 覆盖库级锁和幂等复核。
4. 一张漂亮但不相关的图、仅匹配“中秋”的图片不能排入产品参数段落；Task 3 覆盖严格图位和无视觉降级。
5. 超时/取消必须终止后续下载与模型请求，不能残留素材或自动同步；Tasks 2、4、5 分别测试 transport 取消、导入清理及前端过期状态。

## Task 1: 正文与审核事项分离（本轮独立修复）

Files: `server/articleEditorial.mjs`、`server/providers.mjs`、`server/domain.mjs`、`src/components/Composer.jsx`、`tests/article-editorial-review.test.mjs`。

Interfaces: `articleEditorialNotes(article) -> {location,text}[]`；`writingMaterial(asset) -> writingContextMaterial`；文章新增可选 `reviewNotes: string[]`，每项最多 300 字、最多 30 项。保持 `generateArticle(config,input)` 接口兼容。

- [x] 先写并运行失败测试：实际导出中的缺料说明触发修复；标题和摘要同样检查；真实产品局限不误伤；网络热点不进入事实上下文。
- [x] 完成一次受限修复，保留原封面、章节图位、原引用、missingFacts 和 reviewNotes；再次命中或结构变化返回 `article_needs_review`，不保存新稿。
- [x] API 测试断言生成后核查事项在 `risks` 的“待审核”项中，手动编辑不能通过提交空数组清除，HTML 不包含核查说明。
- [x] 完整回归、构建及真实浏览器检查后提交独立修复。

## Task 2: 来源核验与受限下载

Create: `server/onlineImageSources.mjs`、`server/onlineImageFetch.mjs`、`tests/online-image-sources.test.mjs`、`tests/online-image-fetch.test.mjs`。

Interfaces: `searchOnlineImages({queries,signal,tavilyKey,transport}) -> OnlineCandidate[]`；candidate 含 `sourceId,title,sourcePageUrl,imageUrl,creator,licenseId,licenseUrl,description,width,height,mime`。`readOnlineImage(candidate,{signal,transport}) -> {buffer,mime,contentHash,visualFingerprint}`，返回标准化 JPEG。transport 由服务端注入，HTTP 请求使用受控 DNS 解析与固定连接，不从请求体接收。

- [x] 写失败测试：最多两查询/六候选；HTML 元数据纯文本化；未知许可、BY/SA/NC/ND、矛盾授权和限制标记均排除；复核时变更许可不可导入。
- [x] 实现 Commons API 查询和 imageinfo 规范化；首版直接查询 Commons，Tavily 热点功能保持独立（见 ledger Ruling）。
- [x] 写失败测试：单图 8 MiB 边界与超限流取消、40 MP、错误 MIME、GIF/SVG/HTML、透明 PNG 白底合成、302、DNS 私网和变更、总预算取消；不得转发 cookie 或密钥。
- [x] 实现 allowlist、固定解析结果、响应体上限与 sharp 解码；分别运行上述两个测试文件至全绿，然后提交。

## Task 3: 视觉需求与段落匹配

Create: `server/articleOnlineImages.mjs`、`tests/article-online-image-matching.test.mjs`。Modify: `server/providers.mjs`，仅增加可选内部辅助结果，不改变已有 parseArticle 的引用校验。

Interfaces: `planOnlineNeeds(config,{prompt,article,enabled,signal}) -> {sectionIndex,query,purpose}[]`；`matchOnlineImages(config,{article,needs,candidates,images,signal}) -> {sectionIndex,candidateId,reason}[]`。只允许真实章节和服务端候选 ID；返回空数组表示没有自然图位。

- [x] 写失败测试：开关关闭/普通参数文章零搜索；两查询上限；产品段落不能因泛词匹配选月亮；未知章节/ID/URL拒绝；无视觉模型返回仅可手动审阅候选；第二张近似图排除。
- [x] 让写作模型在初次生成时给出可选视觉需求；没有辅助字段时不自动搜索，不为收集查询再加一次模型调用。辅助字段单独校验，不进入正文事实。
- [x] 实现候选视觉核对与仅图片位置的匹配调用；共享 30 秒预算。匹配过程不能改 title/digest/sections.text、missingFacts、原引用或已有图片。
- [x] 运行测试断言原文章字段逐项相等，零图不扩写不拆段，封面与正文去重；通过后提交。

## Task 4: 持久化和换图 API

Create: `server/articleOnlineImageRoutes.mjs`、`tests/article-online-images-api.test.mjs`。Modify: `server/app.mjs`、`server/articleImageReplacement.mjs`、`server/imageRecommendations.mjs`、`src/articleMaterials.js`。仅抽取换图保存公共逻辑，保留原本地候选接口。

Interfaces: `mountArticleOnlineImageRoutes(app,deps)`；`POST /api/drafts/:id/online-images/search` 接收 `{slot,sectionIndex,q,revision}`，返回绑定账户/源库/版本的短期候选令牌、来源与理由；`POST /api/drafts/:id/online-images/apply` 接收 `{candidateToken,revision,slot,sectionIndex}`，不接受 URL。生成接口增加 `useOnlineImages` 并返回 `onlineImageReview`。

- [x] 写失败测试：跨账户/跨库令牌、过期版本、失去成员权限、切库、图片删除、syncing/uncertain、已同步复制、同库并发确认容量和幂等；未采用候选不进入素材库。
- [x] 在生成后调用 Task 3，仅实际采用的图经过 Task 2 复核保存。使用 library 级串行锁及重读容量/权限；SHA 和 canonicalSourceId 复用现有素材，保存 provenance 和 illustration 用途，失败清理本次新文件。
- [x] 实现缓存过期、限流和请求取消；新图片加入既有分类队列。旧上传图片保持不变；一般活动推荐不把 illustration 当现场图，示意图不放宽本地图片时间过滤。
- [x] 抽取原换图保存逻辑供两入口复用；手动选择不调用模型。异步结束后再次核对草稿和素材，保留原文并重新去重。
- [x] 测试强制搜索超时、下载失败、确认后客户端断开与重复请求：旧草稿/旧素材保持，自动同步关闭，下一次读取能确定最终结果。运行 API、本地换图、素材和 sync 测试通过后提交。

## Task 5: 前端候选审阅和显示

Modify: `src/App.jsx`、`src/components/Composer.jsx`、`src/components/ArticlePreview.jsx`、`src/components/ArticleImagePicker.jsx`、`src/styles.css`。Create: `tests/article-online-images-ui.test.mjs`。

Interfaces: Composer 增加 `useOnlineImages/setUseOnlineImages`；Picker 保留现有本地模式，网络模式只在点击搜索后请求；预览用草稿返回的 review 状态及已保存素材 provenance 显示示意标记。

- [x] 写失败测试：关闭时生成请求 false、搜索按钮显式调用、切库/关弹窗忽略迟到响应、来源链接不接受脚本协议、重复点击确认只一次。
- [x] 接联网开关、生成进度、网络候选、空图位补充入口；示例明确模拟。复用绿色 UI，480px 以下面板和操作区不横向溢出，honor reduced-motion。
- [x] 缩略图读取受控服务端候选缓存，不把任意外部 URL 交给浏览器；关闭/换库清理候选与选择。原本地换图、输入、手动编辑保持原行为。
- [x] 本地运行并在桌面与手机宽度实查生成、失败、取消、重新搜索、导入、换图、刷新；通过 UI 测试和构建后提交。

## Task 6: 完整验证与交付

Files: `docs/contextual-online-images-deploy.md`；保留 `.openai/hosting.json`、`worker/index.js`、`scripts/prepare-sites-build.mjs` 和 `tests/sites-worker.test.mjs`。

- [x] `node --test --test-concurrency=2 tests/*.test.mjs`：所有测试通过；`node node_modules/vite/bin/vite.js build` 和 `node scripts/prepare-sites-build.mjs`：产出 Sites 三个既定文件；`node --test tests/sites-worker.test.mjs` 通过。
- [ ] 用真实 Commons 请求和已配置的视觉/写作模型检查 iPhone+中秋例子，保留图位和理由供用户判断自然度。没有真实服务配置时标记未验证，不把模拟成功当真实成功。
- [x] 写腾讯云配置/连通说明，仅打包代码和所需公开资源，排除凭据、SQLite、上传及部署现有私有配置。不得擅自同步微信、部署服务器、推 main；是否发布按后续用户指令。
- [x] 进行一次分支整体审查，重点覆盖 Review Focus 的五类情况，修复实际发现的问题并重跑相关检查。

## 执行建议与审阅状态

建议 Native：在当前会话按任务顺序实现，因来源、下载、导入和换图接口依赖紧密，先固定相邻模块的测试契约再推进。用户继续指令后按 Native 执行，代码、模拟端到端流程、桌面及手机宽度检查已完成。真实 Commons 查询在当前环境超时，真实来源与真实视觉模型验收项保留未完成，部署时需确认出站连通性。
