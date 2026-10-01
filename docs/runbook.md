# 内容工作台：运行与接入

第一版基于用户选定的「对话创作」界面。项目入口在 `studio/`，支持本地个人试用；所有账号数据按工作空间隔离。暂不包含外部客户收费、团队权限管理或微信第三方平台批量授权。

## 本地运行

需要 Node.js 24。项目已安装依赖。

```powershell
cd 'C:\Users\20103\Documents\ChatGPT\公众号agent\studio'
npm.cmd start
```

浏览器打开 `http://127.0.0.1:4173/`。API 监听 `127.0.0.1:4174`。两个服务都仅监听本机；要从手机测试，使用浏览器设备模拟或后续部署 HTTPS 环境，不能直接从手机访问此回环地址。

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

**本机默认没有配置上述外部服务，因此尚未实测真实模型生成、邮件投递、联网话题采集或微信写入。** 演示文章使用固定模板和素材摘录，醒目标注为演示，不能同步微信。

## 配置真实服务

把 `.env.example` 复制为 `.env`，在本机填写，不要把密钥发到聊天或提交到仓库。重启服务后，在「设置」刷新状态。

1. 生成模型：填写 `AI_BASE_URL`、`AI_API_KEY`、`AI_MODEL`。BASE 是包含 API 版本路径的接口根地址，不含 `/chat/completions`。模型需支持 JSON 对象响应。视觉识别另填 `AI_VISION_MODEL`，该模型需支持 image_url 消息。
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
