# GZH-agent-xinzhibei
新致杯

公众号内容工作台：对话创作、素材管理、图文预览、手动编辑、本地草稿与 HTML 导出。

线上入口：[内容工作台](https://gzh.101-33-35-233.sslip.io/)。部署在腾讯云轻量应用服务器（中国香港，Ubuntu 24.04），通过 Caddy 提供 HTTPS。服务器和域名配置见 [部署说明](docs/tencent-deployment.md)。线上使用正式邮箱登录，SMTP 由开发者在服务器配置。

模型接入可在「设置 → 模型 API」完成：支持 Anthropic、OpenAI、DeepSeek、GLM，分别填写 API 地址和 API Key，并从该供应商的下拉列表选择文章模型与可选图片理解模型。保存后选择「设为当前使用」，无需重启；「测试连接」显示真实调用结果。密钥按工作空间在服务端加密保存，网页不回显。

更多运行说明见 [docs/runbook.md](docs/runbook.md)。默认本地演示模式；真实模型、邮件、搜索和微信草稿同步需有效配置。完整功能运行在 Node.js 与 SQLite 服务上，Sites 静态页面不提供这些 API。
