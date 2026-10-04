# 多供应商模型 API 设置 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** 在网页分别保存 Anthropic、OpenAI、DeepSeek、GLM 配置，选择当前供应商并用于真实创作。

**Architecture:** 在现有 SQLite 工作空间记录中保存加密配置，通过单独的设置服务解析当前模型。供应商适配器统一输出 JSON，生成与图片理解复用同一配置快照；设置 UI 只读取脱敏数据。

**Tech Stack:** Node.js 24、Express、SQLite、Node crypto、React 19、原生 fetch、Node test runner；不增加依赖。

**Spec:** `docs/superpowers/specs/2026-10-01-model-api-settings-design.md`

## Global Constraints

- provider 仅允许 `anthropic`、`openai`、`deepseek`、`glm`。
- API Key 服务端 AES-256-GCM 加密，按工作空间隔离，不回显、不记录日志、不进入浏览器持久存储。
- 测试 30 秒超时；生成保留现有 90 秒超时；不自动重试，不跟随重定向。
- 网页配置保存后无需重启；仅不存在设置记录时兼容 `.env`。
- 沿用当前设置页视觉风格及移动端布局；保持受保护的 Sites 文件 intact。
- 保留当前未提交的文章编辑工作；执行时不得丢弃或混入无关改动。

## Review Focus

- 清除正在使用的密钥后，必须显示未连接，不能退回环境密钥：任务 1、3。
- 修改配置期间旧测试返回，不能把新配置标为通过：任务 3。
- 代理返回 HTML、HTTP 200 错误对象或重定向，不能显示连接成功或转发密钥：任务 2。
- 服务端 secret 更换后，不能崩溃或泄露密文：任务 1。
- 账号切换期间旧请求返回，不能显示另一工作空间的配置：任务 4。

---

### Task 1: 工作空间模型设置与加密存储

**Files:** Create `server/model-settings.mjs`, `tests/model-settings.test.mjs`。

**Interfaces:** `createModelSettings(store,config)` 返回 `{read(workspace),save(workspace,provider,input),clearKey(workspace,provider,revision),activate(workspace,providerOrNull,revision),resolve(workspace),recordTest(workspace,provider,revision,result)}`。

脱敏 read 返回 `{revision,source,activeProvider,providers}`；providers 按 provider 索引，每项 `{baseUrl,model,visionModel,keyConfigured,test}`。resolve 返回调用快照 `{provider,aiBase,aiKey,aiModel,visionModel}` 或空配置。test 返回 `{ok,message,at}`。记录 revision 用随机 UUID，写操作需匹配当前 revision。空字符串 API Key 保留已有值；没有密钥时不允许启用。

- [ ] 写测试：两个 workspace 不共享设置；原始数据库 JSON 不含测试明文 Key；read 不含 aiKey；存储重开后 resolve 恢复 Key。
- [ ] 写测试：空 Key 更新保留；clearKey 停用当前供应商；设置记录存在但停用时不回退 `.env`；旧 revision 拒绝；secret 改变返回重新填写提示且 read 仍可用。
- [ ] 运行 `node --test tests/model-settings.test.mjs`，确认失败来自缺少实现。
- [ ] 实现工厂与验证：默认地址采用 spec；模型、视觉模型各最多 200 字，Key 最多 4096 字，URL 最多 2048 字；仅支持 spec URL 规则；AES-256-GCM 随机 IV 与用途独立派生密钥。
- [ ] 重跑测试，所有断言通过；检查密钥不会因异常对象进入响应。
- [ ] 独立检查差异，完成该任务；仅在当前执行授权允许提交时提交任务文件。

### Task 2: 供应商协议适配与连接探测

**Files:** Modify `server/providers.mjs`, `server/materials.mjs`；Create `tests/providers.test.mjs`。

**Interfaces:** `modelText(config,messages,{model=config.aiModel,maxTokens=5000,timeoutMs=90000,json=true}={}) -> Promise<string>`；`modelChat(config,messages,model=config.aiModel) -> Promise<object>`；`testModelConnection(config) -> Promise<void>`。保留 generateArticle 和 describeImage 调用接口。

