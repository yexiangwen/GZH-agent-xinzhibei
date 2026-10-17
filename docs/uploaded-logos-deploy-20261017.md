# 任意品牌上传 Logo · 2026-10-17

完整源码包：`gzh-uploaded-logos-20261017.zip`。包括自定义日期/专题提醒、此前 UI、服务器统一模型和 Linux 权限修复，以及本次通用 Logo 修正。代码提交与腾讯云部署分别进行，推送 GitHub 不会自动更新你现有服务器。

## 使用方法

1. 将自己的 Logo 以 PNG、JPG 或 WebP 上传到当前素材库。品牌不设名单，可用中英文品牌及自有公司名称。
2. 有视觉模型时，新图片会在后台逐张识别为「普通图片」「产品图片」或「品牌 Logo」，并建议品牌名称。产品上有小商标，仍属于产品图。看不清品牌名时不会硬猜。
3. 打开图片详情，核对「图片用途」「品牌名称」「品牌别名」，点「保存素材信息」。例如品牌名 Wencup，别名温杯；文件名即使是 IMG_001.png，也可按品牌和别名搜索。没有视觉模型时可直接手动填写，普通用户无需连接或填写模型 Key。
4. 新建文章使用对应的用户上传产品/公司资料。系统优先识别明确加入参考素材的 Logo；否则在本篇所选素材库里匹配同品牌上传 Logo。正文预览、HTML 导出和公众号草稿同步都保留这个独立的小标识。
5. 多品牌资料或不明确的 Logo 会留在正文外提示核对，可以把要用的一个 Logo 加入参考素材后重新生成。Logo 不充当封面或普通正文配图，不补产品参数，不混入事实来源。

**只使用用户上传的 Logo，不联网找图，不生成缺失 Logo，也不再自动使用旧的三品牌内置图。** 无法识别时允许手动确认，并不承诺任意模糊图都能准确识别。历史草稿和已复制的旧 Logo 保留。旧图片不会自动重新分类；需要 AI 新识别时，在详情点击「重新运行 AI 分类」。手动确认的品牌信息会在重分类和本地文件扫描更新时保留。

透明 Logo 转换为公众号需要的 JPEG 时使用白底，避免深色透明标志变成黑底。原始用户文件不修改；素材库权限、会话、数据卷和模型配置继续沿用。

自定义日期/专题提醒用法见 [提醒说明](reminders-logo-deploy-20261017.md)，其中旧 Logo 三品牌说明以本文件为准。

## 腾讯云更新

先将 ZIP 上传到服务器 `/home/ubuntu/`。下面命令在 Ubuntu SSH 终端执行，只复制代码块内部命令。确认当前目录是 `/home/ubuntu/GZH-agent-xinzhibei`，Compose 位于 `deploy/tencent`。源包排除了服务器 `.env`、Compose/override、Caddyfile、会话密钥和数据；保留现有数据卷，不执行 `docker compose down -v`。

```bash
cd /home/ubuntu/GZH-agent-xinzhibei &&
test -f deploy/tencent/compose.yaml &&
test -f deploy/tencent/Dockerfile &&
test -d server && test -d src && test -d public && test -d tests && test -d scripts && test -d docs &&
test -f package.json && test -f package-lock.json && test -f AGENTS.md &&
test -s /home/ubuntu/gzh-uploaded-logos-20261017.zip &&
sudo unzip -t /home/ubuntu/gzh-uploaded-logos-20261017.zip &&
sudo tar -czf "/home/ubuntu/before-uploaded-logos-$(date +%Y%m%d-%H%M%S).tar.gz" server src public tests scripts docs package.json package-lock.json AGENTS.md deploy/tencent/Dockerfile &&
sudo unzip -oq /home/ubuntu/gzh-uploaded-logos-20261017.zip -d /home/ubuntu/GZH-agent-xinzhibei &&
cd deploy/tencent &&
sudo docker compose build app &&
sudo docker compose run --rm --no-deps --entrypoint node app -e "require('node:fs').accessSync('/app/server/index.mjs', require('node:fs').constants.R_OK); console.log('Startup file is readable')" &&
sudo docker compose up -d --no-deps --force-recreate app &&
curl -fsS --retry 12 --retry-delay 2 --retry-connrefused --max-time 3 -o /dev/null -w 'HTTP %{http_code}\n' http://127.0.0.1:4175/api/bootstrap &&
sudo docker compose ps app &&
sudo docker compose logs --no-color --since 2m --tail 40 app
```

任一步失败则后续停止，SSH 会话保留。应看到 HTTP 200 和容器稳定运行，不能只凭镜像构建成功判断部署完成。Dockerfile 使用 `COPY --chown=node:node` 和 `USER node`，源码包普通文件权限为 0644、可执行文件为 0755。无需修改数据卷权限或将服务改为 root。

部署后强制刷新网页，用自己上传的 Logo 与相应产品资料测试生成；检查文末标识、HTML 导出后，再决定是否同步公众号。沿用原 SMTP 和模型配置，不需要新增服务账号；配置视觉模型后才能自动看图识别品牌，手动确认功能不依赖视觉模型。恢复旧版本时，用本次源码备份恢复并重新构建，保留服务器配置和持久化数据。

本地预览 `http://127.0.0.1:4193/materials` 使用内存里的模拟资料和模拟模型，未验证真实模型识别率或真实微信同步。它不能替代部署后的真实素材验收。
