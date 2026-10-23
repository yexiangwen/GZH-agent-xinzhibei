# 服务器源码同步 · 2026-10-23

本次以腾讯云当前运行容器 `tencent-app-1` 为准，将镜像 `gzh-template-shared:2nikx4nc` 内的应用源码同步到 GitHub。没有重新部署或重启线上应用。

## 来源与范围

导出包 SHA-256：`7b9199236fe751f4adcae3585b380bacfef2c85f00dd06238fdc707d016f0813`。原始源码包含 197 个文件，3,187,922 字节；通过腾讯云终端导出并传回本地后校验一致。`deployed-source-20261023-manifest.json` 记录纳入同步的 195 个运行与测试文件的原始字节校验值。未产生功能变化的换行差异保留 GitHub 原格式；校验时应先统一 CRLF/LF。文档、部署模板和本说明是代码库辅助文件，不属于容器内运行源码。

同步包含共享素材库草稿、共享公众号连接及素材库创建者默认连接、生成进度与中断、模板工坊与文章排版、产品写作规则、模型及文章编辑界面等实际源码。既有 GitHub 文档和部署模板继续保留。

原镜像中残留但正式入口未引用的 `server/feishuMaterialBackend.mjs` 与 `scripts/share-materials.mjs` 不纳入 Git，遵守现有移除飞书和临时分享路径的要求。其余运行源码没有进行行为修复。未复制 `.env`、会话密钥、API Key、数据库、上传素材、用户账号数据、依赖目录或构建产物。扫描命中的 URL 用户名/密码均为测试占位值。

## 验证结果

在 Node.js 24.16.0 的 Windows 本地环境安装锁定依赖后：

- `npm run build` 通过，生成 `dist/client/index.html`、`dist/server/index.js`、`dist/.openai/hosting.json`。
- `npm run test:sites`：4 项通过。
- 构建后运行 `npm test`：307 项，301 项通过、6 项失败。失败来自 `server-managed-model.test.mjs` 的连接检查，以及 `wechat-connections-api.test.mjs`、`wechat-draft-targets.test.mjs` 和 `wechat-settings-api.test.mjs` 的公众号连接/目标断言。不能将其表述为全部测试通过；本次保留实际服务器行为，没有改断言掩盖失败。
- 本地独立演示服务可启动，浏览器可打开创作页面，包含模板工坊、排版选择和邮箱登录入口。本次未测试真实邮件、模型、微信发送或生产账号操作。

## 后续开发与部署

线上继续使用原有服务器凭据、SQLite 与持久化文件卷。更新前必须检查当前 Caddy 上游、运行镜像、Compose 文件及 override，不能使用历史 systemd 路径覆盖现有 Docker 服务。仓库中的 Dockerfile 是可从源码构建的模板，不会复刻服务器的私密环境配置。保留原有数据卷和加密密钥，不执行删除数据卷的命令。

这次是源码归档同步，不代表修复上述 6 项回归，也不代表已重新验收线上所有功能。
