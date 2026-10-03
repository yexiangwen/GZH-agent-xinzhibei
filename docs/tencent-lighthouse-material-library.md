# 腾讯云轻量服务器：共享素材库部署

这份操作单适用于当前腾讯云 Lighthouse Linux 服务器（公网 IP `101.33.35.233`）和试验域名 `gzh.101-33-35-233.sslip.io`。部署后，手机和电脑都打开 `https://gzh.101-33-35-233.sslip.io/materials`，访问同一份素材。图片文件及 SQLite 数据库存放在服务器的 Docker 数据卷里；飞书和阿里云代码保留，但本部署强制选择 SQLite。

> 先决条件：本分支已在 GitHub Desktop 推送到共享仓库。只创建域名解析还不会启动网站。以下命令均在**腾讯云服务器终端**执行，不是在自己电脑的 PowerShell 中执行。不要把访问密码、配置文件或备份发到 GitHub。

## 1. 打开服务器终端，准备网络

1. 在腾讯云轻量服务器控制台选中 `GZH-agent`，点“登录”或 OrcaTerm，打开服务器终端。
2. 运行 `cat /etc/os-release` 查看系统。如果已装 Docker，运行 `sudo docker compose version`；有版本号就跳过下一节的安装。
3. 在这台服务器的“防火墙”页面，允许入站 TCP **80、443**。保留原有 SSH 22 规则。80 用于申请和续签 HTTPS 证书，443 用于实际访问。若系统内另启用了 `ufw`，也运行 `sudo ufw allow 80/tcp` 和 `sudo ufw allow 443/tcp`。
4. 确认 `gzh.101-33-35-233.sslip.io` 指向 `101.33.35.233`。若 80/443 已被其他网站占用，需要先在现有反向代理中添加此站点，不能让两个服务同时绑定相同端口。

## 2. 安装 Docker（尚未安装时）

