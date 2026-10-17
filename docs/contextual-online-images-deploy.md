# 正文审核与联网示意配图：部署说明

> **2026-10-17 最新完整更新包为 `gzh-reminders-logo-20261017.zip`。** 新增自选日期/专题提醒、立即测试与产品 Logo；请使用 [最新功能与腾讯云部署步骤](reminders-logo-deploy-20261017.md)。本页后文的旧包命令仅为历史记录，不用于本次部署。在线插画连通性排查暂缓。

2026-10-15。代码位于 `codex/contextual-online-images`；本次没有推送 main、更新腾讯云或向微信同步文章。

## 功能与边界

- 模型写出的“资料不足”“本次资料没有收录”“待审核”等编辑说明会触发一次文稿修复。必要缺失事实与可选核查事项分别保留在 missingFacts、reviewNotes，显示于正文外的“待审核”入口，不进入 HTML/微信正文。修复仍未通过则保留已有草稿并提示，不保存有问题的新文稿。
- 产品参数、价格、活动日期地点等以用户上传资料为依据。联网热点不再传入写作事实资料；网络图片标为 illustration，不能补充事实。模型约束和规则校验是辅助措施，发布前仍应核对原资料。
- 打开“联网补图”后，明确要求节日/氛围图片时才尝试自动匹配。优先保留产品及活动配图；网络图只放到语义直接相关的空章节图位，不改正文、不凑数量，最多补两张，仍受原总数上限约束。
- 更换图片面板有“素材库 / 联网配图”两种来源。空图位也能补图；手动确认只改变所选图位。已同步文章会另存本地副本。
- 第一版来源为 Wikimedia Commons，支持可核验 CC0/公共领域的静态 JPG、PNG、WebP，含插画和趣味图；不提供无限制全网抓图、热门 IP 表情包或 GIF 动图。许可缺失、冲突或附加条件不支持时会排除。
- 手动搜索支持中秋、月亮、月饼、玉兔、桂花、灯笼、端午、圣诞、笑脸等通用词。出站搜索使用固定通用词，不发送用户文档、产品私密参数、邮箱或整篇文章。
- 候选临时缓存最长五分钟，只有采用后才保存到当前草稿的原素材库。图片复制到应用存储并加入原分类队列；不热链外站，不把检索时间当拍摄时间。
- 开启联网补图时先保留为本地草稿，检查图片后手动同步微信。关闭开关时保持原生成/同步流程。

## 需要手动确认的配置

1. 自动图文匹配需要现有工作空间配置中的文章模型和可用的视觉模型，视觉模型必须具有实际看图权限。通过设置中的真实图片连接测试确认；不把 API Key 写进前端。
2. 没有视觉模型时，不会自动插入未经核对的网络图；可以在“联网配图”面板手动检查并选择。
3. 服务器需要能够通过 HTTPS 访问 `commons.wikimedia.org` 和 `upload.wikimedia.org`，并正常解析公共 DNS。不需要新增搜图 API Key。现有 Tavily 热点配置保留，本功能不依赖它。
4. 来源超时/下载失败会提示不可用，原文章保留。若来源持续不可达，先解决服务器出站连通性，再检查实际搜图；不要关闭 TLS 检查或替换为任意图片代理。

## 本次验证情况

运行了完整 Node 测试、生产构建与 Sites 构建检查。来源授权、受限下载、模型响应、自动匹配、手动导入、去重、版本变化、失效登录、并发副本、导出和原功能使用本地 fixture 验证。

浏览器预览位于 `http://127.0.0.1:4188/`：这是独立内存数据与明确标记的模拟模型/搜索，不使用生产账户资料，不验证真实外站或真实模型效果。关闭预览进程后模拟数据消失。

当前环境对真实 Commons 通用查询发生超时，真实服务端搜图及真实视觉模型的自然匹配效果尚未验收。不要把模拟结果视为真实联网成功。

## 现有腾讯云 Docker 项目更新

先确认当前目录确实为 `/home/ubuntu/GZH-agent-xinzhibei`，Compose 位于 `deploy/tencent`。保留服务器 `.env`、会话密钥、Caddyfile、Compose/override 文件和持久数据卷。旧 `/opt/...` systemd 部署记录不能用于覆盖当前 Docker 项目。

源码 ZIP 不包含这些服务器配置和用户数据，也不包含 node_modules。先上传 ZIP 到服务器的 `/home/ubuntu/`，再在 Ubuntu SSH 终端执行。不要把 Windows `C:\...` 路径粘贴到 Ubuntu 执行上传。

