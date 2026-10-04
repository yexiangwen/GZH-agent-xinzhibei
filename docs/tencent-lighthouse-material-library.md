# 腾讯云素材库：从零部署操作单

**最终要看到的结果：**你和朋友在不同设备打开 `https://gzh.101-33-35-233.sslip.io/materials`，输入同一个访问密码，能看见同一批图片；任一方上传后，另一方刷新就能看到。图片和 SQLite 数据库放在腾讯云轻量服务器 `GZH-agent` 上。本次不迁移电脑或飞书中的旧图片，所以第一次打开云端素材库可能是空的。

**先分清三个位置：**“电脑”指你现在的 Windows 电脑；“腾讯云控制台”指浏览器里的服务器管理页面；“服务器终端”指点击腾讯云的“登录”后出现的黑色命令窗口。下面所有 `sh` 代码块都粘贴到**服务器终端**，不能粘贴到 Windows 的 PowerShell。命令一块一块执行，看见预期结果再往下走。

## 第 1 步：在电脑上准备部署文件

最省步骤的方式是使用我生成的干净部署包 `tencent-material-library-batch-topic-2026-10-04.zip`，它在电脑上的完整路径是 `C:\Users\ty\Documents\GitHub\GZH-agent-xinzhibei\artifacts\tencent-material-library-batch-topic-2026-10-04.zip`。它只包含项目代码和示例配置，不含你电脑里的 `.env`、飞书密钥、SQLite 数据或 `node_modules`。**不要自己把整个项目文件夹压缩后上传**，以免把密钥带上去。

如果想用 GitHub，也可以在 GitHub Desktop 中选择仓库 `GZH-agent-xinzhibei`，确认上方当前分支是 `codex/feishu`，点击顶部的 **Push origin**。随后打开 GitHub 上该分支，确认看得到 `deploy/tencent/compose.yaml`。GitHub 分支未推送前，服务器执行 `git clone` 拿不到这次代码。以下优先讲部署包方式；GitHub 下载方式放在第 4 步末尾。

## 第 2 步：登录腾讯云服务器

1. 在电脑浏览器打开腾讯云控制台，进入 **轻量应用服务器 → 服务器**。
2. 找到名称 **GZH-agent**、公网 IP **101.33.35.233** 的实例，确认状态为“运行中”。
3. 点击这台实例的 **登录**。如果出现 OrcaTerm 网页终端，选默认登录方式进入。
4. 在刚出现的服务器终端依次执行：

```sh
whoami
pwd
cat /etc/os-release
```

`whoami` 会显示登录用户名，`pwd` 会显示你的主目录位置，记住这个位置，后面上传 ZIP 要用。`cat /etc/os-release` 会显示 Ubuntu、Debian、TencentOS、CentOS 等系统名字。如果 `whoami` 显示 `root`，而命令提示 `sudo: command not found`，后文命令去掉开头的 `sudo` 即可。

## 第 3 步：开放网页端口

