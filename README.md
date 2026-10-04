# 新致杯 · 公众号内容工作台

这个项目用于管理图片素材，并辅助制作公众号文章。支持对话创作、图文预览、手动编辑、本地草稿与 HTML 导出。素材库默认使用 SQLite 和应用管理的图片文件；部署在同一台云服务器后，手机与电脑可使用同一个网址共享素材。飞书和阿里云适配器仍保留。

线上入口是 [内容工作台](https://gzh.101-33-35-233.sslip.io/)；正式模式使用邮箱登录，SMTP 由开发者在服务器配置，详见 [部署说明](docs/tencent-deployment.md)。文章模型可在「设置 → 模型 API」中配置并测试，密钥按工作空间在服务端加密保存。更多运行说明见 [运行手册](docs/runbook.md)。

## 腾讯云轻量服务器共享素材库

素材库入口为 `https://gzh.101-33-35-233.sslip.io/materials`。这个方案由腾讯云服务器保存 SQLite 数据库和图片，浏览器直接向这台服务器上传。更新步骤见 [腾讯云 Linux 部署说明](docs/tencent-lighthouse-material-library.md)，部署文件在 `deploy/tencent/`。

## 给朋友试用共享素材库

**最快方式：让项目负责人发送单独的试用 README。**负责人在已配置飞书的电脑上执行 `npm run share:materials`，项目会生成 `.data/share/README-给协作者.md`。把这个文件私下发给朋友；朋友在 Codex 中打开文件，点其中的链接，就能查看现有素材并上传一张 JPG、PNG 或 WebP 图片。负责人刷新自己网站的 `/materials` 页面，即可看到新图片。朋友不需要安装项目，也不需要飞书 App Secret。

这个试用入口只允许查看和上传素材，不开放文章、草稿、设置或删除。临时链接只在负责人的电脑和共享程序运行时有效，重新启动后会变化；不要把它提交到 GitHub。飞书中的已上传图片不会随临时链接失效而消失。

如需由朋友在**自己的电脑上运行项目**，请使用仓库的 `codex/feishu` 分支，并按下文配置飞书。仅下载代码不会自动获得共享素材库的访问权；每台运行服务的电脑都需要在自己的 `.env` 中配置有权访问同一张多维表格的飞书应用。不要把 App ID、App Secret 或 `.env` 放进 Git，也不要把密钥写进给朋友的 README。

## 本地运行

需要 Node.js 20 或更新版本。在项目目录中执行：

```bash
npm install
```

把 `.env.example` **复制**为 `.env`，保留原样板文件。默认 `MATERIAL_BACKEND=sqlite`，可直接在本机试用。启动项目：

```bash
npm run start
```

浏览器打开 `http://127.0.0.1:4173/materials`。这是本机地址，其他设备不能直接使用它。

## 切换到飞书共享素材库

1. 在飞书开放平台创建并发布企业自建应用，开通 `bitable:app` 和 `drive:drive` 权限。
2. 在**独立多维表格**中创建 `Asset ID`（文本）、`Metadata`（文本）、`File`（附件）三列。给已发布的应用添加这张表的**可编辑**文档权限。
3. 在各自电脑的 `.env` 中填写以下配置。`FEISHU_APP_TOKEN` 是表格网址 `/base/` 后面的标识；`FEISHU_TABLE_ID` 是网址 `table=` 后面的标识。

```dotenv
MATERIAL_BACKEND=feishu
FEISHU_APP_ID=填写自己的应用ID
FEISHU_APP_SECRET=填写自己的应用密钥
FEISHU_APP_TOKEN=填写base后的标识
FEISHU_TABLE_ID=填写table参数
FEISHU_SHARED_WORKSPACE=shared-materials
```

4. 保存 `.env` 后重启项目。双方使用同一张飞书多维表格和相同的 `FEISHU_SHARED_WORKSPACE`，便会看到同一份素材。先在网站上传一张小图片，确认飞书表格和另一台电脑的网站都能看到。

请**通过网站上传**。直接在飞书表格的 `File` 列手动添加图片，不会自动补齐网站所需的素材信息，因此不会作为完整素材显示。原本保存在 SQLite 的图片也不会自动迁移到飞书。

创作文章时，网站可根据已有专题和图片时间推荐配图，用户确认后再生成。AI 图片分类是可选功能；日期优先取 EXIF 拍摄时间，其次从原文件名识别，不能确定时需要人工补充。

**飞书负责保存素材，不负责托管网站。**要让手机和其他网络的设备随时访问，需要持续运行的网站和可访问的 HTTPS 地址；临时共享链接只用于短期测试。详细接入说明见 [飞书素材库文档](docs/feishu-material-library.md)。
