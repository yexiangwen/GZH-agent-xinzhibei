# 配图与素材搜索更新 · 2026-10-08

本次是现有应用的增量代码更新，基于 `ef6ef8c`（已包含共享素材库和文章自动取图）。不含凭据、数据库、上传文件，也不改 Compose、Caddy、端口或数据卷。无需新增依赖和数据库迁移。服务端与前端必须一起更新，仅刷新本地页面不会更新云端逻辑。

## 行为

- 自动配图不再固定四张。篇幅与明确张数仅决定候选参考上限，例如 800 字参考六张、2000 字参考十二张，自动上限十六张，总参考素材仍最多二十份。只放相关、不同且有自然段落位置的图片，少配或零配均正常；不拆正文、不扩写来凑数量。
- 保留当前专题、人工专题修正、可靠图片时间和手动选图。结合本地图像指纹与已有说明/标签，减少近似图片并覆盖已有材料支持的不同环节。数量不能保证每次达到，也不能保证所有裁剪或角度变化都被识别。
- 新上传图片保存视觉指纹；旧图在推荐或手动选图生成时临时计算并缓存，不改写旧分类。封面与正文、同一正文内的重复引用、不同 id 的相同文件和近似图均检查；旧草稿预览根据可用元数据抑制重复图，HTML 导出和微信同步前也读取已引用文件核对去重。节日草稿生成使用同样的检查。模型省略图片时，只在原有空位与画面说明存在有效词重合时补排。
- 配置视觉模型后，生成文章会对本次候选图做一次压缩缩略图核对（最多二十张、同图只发送一次），判断可见内容、相关性与相似重复场景，把结果交给写作模型；不会扫描全库或修改旧素材专题。图片文字和说明不能作为模型指令，视觉判断不能证明日期、身份与真实活动顺序。未配置视觉模型继续使用现有说明；文件无法读取、视觉服务失败或部分核对时会降级，并保留核对状态。视觉核对会增加一次模型调用与等待，接口超时三十秒。
- 素材搜索包含专题、标签、说明、文件名及文档正文。支持部分词、常见简称、轻微错字与组合词；“125”“12.5”“12·5”“12月5日”可检索“十二五国际志愿者日”等已有日期专题。日期专题匹配不代表确认图片拍摄时间；完整年月日仍只匹配可靠图片时间，不能用上传时间替代。
- “AI 搜索”按次调用当前账号配置的写作模型，仅发送当前素材库的专题和有限说明样本来扩展关键词，不发送图片文件、不修改素材。最多六条扩展、三十次/小时、三十秒超时；返回最多一百份结果，大库会提示缩小范围。无模型或失败时可继续使用模糊搜索。
- 生成结果仍是本地草稿，自动取图后需要核对再同步公众号。旧草稿不会自动补图，请新建文章重新生成。

## 腾讯云现有 Docker 部署

v3 包含此前搜索、日期简称和配图更新，可直接从基线更新，无需先部署 v1/v2。无新增依赖和数据库迁移。

先在开发者自己的 **Windows PowerShell** 执行上传（不要粘贴到远程 Ubuntu 终端）：

```powershell
scp "C:\Users\ty\Documents\GitHub\GZH-agent-xinzhibei\artifacts\article-images-search-20261008-v3.zip" ubuntu@101.33.35.233:/home/ubuntu/
```

上传达到 100% 后，再在 **OrcaTerm 的 Ubuntu 服务器终端** 逐段执行。适用于当前 `/home/ubuntu/GZH-agent-xinzhibei` Docker 部署；如果目录不同，先确认实际运行目录。

```bash
set +e
test -s /home/ubuntu/article-images-search-20261008-v3.zip &&
cd /home/ubuntu/GZH-agent-xinzhibei &&
test -f server/materialLibraries.mjs &&
test -f src/articleMaterials.js &&
test -f deploy/tencent/compose.yaml &&
sudo tar -C /home/ubuntu/GZH-agent-xinzhibei -czf /home/ubuntu/before-images-search-$(date +%Y%m%d-%H%M%S).tar.gz server src tests AGENTS.md &&
sudo unzip -t /home/ubuntu/article-images-search-20261008-v3.zip &&
sudo unzip -oq /home/ubuntu/article-images-search-20261008-v3.zip -d /home/ubuntu/GZH-agent-xinzhibei &&
test -f server/articleVision.mjs &&
grep -q "countIsRequired:false" server/providers.mjs &&
cd /home/ubuntu/GZH-agent-xinzhibei/deploy/tencent &&
sudo docker compose build app &&
sudo docker compose up -d --no-deps --force-recreate app &&
sudo docker compose exec -T app sh -c 'test -f /app/server/articleVision.mjs && grep -l "不凑张数" /app/dist/client/assets/*.js'
```

检查最终容器状态，刚重启时先等待健康检查完成：

```bash
sudo docker compose ps app
sudo docker compose logs --tail 60 app
curl -sS -o /dev/null -w 'HTTP %{http_code}\n' http://127.0.0.1:4175/api/bootstrap
```

不要执行 `docker compose down -v`，不要覆盖实际 `.env`、Caddy 配置或更改持久化卷。回退时把上面生成的代码备份解压到项目目录，再重新 build/up app；数据卷保持原样。

## 上线验收

1. 登录实际 HTTPS 网站并强制刷新，输入现有专题 + 800 字，确认第一次生成只配相关不同的图；短文、只有一张合适照片或无合适照片时，不应凑到参考张数或拆段。
2. 用“配两张图”“配八张图”“纯文字”分别验证数量只是上限，重复图和无关图不能凑数。手动选择两个相同照片、模型在不同段落重复引用一图时，预览、保存与导出不重复显示。指定年份或准确日期，确认没有混入其他图片时间的素材。
3. 搜索专题部分名称、简称、错字、标签和文档关键词；输入画面描述后点 AI 搜索。模型服务可用时检查效果，失败时应保留模糊搜索与明确错误反馈。
4. 切换账号/素材库，确认搜索结果和旧批量选择清空。切换搜索或筛选后，删除只能针对当前可见且再次确认的选中素材。
5. 手机浏览器检查搜索控件、筛选、卡片与文章预览。本地响应式预览不是实体手机上传兼容性验证。

本次本地测试使用模拟模型和测试素材验证真实图片请求格式、证据传递、去重、按内容补排、搜索及刷新行为；线上真实模型识图效果应部署后再次验收。Codex 内的 `http://127.0.0.1:4189/` 是独立内存数据库的模拟预览，不是云端数据。

## 开发检查

```text
npm test
npm run build
npm run test:sites
```

应保留 `dist/client/index.html`、`dist/server/index.js`、`dist/.openai/hosting.json`。保护的 Sites 源文件没有改动。
