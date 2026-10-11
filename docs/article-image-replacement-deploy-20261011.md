# 文章直接换图 · 2026-10-11

文章预览里的封面和每张正文图片均有“更换图片”。从草稿使用的素材库搜索并选择新图，确认后只修改这一处配图，原文、事实提醒和原参考资料保留。取消不改图。按当前专题和文章要求的可靠图片时间筛选；相对年份沿用原草稿时间。重复或相似图不可选，保存时再次核对。已同步微信的文章另存本地草稿，原微信记录保留。换图不调用模型、不重新识图分类、不自动同步。

本次增量包基于 main `b5ccf95`（配图与模糊/AI 搜索 v3 已部署的版本）。包含服务端、前端和测试；没有新依赖、数据库迁移、凭据或上传文件，不修改 Compose、Caddy、端口或持久化数据卷。尚未更新到配图搜索 v3 的服务器，应先安装该更新。前后端需要一起构建部署。

## Windows PowerShell：上传

下面命令只在自己的 Windows PowerShell 执行，不要粘贴到 Ubuntu 服务器终端。

```powershell
scp "C:\Users\ty\Documents\GitHub\GZH-agent-xinzhibei\artifacts\article-image-replacement-20261011.zip" ubuntu@101.33.35.233:/home/ubuntu/
```

## OrcaTerm Ubuntu 终端：备份、更新和重建

上传到 100% 后执行。适用于当前 `/home/ubuntu/GZH-agent-xinzhibei` Docker 部署。

```bash
set +e
cd /home/ubuntu/GZH-agent-xinzhibei &&
test -s /home/ubuntu/article-image-replacement-20261011.zip &&
test -f server/articleVision.mjs &&
test -f src/materialSearch.js &&
test -f deploy/tencent/compose.yaml &&
sudo tar -czf /home/ubuntu/before-image-replacement-$(date +%Y%m%d-%H%M%S).tar.gz server src tests AGENTS.md &&
sudo unzip -t /home/ubuntu/article-image-replacement-20261011.zip &&
sudo unzip -oq /home/ubuntu/article-image-replacement-20261011.zip -d /home/ubuntu/GZH-agent-xinzhibei &&
cd deploy/tencent &&
sudo docker compose build app &&
sudo docker compose up -d --no-deps --force-recreate app &&
sudo docker compose exec -T app sh -c 'test -f /app/server/articleImageReplacement.mjs && grep -l "更换封面图片" /app/dist/client/assets/*.js'
```

检查状态：

```bash
sudo docker compose ps app
sudo docker compose logs --tail 60 app
curl -sS -o /dev/null -w 'HTTP %{http_code}\n' http://127.0.0.1:4175/api/bootstrap
```

构建失败时停止在错误处，不继续重启。代码备份可解压回项目目录后重新 build/up；不要运行 `docker compose down -v`，不要覆盖实际 `.env` 或 Caddy 配置。此更新保留现有账号、素材和数据卷。

## 部署后验收

登录实际 HTTPS 网站并强制刷新。打开草稿，依次更换封面和正文图片，确认原文不变；取消后图片不变；从草稿记录重新打开可见新图。搜索可用专题/标签/描述，已用或相似图显示禁选原因。指定年份的文章不能选其他年份或无拍摄时间图片。已同步文章显示另存本地草稿提示，确认后原记录仍在。换图完成后核对画面与段落，再手动同步公众号。

本地测试使用隔离的内存数据库、模拟写作模型和测试图片；验证过浏览器操作与 390px 手机尺寸布局。实际手机浏览器及线上部署后的效果仍需在上述 HTTPS 网站验收。本地预览 `http://127.0.0.1:4189/` 不连接生产数据。