Dockerfile 位于 `deploy/tencent/Dockerfile`，不是项目根目录。当前修正版为 `gzh-contextual-images-20261015-v4.zip`：修复旧 ZIP 的 `0600` 源码权限，并让 Docker 将源码复制给实际运行应用的 `node` 用户。同时恢复正式网站的服务器统一模型，保留原 .env 配置。旧 v1/v2/v3 包不应继续使用；已部署 v3 的用户可按 docs/tencent-server-model-restore-20261015.md 使用模型恢复小补丁。下面先检查真实路径再备份。

```bash
cd /home/ubuntu/GZH-agent-xinzhibei &&
test -f deploy/tencent/compose.yaml &&
test -f deploy/tencent/Dockerfile &&
test -s /home/ubuntu/gzh-contextual-images-20261015-v4.zip &&
sudo unzip -t /home/ubuntu/gzh-contextual-images-20261015-v4.zip &&
sudo tar -czf "/home/ubuntu/before-contextual-images-$(date +%Y%m%d-%H%M%S).tar.gz" server src public tests scripts docs package.json package-lock.json deploy/tencent/Dockerfile &&
sudo unzip -oq /home/ubuntu/gzh-contextual-images-20261015-v4.zip -d /home/ubuntu/GZH-agent-xinzhibei &&
cd deploy/tencent &&
sudo docker compose build app &&
sudo docker compose run --rm --no-deps --entrypoint node app -e "require('node:fs').accessSync('/app/server/index.mjs', require('node:fs').constants.R_OK); console.log('Startup file is readable')" &&
sudo docker compose up -d --no-deps --force-recreate app &&
sudo docker compose ps app
```

如果任何检查失败，后续步骤会停止，SSH 会话保持打开。不要删除持久卷或执行 `docker compose down -v`。需要回滚时用本次备份恢复源码并重新构建，服务器配置和数据卷继续保留。

### 已用旧包更新后出现 EACCES

若日志明确显示 `permission denied, open '/app/server/index.mjs'`，可以直接修正 Dockerfile，不必重新上传完整包。在 Ubuntu SSH 终端执行：

```bash
cd /home/ubuntu/GZH-agent-xinzhibei/deploy/tencent &&
sudo cp -p Dockerfile "Dockerfile.before-permission-fix-$(date +%Y%m%d-%H%M%S)" &&
sudo sed -i 's/^COPY \. \./COPY --chown=node:node . ./' Dockerfile &&
sudo grep -n -- 'COPY --chown=node:node' Dockerfile &&
sudo docker compose build app &&
sudo docker compose run --rm --no-deps --entrypoint node app -e "require('node:fs').accessSync('/app/server/index.mjs', require('node:fs').constants.R_OK); console.log('Startup file is readable')" &&
sudo docker compose up -d --no-deps --force-recreate app
```

单独修改宿主机源码所有者不能修复旧镜像。保持容器以 `node` 用户运行，不要为此更改 Compose 的运行用户或扩大数据卷权限。

应用重建后执行下面的 GET 检查（最多等待约一分钟），最后检查状态和本次日志：

```bash
cd /home/ubuntu/GZH-agent-xinzhibei/deploy/tencent &&
curl -fsS --retry 12 --retry-delay 2 --retry-connrefused --max-time 3 -o /dev/null -w 'HTTP %{http_code}\n' http://127.0.0.1:4175/api/bootstrap &&
sudo docker compose ps app &&
sudo docker compose logs --no-color --since 2m --tail 40 app
```

`HTTP 200` 表示应用接口已响应；`Restarting` 或其他异常仍需以新日志继续排查，不能仅凭镜像构建成功判断部署完成。当前本地 Windows 环境没有 Docker/Linux 运行时，Linux 容器启动仍需在服务器按以上步骤确认。

今后从已提交源码打包可运行 `python scripts/package-tencent-release.py artifacts/发布包名称.zip`；该工具保留正常的 Unix 读取/执行权限，自动检查 ZIP 内容、权限、服务器配置排除规则，并输出文件清单和 SHA256。也可单独运行 `python scripts/verify_tencent_release.py 发布包.zip`。

部署后清理浏览器缓存/强制刷新，上传一份测试产品文档，开启联网补图，输入“按上传资料介绍产品，加入中秋元素图片”。检查正文无缺料说明、核查事项在正文外、图像旁有示意来源、产品段落不被装饰图覆盖；再试手动换图。真实素材和来源验收完成前不要直接同步公众号。
