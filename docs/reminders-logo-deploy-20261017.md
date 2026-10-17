# 自定义日期专题提醒与产品 Logo · 2026-10-17

> Logo 已按用户要求修正为任意品牌、仅用户上传。最新完整包为 `gzh-uploaded-logos-20261017.zip`，请使用 [新版部署与使用说明](uploaded-logos-deploy-20261017.md)。本页原包保留为历史记录。

源码包：`gzh-reminders-logo-20261017.zip`。这是从 `codex/contextual-online-images` 已提交源码生成的完整更新包；本次没有更新腾讯云、推送 main 或向公众号发送文章。

## 功能与使用

1. 登录后进入左侧「设置」→「专题与节日提醒」。在「自定义专题提醒」中填写或选择素材库专题，选择日期和时间（北京时间），点击「保存定时提醒」。只能保存未来时间；待发送前可取消。服务器每分钟检查一次，实际投递还受邮件服务延迟影响。
2. 想立即测试：同样填写专题、日期、时间，点击「立即发测试提醒」。它现在发邮件，日期只是测试场景，可以选过去或未来；不会修改服务器时间、不会占用正式节日提醒。每个账号最多每小时发送三封提醒测试邮件。
3. 到自己的登录邮箱打开标有【测试】的邮件，点击「接受」进入确认页，再点击「确认生成草稿」。打开链接本身不会生成内容。草稿留在「草稿记录」，测试草稿有独立提示；不会自动发到公众号。确认链接在实际发送后 48 小时过期。
4. 自定义提醒使用保存/测试时选择的素材库。专题匹配素材不足时保留待审核事项，不把提醒日期编成活动日期，不从网上补产品参数。
5. 「自动节日与周末提醒」是另一组开关。新默认设置为提前一天 09:00，周六与周日合并，通常周五发一次；节气可选。原账号的已保存类别保留，想接收周末提醒需勾选「周末」。开启后，当前仍有效的到期提醒会补检查，邮件记录防重复。
6. 新文章引用明确的 Apple/华为/三星产品资料时，会尝试在文末加入小型产品品牌 Logo。同库上传的明确 Logo 优先，其次使用已注明官方来源的静态资源。它不占正文图片位置，也不作为事实来源。历史文章不会自动修改，跨品牌或不明确的资料不会强加标识。

## 配置与验证边界

无需新增短信、搜图或提醒服务账号。沿用服务器现有 SMTP、模型环境变量和持久化数据。`APP_MODE=live` 使用服务器统一的 `AI_PROVIDER / AI_BASE_URL / AI_API_KEY / AI_MODEL / AI_VISION_MODEL`，普通用户无需再次填 Key。确保现有 `APP_ORIGIN` 与实际 HTTPS 网站地址一致，邮件确认链接依赖它。

本地预览：`http://127.0.0.1:4192/`，请点左侧「设置」。这是内存中的测试账号和模拟邮件/模型，不向真实邮箱投递，关闭进程后模拟数据消失。线上部署后，需用自己的真实邮箱点一次「立即发测试提醒」，确认收件及真实模型生成；本地模拟流程不能代替真实 SMTP/模型验收。在线插画来源的连通性排查依用户要求暂缓。

本次完整 Node 回归 189 项通过，生产前端和 Sites 构建通过。浏览器实测自选专题/日期/时间保存与取消、模拟邮件接受、一次确认生成本地草稿、Logo 加载；另用 390px iframe 检查单列布局，这不代表真实手机邮件或上传验收。修复了确认页 `no-referrer` 导致浏览器提交 `Origin: null` 被拦截的问题；继续拒绝其他站点的确认请求。

## 腾讯云现有 Docker 项目更新

先把 ZIP 上传到服务器 `/home/ubuntu/`。下面只在 Ubuntu SSH 终端执行，复制代码块内部的命令，别复制三个反引号，也别粘贴 Windows 文件路径。确认当前项目仍为 `/home/ubuntu/GZH-agent-xinzhibei`，Compose 位于 `deploy/tencent`。

包内排除了服务器 `.env`、Compose/override、Caddyfile 和用户数据。保留原会话密钥和数据卷，不执行 `docker compose down -v`。Dockerfile 位于 `deploy/tencent/Dockerfile`。

先检查与备份源码，再覆盖构建；任一步失败后续停止，SSH 会话不退出：

```bash
cd /home/ubuntu/GZH-agent-xinzhibei &&
test -f deploy/tencent/compose.yaml &&
test -f deploy/tencent/Dockerfile &&
test -d server && test -d src && test -d public && test -d tests && test -d scripts && test -d docs &&
test -f package.json && test -f package-lock.json && test -f AGENTS.md &&
test -s /home/ubuntu/gzh-reminders-logo-20261017.zip &&
sudo unzip -t /home/ubuntu/gzh-reminders-logo-20261017.zip &&
sudo tar -czf "/home/ubuntu/before-reminders-logo-$(date +%Y%m%d-%H%M%S).tar.gz" server src public tests scripts docs package.json package-lock.json AGENTS.md deploy/tencent/Dockerfile &&
sudo unzip -oq /home/ubuntu/gzh-reminders-logo-20261017.zip -d /home/ubuntu/GZH-agent-xinzhibei &&
cd deploy/tencent &&
sudo docker compose build app &&
sudo docker compose run --rm --no-deps --entrypoint node app -e "require('node:fs').accessSync('/app/server/index.mjs', require('node:fs').constants.R_OK); console.log('Startup file is readable')" &&
sudo docker compose up -d --no-deps --force-recreate app &&
sudo docker compose ps app
```

构建后检查接口和本次启动日志：

```bash
cd /home/ubuntu/GZH-agent-xinzhibei/deploy/tencent &&
curl -fsS --retry 12 --retry-delay 2 --retry-connrefused --max-time 3 -o /dev/null -w 'HTTP %{http_code}\n' http://127.0.0.1:4175/api/bootstrap &&
sudo docker compose ps app &&
sudo docker compose logs --no-color --since 2m --tail 40 app
```

应看到 `HTTP 200` 和容器稳定运行。若是 `Restarting`，保存新日志继续排查，不能只凭镜像构建成功判断服务可用。源码权限为普通文件 0644 / 可执行文件 0755，Docker 使用 `COPY --chown=node:node` 且以 `USER node` 运行；不需要修改数据卷权限或以 root 运行服务。

线上强制刷新页面后，先用自己的账号测试「自定义专题 → 立即发测试提醒 → 邮件接受 → 确认 → 草稿记录」。再保存一个未来的定时提醒验证后台投递。已有 SMTP 和模型配置正常时无需重新设置；若邮件服务不可用，维护者检查原服务器配置，勿在普通用户页面录入密钥。

需要回滚时先恢复本次源码备份，重新构建启动；服务器配置与持久数据继续保留。