- [ ] 用本地模拟 HTTP 服务写失败测试：OpenAI/DeepSeek/GLM 的 Chat Completions 路径与 Bearer 头；Anthropic Messages 的 x-api-key、anthropic-version、独立 system 与 text 返回解析。
- [ ] 写失败测试：Anthropic 图片从 image_url data URL 转为 base64 image；HTML、空内容、200 错误对象、401、429、302、无效 JSON 均得到脱敏错误；302 的目标服务未收到请求。
- [ ] 运行 `node --test tests/providers.test.mjs` 并确认失败。
- [ ] 核对官方协议文档，实现 modelText 与 modelChat；保留结构化输出与 parseArticle，Anthropic 不发送 response_format。旧环境配置无 provider 时默认 OpenAI 兼容协议。
- [ ] 实现 testModelConnection：固定无业务资料提示，最多 32 输出 token，30 秒超时，要求非空模型文本；不触发文章生成及草稿保存。
- [ ] 重跑协议测试与 `tests/domain.test.mjs`，要求全部通过；独立检查差异。

### Task 3: 设置 API 和创作请求集成

**Files:** Create `server/model-settings-routes.mjs`, `tests/model-settings-api.test.mjs`；Modify `server/app.mjs`。

**Interfaces:** `mountModelSettingsRoutes(app,settings,auth) -> void` 挂载 spec 的 GET/PUT/DELETE/POST 路径，须在认证中间件之后调用。状态与生成调用同一个 settings.resolve(workspace)。

- [ ] 写失败 API 测试：未登录 401、跨 workspace 不回显、保存 200、验证失败 422、旧 revision 409、当前选择立即更新 bootstrap 的模型/供应商/ai 状态。
- [ ] 写失败测试：测试调用限流、同 workspace 并发拒绝；旧测试结果不得更新新 revision；环境配置不回显 Key；清除密钥后 demo 模式恢复演示而 live 模式明确未连接。
- [ ] 运行 `node --test tests/model-settings-api.test.mjs`，确认缺少路由或集成导致失败。
- [ ] 实现路由；用现有 auth.limit 限制测试每 workspace 每 10 分钟 10 次，用 Set 防并发，在 finally 释放。错误不返回原始供应商响应。
- [ ] app 中 bootstrap/status 从 workspace 配置计算；generate 与 materials/:id/describe 在开始时各 resolve 一次，把快照传入已有生成/图片识别函数。匿名 bootstrap 的模型设置状态不暴露工作空间配置。
- [ ] 重跑设置 API、既有 API、认证及同步测试；确认既有演示与账号行为无回归；独立检查差异。

### Task 4: 设置页、浏览器验证与交付

**Files:** Create `src/components/ModelSettings.jsx`；Modify `src/components/Settings.jsx`, `src/App.jsx`, `src/pages.css`, `src/responsive.css`, `AGENTS.md`, `docs/runbook.md`, `README.md`。

**Interfaces:** `ModelSettings({onChanged})` 使用现有 api helper；onChanged 刷新 bootstrap 服务状态。通过 Settings 传入回调，账号切换通过组件 key 或请求 epoch 丢弃旧返回。

- [ ] 实现四个供应商选项与 spec 字段、独立按钮；字段变更标记未保存，测试只使用保存版本；未保存切换提示继续编辑或放弃；密钥不使用 localStorage/sessionStorage。
- [ ] 保存后清空 Key，空 Key 保留，清除密钥更新当前状态；显示脱敏的测试结果和时间。显示当前启用供应商与环境配置来源；未登录时提示登录。
- [ ] 保留设置页其他服务区域，更新密钥说明为服务端加密配置；新增 UI 沿用既有控件，不大改产品布局。
- [ ] 运行本地服务并用环境浏览器验证：四家独立保存、切换、空字段错误、测试失败提示、密钥输入清空、账号切换无旧状态、桌面与手机无横向溢出。使用虚拟 Key 与本地模拟服务，不输入真实密钥。
- [ ] 浏览器验证文字编辑未保存时退出可继续编辑或放弃，并检查测试过程中按钮禁用，最后保留设置页预览。
- [ ] 更新文档与 AGENTS.md 的已确认产品决策，明确 API 根地址与协议匹配，真实服务仍待用户网页配置后联调。
- [ ] 依次运行 `npm run build`、`npm test`、`npm run test:sites`、`git diff --check`；检查三个 Sites 产物存在。
- [ ] 对整个差异执行审阅，重点检查 Key 泄露、环境回退、账号切换、请求快照与旧测试覆盖；修复后只重跑相关检查，交付截图及验证结果。

## Execution handoff

计划审阅后选择 inline（主代理逐任务执行）或 subagent-driven（逐任务实现与审阅代理）。当前任务四部分有明确接口依赖，建议 inline 执行，保持上下文连贯。按执行技能要求安排独立审阅；未获确认前不开始实现。
