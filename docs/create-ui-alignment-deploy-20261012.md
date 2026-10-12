# 新建文章页视觉对齐 · 2026-10-12

沿用当前绿色界面，统一新建文章页的字号、间距、圆角与控件尺寸。对话内容和输入区使用同一左右边距，左右底部操作区使用同一高度，生成和发布主按钮均为 44px。桌面标题上限 28px，手机文章标题 22px，说明文字加深以提高可读性。参考资料卡片在窄桌面完整保留，手机工具栏允许换行。输入框保留绿色聚焦边框和提示环。

样式在 `src/creation-ui.css`，限定在 `.creation-grid` 内。素材库、登录、模型设置等其他页面继续使用现有样式。Composer 只增加底部容器，原提交、快捷键、上传、选材、编辑、换图及同步逻辑保持原样。

本地已验证 320px、390px、1024px、1365px、1920px 宽度无横向溢出，桌面两侧底部边界一致；生成、文字编辑保存、封面换图、阅读模式及页面切换通过。110 项回归测试、前端构建和 4 项 Sites 检查通过。预览使用独立内存数据库和模拟模型，不代表实体手机或云端正式验收。

## 部署包

`artifacts/article-ui-alignment-20261012.zip` 基于 main `b5ccf95`，累计包含 10 月 11 日直接换图功能和本次视觉对齐。已安装换图包的服务器也可直接覆盖更新。不含 `.env`、数据库、上传文件或模型凭据，没有新依赖或数据库迁移。保留当前 Compose、Caddy、端口和持久化数据卷。

先在自己的 **Windows PowerShell** 上传，不要把这段粘贴到 Ubuntu 终端：

```powershell
scp "C:\Users\ty\Documents\GitHub\GZH-agent-xinzhibei\artifacts\article-ui-alignment-20261012.zip" ubuntu@101.33.35.233:/home/ubuntu/
```

上传到 100% 后，在 **OrcaTerm 的 Ubuntu 服务器终端** 执行：

```bash
set +e
cd /home/ubuntu/GZH-agent-xinzhibei &&
test -s /home/ubuntu/article-ui-alignment-20261012.zip &&
test -f server/articleVision.mjs &&
test -f src/materialSearch.js &&
test -f deploy/tencent/compose.yaml &&
sudo tar -czf /home/ubuntu/before-create-ui-$(date +%Y%m%d-%H%M%S).tar.gz server src tests AGENTS.md &&
sudo unzip -t /home/ubuntu/article-ui-alignment-20261012.zip &&
sudo unzip -oq /home/ubuntu/article-ui-alignment-20261012.zip -d /home/ubuntu/GZH-agent-xinzhibei &&
cd deploy/tencent &&
sudo docker compose build app &&
sudo docker compose up -d --no-deps --force-recreate app &&
sudo docker compose exec -T app sh -c 'test -f /app/src/creation-ui.css && grep -l "creation-footer-height" /app/dist/client/assets/*.css && grep -l "composer-footer" /app/dist/client/assets/*.js'
```

检查服务：

```bash
sudo docker compose ps app
sudo docker compose logs --tail 60 app
curl -sS -o /dev/null -w 'HTTP %{http_code}\n' http://127.0.0.1:4175/api/bootstrap
```

构建失败时停止在错误处；回退可解压上述代码备份后重新 build/up。不要运行 `docker compose down -v`。登录 HTTPS 网站并强制刷新后，检查新建文章页的底部对齐、手机工具栏、生成、编辑和换图操作，再核对需要同步的文章。
