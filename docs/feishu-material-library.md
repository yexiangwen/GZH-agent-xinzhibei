# 飞书共享素材库接入

这是云素材库的低成本试用选项。`MATERIAL_BACKEND=sqlite` 仍是默认值；阿里云 OSS/RDS 接口保留。飞书模式把图片附件和素材信息放在同一个多维表格中，不依赖本机 `.data/uploads`，因此两台运行同一配置的电脑可以看到同一份素材。

## 准备飞书

1. 在飞书开放平台创建企业自建应用，取得 App ID 和 App Secret。给应用开通多维表格读写和云空间素材上传、下载权限，并发布/启用应用。
2. 新建一个多维表格，创建一张数据表，包含三列：`Asset ID`（文本，可作为首列）、`Metadata`（文本）、`File`（附件）。不要把这张表格设为公开可编辑。
3. 给应用授予这张多维表格的编辑权限。取得多维表格的 `app_token` 和数据表的 `table_id`。
4. 在服务器的 `.env` 中填写：

   ```dotenv
   MATERIAL_BACKEND=feishu
   FEISHU_APP_ID=cli_xxx
   FEISHU_APP_SECRET=xxx
   FEISHU_APP_TOKEN=表格网址中base后面的标识
   FEISHU_TABLE_ID=表格网址中table参数
   FEISHU_SHARED_WORKSPACE=shared-materials
   ```

   如果列名不同，可用 `FEISHU_ID_FIELD`、`FEISHU_METADATA_FIELD`、`FEISHU_ATTACHMENT_FIELD` 配置。密钥只放服务端 `.env`，不要写入网页、交接文件或 Git。

切换后，主网站素材库与 `share:materials` 临时入口均使用飞书。旧 SQLite 素材不会自动迁移到飞书；切回 `MATERIAL_BACKEND=sqlite` 仍可看到原有本机素材。飞书模式使用一份共享素材库，已登录用户在网站素材库中访问它；临时入口继续只提供查看和上传，不开放删除等操作。正式对外提供服务前，需要持续在线的 HTTPS 网站和合适的账号权限。

## 当前边界

- 飞书保存素材，不负责托管这个网站。临时 Cloudflare 链接仍会在隧道重启后变化，电脑关机后临时入口仍会断开。
- 飞书单次上传素材接口支持不超过 20 MB；网站上传也限制单文件 20 MB。
- 删除素材时会删除多维表格记录。飞书没有在此接口中提供独立的附件删除操作，附件在飞书侧的保留和回收以飞书自身规则为准。记录写入失败也可能留下未关联附件，应由表格管理员定期检查。
- 这是共享团队素材库，不提供按人员隔离和精细权限。不要把临时分享文件发给无关人员。
- 仓库不保存飞书凭证。首次在新环境接入时，应先上传一张小图片，在另一台设备上刷新素材列表并打开原图。

飞书接口参考：[获取 tenant_access_token](https://open.feishu.cn/document/server-docs/authentication-management/access-token/tenant_access_token_internal)、[上传素材](https://open.feishu.cn/document/server-docs/docs/drive-v1/media/upload_all)、[下载素材](https://open.feishu.cn/document/server-docs/docs/drive-v1/media/download)、[创建记录](https://open.feishu.cn/document/server-docs/docs/bitable-v1/app-table-record/create)、[列出记录](https://open.feishu.cn/document/server-docs/docs/bitable-v1/app-table-record/list)。
