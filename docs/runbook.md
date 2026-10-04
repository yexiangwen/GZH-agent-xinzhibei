# 内容工作台：运行与接入

当前共享网站已部署到腾讯云中国香港服务器，入口为 <https://gzh.101-33-35-233.sslip.io/>。域名、HTTPS、服务进程及数据保留说明见 [腾讯云部署记录](tencent-deployment.md)。以下本地运行步骤用于开发，分支推送不会自动更新线上应用。

第一版基于用户选定的「对话创作」界面。项目入口在 `studio/`，支持本地个人试用；所有账号数据按工作空间隔离。暂不包含外部客户收费、团队权限管理或微信第三方平台批量授权。

## 本地运行

需要 Node.js 24。项目已安装依赖。

```powershell
cd 'C:\Users\20103\Documents\ChatGPT\公众号agent\studio'
npm.cmd start
```

浏览器打开 `http://127.0.0.1:4173/`。当前 `npm start` 默认将 `/api` 转发到团队腾讯云服务器，本机页面里的图片也会上传到共享空间；首次连接需网站访问密码，模型 Key 只在云端。`npm run start:local` 才会启动独立的本机 API（`127.0.0.1:4174`）。手机不能访问电脑的回环地址，应打开团队腾讯云 HTTPS 入口。

`npm run build` 构建网页。`npm test` 验证后端边界与模板打包。`npm run server` 单独启动 API，并提供已构建的静态页面（地址端口取 API_PORT）。开发阶段推荐 `npm start` 保持前后端同源代理。

## 当前已可体验

| 功能 | 当前行为 |
| --- | --- |
| 对话与成品预览 | 主界面、来源选择、风险报告、阅读模式和移动端切换 |
| 素材库 | 上传 JPEG/PNG/WebP、TXT/MD、PDF、DOCX，持久保存并编辑提取说明；文档可标为品牌术语 |
| 本地草稿 | 演示生成、保存、重开、版本式生成、删除本地记录、导出 HTML |
| 节气 | 按 Asia/Shanghai 当前时间计算交节时刻和下一节气 |
| 邮箱验证码 | SMTP 适配器已实现；未配置时明确返回服务未连接 |
| AI 创作 | Chat Completions 兼容适配器已实现；需真实模型配置后使用 |
| 图片识别 | 需同一提供商支持的视觉模型；未配置时可手写简介 |
| 微信草稿箱 | 接口适配器和同步状态管理已实现；需有效公众号凭据与真实账号权限验证 |
| 热梗 / 话题 | Tavily 最近一周搜索与 30 分钟缓存已实现；需搜索密钥；不承诺全网覆盖或每秒实时 |

本地默认演示配置不代表线上配置。邮箱登录已在本地实测，服务器 SMTP 连接与公网 HTTPS 已验证；模型、搜索和公众号的可用性仍取决于实际配置与调用结果。演示文章使用固定模板和素材摘录，醒目标注为演示，不能同步微信。

## 配置真实服务

把 `.env.example` 复制为 `.env`，在本机填写，不要把密钥发到聊天或提交到仓库。重启服务后，在「设置」刷新状态。

1. 生成模型：在网页「设置 → 模型 API」选择 Anthropic、OpenAI、DeepSeek 或 GLM，填写 API 地址和 API Key，从下拉列表选择文章模型，保存后点击「设为当前使用」，立即生效，无需重启。四家配置分别保存。「测试连接」发送少量真实请求，不发送文章与素材，可能产生 API 用量。图片理解模型可选，需具有图片理解能力。
2. 邮件：填写 `SMTP_HOST`、`SMTP_PORT`、`SMTP_USER`、`SMTP_PASS`、`SMTP_FROM`。465 使用 TLS，587 使用 STARTTLS。发件人须符合邮件提供商的域名验证要求。
3. 正式登录：设置 `APP_MODE=live`，并设置至少 32 字符随机 `SESSION_SECRET`。正式模式关闭演示入口，使用真实邮箱验证码登录。演示工作空间数据不会自动迁移到正式邮箱。
4. 公众号：填写 `WECHAT_APP_ID`、`WECHAT_APP_SECRET`、`WECHAT_OWNER_EMAIL`、`WECHAT_ACCOUNT_NAME`。先在微信公众号后台检查目标账号的草稿接口权限和 IP 白名单。只有已验证且与 OWNER_EMAIL 一致的账号能看到该连接。程序只创建草稿，不群发、不发布。
5. 联网灵感：填写 `TAVILY_API_KEY`。API 运行期间每 30 分钟刷新近期中文网络流行语相关来源；也可在日历中手动刷新。离线或过期状态明确显示，不把缓存冒充最新数据。

