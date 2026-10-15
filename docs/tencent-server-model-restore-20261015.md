# 恢复服务器统一模型 · 2026-10-15

## 原因与修复

之前的 `tencent-server-managed-model-update-v2.zip` 中已有服务器统一模型补丁，但未进入本次发布所用的分支。完整源码更新覆盖了补丁，退回“账号自行配置模型”的旧逻辑；残留的停用账号设置还会阻止读取服务器模型。本次把该行为正式纳入跟踪源码和回归测试。

- `APP_MODE=live` 下统一读取服务器原有的 `AI_PROVIDER`、`AI_BASE_URL`、`AI_API_KEY`、`AI_MODEL`、`AI_VISION_MODEL`。所有登录账号均使用该服务，旧账号模型记录保留但不再覆盖服务器配置。
- 正式站的模型设置页只显示服务状态及主动连接检查，不再要求输入 Key。账号配置的保存、停用、清除和测试接口在正式模式下被拒绝，避免误操作。
- `APP_MODE=demo` 的独立工作空间配置仍保留；文章事实、联网配图、上传、登录和数据归属不改动。
- 保留 Docker 的源码所有权修复及正常 ZIP Unix 文件权限。
- 模型检查经过登录校验并限流；只在主动点击时请求服务器模型，图片检查使用系统测试图，不发送用户素材。配置存在不代表真实连接通过。

## 当前 Docker 项目更新

这是本次联网配图发布后的修复补丁。把 `gzh-model-restore-20261015.zip` 上传到 `/home/ubuntu/`，在已经连接的 Ubuntu 终端复制执行下面整段。不要把 Windows 路径放进 Ubuntu 上传命令。

```bash
cd /home/ubuntu/GZH-agent-xinzhibei &&
test -f deploy/tencent/compose.yaml &&
test -f deploy/tencent/Dockerfile &&
test -s /home/ubuntu/gzh-model-restore-20261015.zip &&
sudo unzip -t /home/ubuntu/gzh-model-restore-20261015.zip &&
sudo tar -czf "/home/ubuntu/before-model-restore-$(date +%Y%m%d-%H%M%S).tar.gz" server src tests docs AGENTS.md deploy/tencent/Dockerfile &&
sudo unzip -oq /home/ubuntu/gzh-model-restore-20261015.zip -d /home/ubuntu/GZH-agent-xinzhibei &&
cd deploy/tencent &&
sudo docker compose build app &&
sudo docker compose run --rm --no-deps --entrypoint node app -e "require('node:fs').accessSync('/app/server/index.mjs', require('node:fs').constants.R_OK); console.log('Startup file is readable')" &&
sudo docker compose up -d --no-deps --force-recreate app &&
curl -fsS --retry 12 --retry-delay 2 --retry-connrefused --max-time 3 -o /dev/null -w 'HTTP %{http_code}\n' http://127.0.0.1:4175/api/bootstrap
```

修复包不包含 `.env`、Compose、Caddyfile、session secret、数据库、素材、依赖目录。保留原持久卷；不要执行 `down -v` 或修改 Key。只更新并重建应用服务。

## 检查

1. 登录后强制刷新网页，设置页应显示“模型服务”“服务器统一提供”，并读取已有文章/图片型号；不应出现密钥输入框。
2. 可以继续用现有素材生成文章。主动点击“检查文章和图片服务”才会发起测试；测试消耗少量模型用量，不等于重新配置连接。
3. 若仍显示服务暂不可用，先执行以下**只输出是否存在、不输出值**的检查，再提供结果。不要直接输出 `.env` 或完整 Docker inspect：

```bash
cd /home/ubuntu/GZH-agent-xinzhibei/deploy/tencent &&
sudo docker compose exec -T app node -e "for (const k of ['AI_PROVIDER','AI_BASE_URL','AI_API_KEY','AI_MODEL','AI_VISION_MODEL']) console.log(k + ': ' + (process.env[k] ? 'present' : 'missing'))"
```

`AI_PROVIDER` 缺少时仍按原补丁从模型名推断 DeepSeek，否则使用 OpenAI 兼容协议；其他项必须以服务器现有服务的实际配置为准。不得为了显示已连接而填假密钥、猜测模型 ID、把图片模型当文章模型或覆盖已有服务器配置。

## 本地验证与限制

158 项完整 Node 测试通过，前端及 Sites 产物构建通过。新增测试覆盖旧账号停用记录不阻止服务器模型、所有账号共享服务器模型且不暴露密钥、正式模式配置接口只读、连接检查实际发起文字和图片请求、正式模式生成文章确实使用服务器参数，以及状态界面不显示密钥表单。

浏览器检查使用独立内存账号和明确标记的模拟模型，页面无控制台错误。本环境未读取腾讯云真实密钥，也没有在真实服务器上调用收费模型；实际云端连接需在更新后通过服务检查或真实生成确认。

完整源码修正版为 `gzh-contextual-images-20261015-v4.zip`，包括本次模型修复和之前的权限修复。旧 v1/v2/v3 包不应再用于覆盖本次修复。
