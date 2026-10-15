# 腾讯云 UI 更新包 · 2026-10-15

本次包含新建文章视觉对齐、文章内直接换图、绿色邮箱登录页、打开网页自动弹出登录框、1 分钟邮箱验证码与重新发送、顶部并列的登录/邀请码按钮，以及素材库桌面式文件夹与大缩略图。

这是现有腾讯云 Docker 网站的完整源码更新包。包内的 `RELEASE-MANIFEST.json` 记录对应的 main 提交、文件清单和校验值。压缩包没有额外顶层目录，解压目标是原项目根目录。

代码推送与合入 main 不会自动更新腾讯云。本说明用于你手动部署，操作前确认服务器仍使用下面的目录与端口。

## 1. 上传文件：在 Windows 电脑操作

将 `gzh-ui-release-20261015.zip` 上传到服务器 `/home/ubuntu/`。可以使用腾讯云终端的上传功能，也可以在 **Windows PowerShell** 执行：

```powershell
scp "C:\Users\ty\Documents\GitHub\GZH-agent-xinzhibei\artifacts\gzh-ui-release-20261015.zip" ubuntu@101.33.35.233:/home/ubuntu/
```

这条 `scp` 不能粘贴到已经登录 Ubuntu 的远程终端。首次连接如询问主机身份，先与腾讯云控制台记录核对；不要把密码或私钥发到聊天中。

## 2. 检查：以下全部在腾讯云 Ubuntu 终端操作

现用项目根目录：`/home/ubuntu/GZH-agent-xinzhibei`；Compose 目录：`deploy/tencent`；现用应用容器一般为 `tencent-app-1`，宿主端口为 `127.0.0.1:4175`。

```bash
cd /home/ubuntu/GZH-agent-xinzhibei/deploy/tencent &&
test -s /home/ubuntu/gzh-ui-release-20261015.zip &&
test -f compose.yaml &&
sudo unzip -t /home/ubuntu/gzh-ui-release-20261015.zip &&
sudo docker compose ps app
```

若路径不存在、压缩包未找到或没有现有 app 服务，先停在这里核对实际部署目录。不要转去更新早期的 `/opt/gzh-agent-5bd2a1a` systemd 目录。

## 3. 备份原代码和服务器配置

继续留在上述 `deploy/tencent` 目录。

```bash
backup_time=$(date +%Y%m%d-%H%M%S) &&
sudo install -d -m 700 /home/ubuntu/gzh-backups &&
sudo tar -czf "/home/ubuntu/gzh-backups/ui-code-${backup_time}.tar.gz" \
  -C /home/ubuntu/GZH-agent-xinzhibei \
  src server public scripts tests package.json package-lock.json index.html vite.config.mjs .dockerignore deploy/tencent
```

备份目录只有 root 可以读取，可能包含服务器已有的私有配置，不要上传到 GitHub 或分享。

## 4. 更新源码并构建，旧容器此时继续运行

```bash
sudo unzip -oq /home/ubuntu/gzh-ui-release-20261015.zip \
  -d /home/ubuntu/GZH-agent-xinzhibei &&
sudo docker compose build app
```

必须看到构建成功后再继续。包内包含 `src`、`server`、`public`、依赖锁文件与 Dockerfile。包内不包含实际 `.env`、`.data`、数据库、上传素材、Caddyfile、Compose 文件或覆盖文件，因此会继续使用服务器原有 SMTP、模型密钥、端口、访问密码和持久卷。不要重置 `SESSION_SECRET`。

## 5. 短暂停机备份数据库与图片，然后切换新容器

以下命令从正在使用的容器读取实际数据挂载位置。SQLite 在停机后备份，保留数据库、WAL 和图片的一致状态。

```bash
current_app=$(sudo docker compose ps -q app) &&
test -n "$current_app" &&
data_path=$(sudo docker inspect "$current_app" --format '{{range .Mounts}}{{if eq .Destination "/app/.data"}}{{.Source}}{{end}}{{end}}') &&
test -n "$data_path" &&
sudo test -d "$data_path" &&
backup_time=$(date +%Y%m%d-%H%M%S) &&
sudo docker compose stop app &&
sudo tar -czf "/home/ubuntu/gzh-backups/ui-data-${backup_time}.tar.gz" -C "$data_path" . &&
sudo docker compose up -d --no-deps --force-recreate app
```

如果数据备份失败而应用已停止，先执行 `sudo docker compose start app` 恢复现有容器，再处理备份错误。不要运行 `docker compose down -v`，也不要删除数据卷。无需重启或重建 Caddy。

## 6. 检查部署结果

```bash
sudo docker compose ps app &&
sudo docker compose logs --tail 50 app
```

等 app 显示 `healthy`，再执行：

```bash
curl -fsS -o /dev/null -w 'HTTP %{http_code}\n' http://127.0.0.1:4175/api/bootstrap
```

预期为 `HTTP 200`。随后在电脑浏览器打开 `https://gzh.101-33-35-233.sslip.io/`，按 `Ctrl+F5` 刷新缓存。

- 未登录时自动弹出邮箱登录框；有效的邮箱登录状态会保留。
- 新建文章顶部能直接看到并列的“登录”和“邀请码”。已登录账号显示“已登录 / 切换”。
- 验证码在服务端签发后 60 秒过期。邮件、页面提示同步更新；重发后使用最新验证码。真实收信依赖服务器原有 SMTP，此更新不会另建发送服务。
- 点邀请码进入原有素材库邀请/加入流程；未登录先登录。打开窗口本身不会生成邀请码或加入素材库。
- `/materials` 首页是独立的图片、文档、品牌术语文件夹；打开图片后是更大的缩略图。
- 模糊搜索、AI 搜索、专题/图片时间筛选、上传、批量管理及文章换图继续可用。

HTTP 健康检查不代替这些页面检查。本更新没有替你发布公众号文章，也不代表已完成真实手机上传和真实邮箱收信验收。

## 回退

保留上述 `ui-code-*.tar.gz` 和 `ui-data-*.tar.gz`。如需退回旧 UI，先确认所选代码备份的时间，再将其解回原项目根目录，随后在原 Compose 目录重新执行 `sudo docker compose build app && sudo docker compose up -d --no-deps --force-recreate app`。正常代码回退不需要还原数据卷；不要把旧数据库直接覆盖到仍在运行的新容器上。
