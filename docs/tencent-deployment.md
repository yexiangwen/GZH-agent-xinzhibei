# 腾讯云部署记录

## 当前部署

| 项目 | 配置 |
| --- | --- |
| 平台 | 腾讯云轻量应用服务器，中国香港 |
| 系统 | Ubuntu 24.04，Node.js 24 |
| 公网 IPv4 | `101.33.35.233` |
| 临时域名 | `gzh.101-33-35-233.sslip.io` |
| 入口 | <https://gzh.101-33-35-233.sslip.io/> |
| 应用目录 | `/opt/gzh-agent-5bd2a1a` |
| 服务 / 运行账号 | `gzh-agent` / `gzhstudio` |
| 后端监听 | `127.0.0.1:4174` |
| HTTPS 代理 | Caddy，公网 TCP 80 / 443 |

2026-10-03 部署以提交 `5bd2a1a` 的源码为基础，并应用本分支中的 loopback 代理设置。后续在分支提交的改动不会自动更新服务器，需另行部署。Git 保存代码、配置模板和操作记录，不保存腾讯云实例本身或线上用户数据。

## 配置文件

- [Caddyfile](../deploy/tencent/Caddyfile)：安装到 `/etc/caddy/Caddyfile`，HTTPS 代理到本机后端；公网邮件管理接口返回 404。
- [systemd 服务](../deploy/tencent/gzh-agent.service)：安装到 `/etc/systemd/system/gzh-agent.service`，使用独立账号运行，开机启动，异常退出后重启。
- [环境变量模板](../deploy/tencent/env.example)：真实值仅保存在应用目录的 `.env`，所有密钥模板留空。
- [HTTPS 配置脚本](../artifacts/configure-https.sh)：用于已准备好当前目录、`.env`、构建结果和 systemd 服务的服务器。安装 Caddy、保留私有备份、更新 HTTPS origin 与代理设置、运行测试并验证公网 HTTPS。脚本针对上述部署目录，执行前需检查路径；它会替换服务器的 Caddyfile。

`APP_MODE=live` 关闭演示登录；`APP_ORIGIN` 必须与用户访问网址一致；`TRUST_PROXY=loopback` 仅信任同机代理，验证码限流可识别不同访客。无需开放后端 4174 端口。腾讯云防火墙允许 TCP 80 和 443，保留已有 SSH 登录规则。

SMTP 由开发者配置一次。普通用户只用自己的邮箱收验证码，不接触 SMTP 配置。模型配置、素材和文章按登录工作空间隔离。公众号同步仍需有效公众号配置及微信接口权限，网站上线不代表已接通公众号。

## 更新与备份

更新代码时保留服务器 `.env` 和整个 `.data` 目录，其中包含 SQLite 数据库、上传素材和必要的持久数据。不要用本地 `.data` 覆盖线上数据，也不要更换现有 `SESSION_SECRET`，否则加密的已存凭据无法解密。

数据库备份应先停止应用服务，再复制完整 `.data`，同时私下保管 `.env`；备份完成后启动服务。备份放在应用静态文件目录之外。`.env` 由 `gzhstudio` 持有，权限 600；`.data` 目录权限 700。

更新后运行 `npm ci`、`npm test` 和 `npm run build`，成功后重启 `gzh-agent`。若更换应用目录，必须同步修改服务模板的 `WorkingDirectory`、`ExecStart`、`ReadWritePaths`，并安排数据迁移，不能直接切到空目录。

以下命令用于服务器上的只读检查，不会发送验证码或创建草稿：

```bash
systemctl is-active gzh-agent caddy
curl -fsS http://127.0.0.1:4174/api/bootstrap
curl -fsS https://gzh.101-33-35-233.sslip.io/api/bootstrap
curl -s -o /dev/null -w '%{http_code}\n' https://gzh.101-33-35-233.sslip.io/api/mail-settings
```

应用和代理应为 `active`，bootstrap 应返回正式模式，公网 `/api/mail-settings` 应返回 404。实际邮箱收信与登录还需通过网页验证。

该域名目前使用 sslip.io 的 IP 映射。将来改用自有域名时，更新 DNS、Caddyfile 和服务器 `APP_ORIGIN`，验证 HTTPS 后再分享新入口。