一个公众号连接是首版限制。外部客户版本应改为微信第三方平台授权，并将加密后的账号凭据归属于工作空间；当前不要求客户提交自己的密钥到网页。

## 草稿状态与数据

- `local`：已持久保存于本地。
- `syncing`：正在上传图片或调用草稿接口，同一草稿拒绝并发同步。
- `synced`：微信返回有效 `media_id` 后记录；重复点击不再创建。
- `failed`：可确定尚未创建成功，可修复配置后重试。
- `uncertain`：发送后断网、没有可靠回执，或进程在同步途中重启。先到微信公众号后台核实；系统禁止盲目重试，首版需由维护人员依据核实结果处理状态。

每次对话改写保存新草稿并保留 parentId。删除本地已同步记录不会删除微信草稿。被草稿引用的素材不能直接删除。

本地数据在 `.data/studio.sqlite`，上传原文/规范化图片在 `.data/uploads/`，演示会话签名密钥在 `.data/session-secret`。需要备份时先停止服务，再复制整个 `.data`；不要只复制运行中的 SQLite 主文件而漏掉 WAL。开发服务器禁止访问该目录。

## 内容检查的实际边界

当前为可解释的规则提示加生成约束：绝对化用语、明显疗效承诺、比例数字/检测/专利等宣传依据提醒，以及模型报告的缺失事实。它不构成法律意见，不能覆盖所有行业法规，也不能自动证明上传资料真实。药品、医疗器械、金融等特殊行业需单独扩展规则和人工审查。

PDF 首版最多提取前 40 页；长文本保留前 120000 字，单次生成每份素材读取前 12000 字。扫描 PDF 可补充说明；暂不进行整份扫描 PDF 的逐页 OCR。图片保留原有产品形象，统一旋转、压缩至最长边 2400px 的 JPEG；透明图会扁平化。

## 验证与参考

- 自动化测试：`tests/`；浏览器交互报告：`artifacts/browser-results.json`。
- 视觉 QA：`design-qa.md`；桌面与移动端截图在 `artifacts/`。
- 浏览器回归脚本只连接隔离测试浏览器的 9229 调试端口，不连接用户已有标签页。
- 微信官方文档入口：https://developers.weixin.qq.com/doc/offiaccount/Draft_Box/Add_draft.html 。当前环境无法读取该页面，接口适配器需要配置账号后以真实权限与接口回执联调。
- 搜索协议：https://docs.tavily.com/documentation/api-reference/endpoint/search 。
- Chat Completions 结构参考：https://api-docs.deepseek.com/api/create-chat-completion/ 。
- 广告引证规则参考：https://www.samr.gov.cn/zw/zfxxgk/fdzdgknr/ggjgs/art/2026/art_8962fc1e4eb44a87b93d265af43b6940.html 。

模板自带的 Sites Worker 只提供静态网页，**不能承载本项目的 Node/SQLite API**。完整部署需要可持久化磁盘的 Node 服务或迁移数据库和对象存储，不能把静态预览当作完整服务上线。

## 网页模型配置

API 地址填写协议根地址，不包含 `/chat/completions` 或 `/messages`。默认地址分别为 `https://api.anthropic.com/v1`、`https://api.openai.com/v1`、`https://api.deepseek.com/v1` 和 `https://open.bigmodel.cn/api/paas/v4`。可以修改为对应协议的代理；HTTPS 为默认要求，本机 localhost/127.0.0.1 代理可使用 HTTP。模型名按账号实际可用型号填写，不提供自动猜测。

密钥在工作空间数据库中加密保存，页面不回显。API Key 输入框留空表示保留原密钥；填新值替换；「清除密钥」会同时停用正在使用的供应商。「停用真实模型」保留配置，演示模式随后使用演示生成，正式模式提示未连接。连接测试通过只证明文章模型返回有效文字，不证明图片理解模型可用。

尚无网页模型设置时，兼容原有 `.env` 的 `AI_BASE_URL`、`AI_API_KEY`、`AI_MODEL`、`AI_VISION_MODEL`。首次网页保存后以网页设置为准，需要主动启用供应商；停用后不会自动回退环境密钥。`.env` 的模型接口使用 OpenAI 兼容协议。

加密依赖服务端 session secret。备份需保留数据库与 `.data/session-secret`（若使用 `SESSION_SECRET`，保留该环境值）；更换服务端 secret 后需重新填写模型密钥。真实模型联调以用户填写凭据后返回的实际结果为准，自动化验证使用隔离的模拟服务。