1. 回到 **GZH-agent** 的实例详情页，点上方 **防火墙** 标签。
2. 点 **添加规则**，创建一条入站规则：协议 **TCP**，端口 **80**，来源 **全部 IPv4 / 0.0.0.0/0**，保存。
3. 再建一条同样的规则，端口改为 **443**。不要删除原来的 **22**（远程登录）规则。80 用于 HTTPS 证书申请，443 用于浏览器访问。[腾讯云防火墙操作说明](https://cloud.tencent.com/document/product/1207/44577)
4. 回到服务器终端，确认域名指向这台服务器：

```sh
getent ahostsv4 gzh.101-33-35-233.sslip.io
```

输出里应能看到 `101.33.35.233`。如果没有，先不要继续，等域名解析正常。再检查 80/443 有没有被别的网站占用：

```sh
sudo ss -ltnp | grep -E ':(80|443)[[:space:]]'
```

**没有任何输出是正常的。**若有输出，说明已有程序占用网页端口，先不要强行停掉它；需要确定那个程序是什么，再把新网站接到现有代理中。

## 第 4 步：安装 Docker，并把项目放到服务器

先看看 Docker 是否已安装：

```sh
sudo docker compose version
```

若显示版本号，直接跳到下面“上传部署包”。若提示 `docker: command not found`，在**服务器终端**逐行执行：

```sh
curl -fsSL https://get.docker.com -o get-docker.sh
sudo sh get-docker.sh
sudo systemctl enable --now docker
sudo docker compose version
```

最后一行必须显示 Compose 版本。若 Docker 已安装但只提示 `docker: 'compose' is not a docker command`，**不要重装 Docker**：Ubuntu/Debian 执行 `sudo apt-get update`、`sudo apt-get install -y docker-compose-plugin`；TencentOS/CentOS 执行 `sudo dnf install -y docker-compose-plugin`，然后重试 `sudo docker compose version`。这里采用 Docker 官方面向测试环境的便捷安装脚本；如果脚本报错，请停在这一步，记录错误，再按[对应 Linux 发行版的官方安装步骤](https://docs.docker.com/engine/install/)处理，不要反复运行安装脚本。[Docker 说明](https://docs.docker.com/engine/install/ubuntu/#install-using-the-convenience-script)、[Compose 插件说明](https://docs.docker.com/compose/install/linux/)

**上传部署包：**回到腾讯云实例详情页，点击 **文件管理**。进入刚才 `pwd` 显示的主目录，点 **上传文件**，在 Windows 文件选择窗口中选中 `tencent-material-library-batch-topic-2026-10-04.zip`。上传完成后回到服务器终端执行：

```sh
cd ~
ls -lh tencent-material-library-batch-topic-2026-10-04.zip
unzip -o tencent-material-library-batch-topic-2026-10-04.zip
cd GZH-agent-xinzhibei/deploy/tencent
ls
```

`ls -lh` 应显示 ZIP 文件大小；最后一个 `ls` 应列出 `Dockerfile`、`compose.yaml`、`Caddyfile.example`。如果 `unzip: command not found`，Ubuntu/Debian 执行 `sudo apt-get update` 和 `sudo apt-get install -y unzip`；TencentOS/CentOS 执行 `sudo dnf install -y unzip`，然后重试解压。若你的文件管理上传到了别的目录，先用 `cd 上传到的目录`，再执行 `ls` 和 `unzip`。

**GitHub 方式（不用 ZIP 时）：**先确认第 1 步已经 Push origin，然后在服务器终端执行：

```sh
cd ~
git clone --branch codex/feishu https://github.com/yexiangwen/GZH-agent-xinzhibei.git
cd GZH-agent-xinzhibei/deploy/tencent
ls
```

若仓库是私有的，匿名 `git clone` 会失败；此时用上面的部署包方式，不要把 GitHub 账号密码写进命令或聊天。如果 `git: command not found`，先按系统发行版安装 Git，或直接走部署包方式。

## 第 5 步：设置站点地址和访问密码

确保服务器终端当前在 `GZH-agent-xinzhibei/deploy/tencent` 目录。执行：

```sh
pwd
cp .env.example .env
cp Caddyfile.example Caddyfile
cat .env
```

`pwd` 末尾应是 `/GZH-agent-xinzhibei/deploy/tencent`；`cat .env` 应显示 `APP_MODE=demo` 和 `APP_ORIGIN=https://gzh.101-33-35-233.sslip.io`。**不要复制电脑上原来的 `.env`**，那里可能有飞书密钥。本部署的 `compose.yaml` 已强制选 SQLite。

现在给这个网页设访问密码。在服务器终端执行：

```sh
sudo docker run --rm -it caddy:2-alpine caddy hash-password
```

首次运行会下载 Caddy 镜像。随后输入你自定的强密码并按回车；输入时屏幕不显示字符，这是正常的。终端会输出一整行以 `$2a$` 开头的**密码哈希**。复制这一整行并暂时留着，**不要把明文密码发给我、写进 GitHub 或截图分享**。[Caddy 密码命令说明](https://caddyserver.com/docs/command-line#caddy-hash-password)

执行 `nano Caddyfile`。你会看到：

```text
basic_auth {
    studio REPLACE_WITH_CADDY_PASSWORD_HASH
}
```

只把 `REPLACE_WITH_CADDY_PASSWORD_HASH` 换成刚才复制的整行哈希。`studio` 是固定的网页用户名，前后的空格和其他行都保留；不要在哈希外加引号。按 **Ctrl+O → 回车 → Ctrl+X** 保存并退出。再执行：

```sh
chmod 600 .env Caddyfile
grep REPLACE_WITH Caddyfile
sudo docker compose config --quiet
sudo docker run --rm -v "$PWD/Caddyfile:/etc/caddy/Caddyfile:ro" caddy:2-alpine caddy validate --config /etc/caddy/Caddyfile
```

`grep` **没有输出**才表示占位文字已经替换；`docker compose config --quiet` 没有报错即通过；最后一行应显示配置有效。若提示找不到 `nano`，Ubuntu/Debian 执行 `sudo apt-get install -y nano`，TencentOS/CentOS 执行 `sudo dnf install -y nano`。

## 第 6 步：启动并打开网站

仍在 `deploy/tencent` 目录，执行：

```sh
sudo docker compose up -d --build
sudo docker compose ps
```

第一次构建会下载 Node 镜像并安装依赖，可能需要几分钟。`ps` 中 `app` 最终应显示 **healthy**，`caddy` 应显示 **Up/运行中**；若刚启动只显示 `starting`，等约 30 秒再运行一次 `sudo docker compose ps`。Caddy 会为这个已解析的公共域名申请 HTTPS 证书。[Caddy 自动 HTTPS 说明](https://caddyserver.com/docs/automatic-https)

在**电脑浏览器**打开：**https://gzh.101-33-35-233.sslip.io/materials**。弹出浏览器账号框时，用户名填 `studio`，密码填你在第 5 步输入的**明文密码**，不是哈希。进入网站后若看到“体验演示”，点击它。不要打开 `http://127.0.0.1:4173/materials` 来检查云端；`127.0.0.1` 只会连接这台电脑上的旧本地网站。

## 第 7 步：电脑和手机各上传一次，确认共享

1. **电脑测试：**在电脑的云端 `/materials` 页面，选一张小于 20 MB 的 JPG、PNG 或 WebP 图片。点击上传后等“正在上传”结束并出现成功反馈；刷新网页，确认仍能看到图片。
2. **另一设备查看：**让朋友在另一台电脑或手机上打开同一 `https://gzh.101-33-35-233.sslip.io/materials`，输入同一账号和密码，进入演示工作空间并刷新，确认看到了第 1 张图。最好让手机关闭 Wi-Fi，用移动网络测一次。
3. **另一设备上传：**让朋友再上传一张不同图片。你在自己的电脑打开**云端域名**并刷新，应看到第 2 张图。

这三项都成功，才算完成跨设备验收。如果上传后显示“结果不确定”或网络中断，**先刷新列表查看是否已经入库，再重试**，避免重复上传。服务器上的新素材库不会自动显示旧飞书/电脑本地素材；本次按你的要求不迁移旧数据。

## 第 8 步：按现象排查

所有排查命令都在服务器终端的 `deploy/tencent` 目录执行：

```sh
sudo docker compose ps
sudo docker compose logs --tail=80 app
sudo docker compose logs --tail=80 caddy
```

| 你看到的现象 | 先检查什么 |
| --- | --- |
| 域名完全打不开 | 服务器是否运行；域名是否解析到 `101.33.35.233`；腾讯云防火墙是否开放 TCP 80/443；是否有其他程序占用端口。 |
| 浏览器提示证书问题 | 看 `caddy` 日志；检查域名解析和 80/443。不要用 `http://` 上传。 |
| 显示 502 | 看 `app` 是否 healthy，再看 `app` 日志。 |
| 浏览器反复要账号密码 / 显示 401 | 检查用户名是否为 `studio`，输入的是设置时的**明文密码**；进入网站后还需点“体验演示”。 |
| 显示 403 | 检查 `.env` 中 `APP_ORIGIN` 与浏览器地址都精确为 `https://gzh.101-33-35-233.sslip.io`。 |
| 上传显示 413 | 单张图片不能超过 20 MB；入口请求体上限是 25 MB。 |
| 手机能上传、电脑不能 | 用电脑另一浏览器打开同一云端网址再试；查看 `caddy` 日志是否出现电脑这次 `POST /api/materials`。若没有，请检查电脑浏览器代理/网络；若有，记下状态码并看 `app` 日志。 |
| 上传成功但刷新不见 | 确认两边都打开云端域名，并且在同一个演示工作空间；检查 `app` 日志和 Docker 数据卷。 |

发给我排查信息时，发**报错文字或日志中相关几行**即可；不要发送密码哈希、`.env`、Cookie 或完整浏览器请求头。Caddy 的访问日志默认会遮盖常见认证头，仍应避免公开整份日志。[Caddy 访问日志说明](https://caddyserver.com/docs/caddyfile/directives/log)

## 以后更新与备份

素材存在 Docker 的 `material_data` 数据卷中，重建应用不会删除。**不要执行 `docker compose down -v`**，`-v` 会删除数据卷。更新前可先暂停应用并备份：

```sh
cd ~/GZH-agent-xinzhibei/deploy/tencent
sudo docker compose stop app
sudo docker cp "$(sudo docker compose ps -aq app):/app/.data" "./material-backup-$(date +%F)"
sudo docker compose start app
```

备份目录包含图片、SQLite 数据库和会话密钥，要妥善保管。**当前这台服务器的 80/443 端口由系统 Caddy 占用**，更新应用时应在 `deploy/tencent` 目录只重建 `app`：`sudo docker compose up -d --build --no-deps app`。不要启动 Compose 中的 `caddy` 服务，否则端口会冲突。若用 ZIP 更新代码，保留现有的 `.env`、`compose.override.yaml` 和 Docker 数据卷。

## 可选：接入低成本 AI 图片分类

网站不需要在腾讯云服务器上安装视觉模型。上传请求先保存图片到现有数据卷并返回成功，之后服务器在后台逐张调用视觉模型。失败的图片会显示“识别失败”，可手动重试；已经入库的旧图片不会因为填入密钥就自动批量扣费。模型不会改写 EXIF 或文件名得出的图片时间；活动日期只在图片中明确可读时才作为建议显示。

**当前已运行旧版网站时，先更新代码：**将本机 `artifacts/tencent-material-library-batch-topic-2026-10-04.zip` 上传到服务器的 `/home/ubuntu`，然后在服务器执行 `cd /home/ubuntu` 和 `unzip -o tencent-material-library-batch-topic-2026-10-04.zip`。压缩包不含 `deploy/tencent/.env`、`compose.override.yaml`、`Caddyfile` 或 Docker 数据卷，不会覆盖现有密钥与素材。完成下面的模型配置后，只重建 `app` 服务。

1. 在[腾讯云 TokenHub 控制台](https://console.cloud.tencent.com/lkeap/tokenhub)开通 **DeepSeek-V4.1-Flash 原厂直供**，创建专供这个网站使用的 API Key，并确认开通的是**广州**还是**新加坡**地域。Key 与接口地址必须属于同一地域；跨地域不能调用。[API 使用说明](https://cloud.tencent.com/document/product/1823/130078)
2. 在服务器执行 `cd ~/GZH-agent-xinzhibei/deploy/tencent`，再执行 `nano .env`。保留原有的 `APP_MODE` 和 `APP_ORIGIN`；若之前配置过百炼，先把旧的 `AI_BASE_URL`、`AI_API_KEY`、`AI_VISION_MODEL` 三行替换为以下三行，不要重复添加：

   ```dotenv
   AI_BASE_URL=https://tokenhub.tencentmaas.com/v1
   AI_API_KEY=在这里填写你的TokenHub_API_Key
   AI_VISION_MODEL=deepseek/deepseek-flash
   ```

   上例适用于**广州地域**；若在新加坡地域开通，将第一行改为 `AI_BASE_URL=https://tokenhub-intl.tencentmaas.com/v1`。只做图片分类时无需设置 `AI_MODEL`。按 `Ctrl+O`、回车、`Ctrl+X` 保存。不要把 `.env`、Key 或终端里显示的密钥发给别人。[图片理解格式](https://cloud.tencent.com/document/product/1823/136956) · [模型标识与能力](https://cloud.tencent.com/document/product/1823/130051)
3. 在同一目录执行：

   ```sh
   chmod 600 .env
   sudo docker compose up -d --build --no-deps app
   sudo docker compose ps app
   ```

   等 `app` 变成 `healthy`。进入 `/materials`，上传一张新图片；应先看到“上传成功”，然后看到“排队识别／正在识别”，最后出现“AI 建议”或“待确认”。如果出现“识别失败”，检查 `sudo docker compose logs --tail=50 app`，核对地域、Base URL、模型权限和额度。日志或截图中不要包含 Key。旧图片可在编辑窗口点击“重新运行 AI 分类”，不会在填入密钥后自动批量识别。

模型调用按实际输入和输出 token 收费，价格及额度以[TokenHub 模型价格](https://cloud.tencent.com/document/product/1823/130055)和控制台账单为准。正常运行时每张新图只自动调用一次，单线程排队，并把发送给模型的图片缩到最长边 1536 像素、限制分类回复长度；识别中途重启会标记失败，由你决定是否重试，避免不确定情况下自动再次扣费。建议在腾讯云控制台设置消费提醒。

当前配置是**有密码保护的共享演示工作空间**，拥有密码的人也能进入网站的其他演示功能，暂时没有逐人权限。素材库限制为每工作空间最多 200 张、总计 500 MB。`sslip.io` 是临时测试域名；以后换自有域名时，改 `deploy/tencent/.env` 的 `APP_ORIGIN` 与 `Caddyfile` 第一行，重新指向服务器并重启即可，数据卷不需要迁移。正式接微信小程序 `web-view` 时，还需按微信平台要求配置业务域名。
