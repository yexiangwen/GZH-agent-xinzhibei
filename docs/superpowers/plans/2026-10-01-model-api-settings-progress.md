# SDD ledger — plan: docs/superpowers/plans/2026-10-01-model-api-settings.md

Ruling: 在现有 update1 分支继续实现 — 用户选择当前对话连续实现，已有文章编辑未提交改动必须保留，避免隔离目录丢失这些依赖 — 不自动提交或推送。
Ruling: 使用此进度文件代替依赖 shell 的技能脚本 — Windows 环境保持单一 PowerShell 工作流 — 测试记录仍逐任务保留。
Pre-flight: 任务 1 的 resolve 输出供任务 2/3 调用；任务 3 脱敏接口供任务 4 消费，字段名称一致。
Pre-flight: 测试结果采用配置 revision 做并发检查；测试写入生成新 revision，旧测试不得覆盖新配置。

Task 1: complete — node --test tests/model-settings.test.mjs → 3 passed；RED 缺少模块，GREEN 加密保存与校验通过。
Task 2: Ruling: OpenAI 使用 max_completion_tokens 且省略 temperature — 支持推理模型，其他兼容供应商保留 max_tokens — 自定义 OpenAI 代理需支持现行 Chat Completions 参数。

Task 2: complete — node --test tests/providers.test.mjs tests/domain.test.mjs → 10 passed；RED 缺少导出，GREEN 协议/图片/错误/重定向/超时通过。
Task 3: complete — node --test tests/model-settings-api.test.mjs tests/api.test.mjs tests/auth.test.mjs tests/sync.test.mjs → 15 passed；RED 缺少路由，GREEN 身份/状态/并发/旧测试/限流通过。

Review: 无 Critical；Important Anthropic 异常 text 对象被转为字符串可能误判测试通过。已补测试（RED Missing expected rejection）并验证 text 类型。Minor 未保存配置刷新可能丢失，已在 dirty 时禁用刷新。
Browser: 隔离内存数据库与本机 mock 服务验证四家独立保存、密钥清空、OpenAI/Anthropic 测试与启用、Anthropic 真实适配流程生成结构化文章。未使用真实 Key，未修改用户模型配置。

Task 4: complete — npm run build、npm test → 34 passed、npm run test:sites → 4 passed、git diff --check 通过；独立审阅问题已修复，未保存刷新禁用已在浏览器验证。
Browser: 390×844 检查无横向溢出；非法地址显示校验失败，不可达服务显示测试失败；清除当前密钥立即停用；退出后表单卸载、不显示旧配置。
Handoff: 本地服务重启到最新实现，用户预览保留在设置页。隔离浏览器测试服务已停止。真实供应商需用户填写有效 API Key 后联调。工作区保留所有修改，不提交/推送/发布。