这是小规模试用，Docker 官方的安装脚本可以减少系统差异；正式长期运维可按 [Docker Engine 官方分发行版安装说明](https://docs.docker.com/engine/install/)换成软件仓库安装。

```sh
curl -fsSL https://get.docker.com -o get-docker.sh
sudo sh get-docker.sh
sudo systemctl enable --now docker
sudo docker compose version
```

如果最后一行没有显示 Compose 版本，按 [Docker Compose 官方安装说明](https://docs.docker.com/compose/install/linux/)安装插件后再继续。如果服务器用 root 登录且没有 `sudo`，以下命令省略 `sudo`。

## 3. 下载项目和准备配置

```sh
git clone --branch codex/feishu https://github.com/yexiangwen/GZH-agent-xinzhibei.git
cd GZH-agent-xinzhibei/deploy/tencent
cp .env.example .env
cp Caddyfile.example Caddyfile
```

如果提示分支不存在，先回到电脑端 GitHub Desktop，把 `codex/feishu` 分支推送到 GitHub；若仓库是私有的，需要用有权访问的 GitHub 账号或先下载该分支 ZIP 再上传服务器。不要复制电脑上的旧 `.env`：里面可能含飞书密钥，服务器版只需要这里的配置。

给网页设置一个独立的访问密码。运行下面的命令，输入密码时终端不会显示字符；命令输出一行以 `$2a$` 开头的哈希。**复制哈希，不要复制明文密码到配置文件**。

```sh
sudo docker run --rm -it caddy:2-alpine caddy hash-password
```

用 `nano Caddyfile` 打开文件，将 `REPLACE_WITH_CADDY_PASSWORD_HASH` 替换为刚得到的整行哈希，保留前面的 `studio` 和空格。按 `Ctrl+O`、回车保存，再按 `Ctrl+X` 退出。`studio` 是访问用户名，密码是刚才输入的明文。配置中的域名已经写好，不需要购买域名。运行：

```sh
chmod 600 .env Caddyfile
sudo docker compose config --quiet
```

若上一步报配置错误，先检查 `.env` 和 `compose.yaml`。还要确认 `Caddyfile` 中已没有 `REPLACE_WITH_CADDY_PASSWORD_HASH`，且哈希完整。不要把配置内容或密码贴到聊天中。

## 4. 启动网站

```sh
sudo docker compose up -d --build
sudo docker compose ps
```

第一次构建可能要下载 Node 和 Caddy 镜像。`app` 应显示 `healthy`，`caddy` 应显示运行中。然后在电脑浏览器打开：

**https://gzh.101-33-35-233.sslip.io/materials**

浏览器会先要求输入网页访问账号：用户名 `studio`，密码为你自己在上一步设置的密码。进入网站后，如出现“体验演示”按钮，点它进入共享工作空间。把这个网址和访问密码私下发给测试伙伴；不必让伙伴安装代码或配置飞书。

## 5. 用两台设备核对上传

1. 在电脑打开上述网址，选一张小于 20 MB 的 JPG、PNG 或 WebP 图片上传，等页面显示成功。刷新素材列表，确认缩略图仍在。
2. 让朋友在另一网络的手机或电脑打开**同一个网址**、输入同一访问密码并刷新 `/materials`，确认能看到这张图片。
3. 再让朋友上传一张不同的图片。你在自己电脑刷新 `/materials`，应看到新图。这样才证明跨设备共享和双向上传。

上传经由同一 HTTPS 域名到腾讯云服务器，网页和接口由同一个应用提供，避免了此前临时隧道断开导致的电脑端连接关闭/524。浏览器兼容性仍须按上面的真实电脑和手机操作验证，代码本身无法保证公网、代理或防火墙永不故障。

## 常用排查

在服务器的 `deploy/tencent` 目录运行：

```sh
sudo docker compose ps
sudo docker compose logs --tail=80 app
sudo docker compose logs --tail=80 caddy
```

| 现象 | 首先检查 |
| --- | --- |
| 域名打不开或 HTTPS 证书未生成 | `gzh.101-33-35-233.sslip.io` 是否仍解析到 `101.33.35.233`；腾讯云防火墙和系统防火墙是否开放 80/443；Caddy 日志。 |
| 显示 502 | `app` 是否 healthy；查看 app 日志。 |
| 显示 401 | 网页访问密码是否正确；进入网站后是否点了“体验演示”。 |
| 显示 403 | `.env` 的 `APP_ORIGIN` 应为 `https://gzh.101-33-35-233.sslip.io`，浏览器应使用完全相同的网址。 |
| 上传返回 413 | 单图上限为 20 MB；网页入口的请求体上限为 25 MB。 |
| 只有某台电脑上传失败 | 先在这台电脑的其他浏览器测试同一网址，再检查该电脑的代理和浏览器网络面板；同时查看服务器日志是否收到上传请求。若未收到，请检查电脑到该域名的网络路径。 |
| 上传成功但刷新后消失 | 查看 app 日志和 `material_data` 数据卷是否仍在；不要运行 `docker compose down -v`。 |

## 更新和备份

在服务器项目根目录更新代码，再返回部署目录重建。更新前先备份数据：

```sh
cd ~/GZH-agent-xinzhibei/deploy/tencent
sudo docker compose stop app
sudo docker cp "$(sudo docker compose ps -aq app):/app/.data" "./material-backup-$(date +%F)"
sudo docker compose start app
```

备份目录包含 SQLite 数据库、上传图片和会话密钥，妥善保管。随后更新代码：

```sh
cd ~/GZH-agent-xinzhibei
git pull
cd deploy/tencent
sudo docker compose up -d --build
```

这个试用配置用一个演示工作空间，持有访问密码的人共享同一批素材和网站演示数据；目前不区分每个人的编辑权限。不要公开密码。素材库当前还有每空间 200 张、总量 500 MB 的应用限制。以后换自有域名时，只需将 `deploy/tencent/.env` 中的 `APP_ORIGIN` 和 `deploy/tencent/Caddyfile` 第一行改成新域名、把 DNS 指向服务器，然后重启服务；数据卷不需要迁移。未来接微信小程序 `web-view` 时，需使用已配置 HTTPS 且符合微信平台要求的正式业务域名。
