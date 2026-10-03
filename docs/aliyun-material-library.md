# 阿里云素材库配置

阿里云模式使用 RDS PostgreSQL 保存素材记录，使用私有 OSS Bucket 保存图片和文档。应用服务器持有云服务凭证；网页不会拿到 AccessKey。应用会在启动时创建素材表，因此连接账号需要该数据库的建表权限。

## 配置

在服务端 `.env` 中设置：

```dotenv
APP_MODE=live
MATERIAL_BACKEND=aliyun
MATERIAL_DATABASE_URL=postgresql://用户名:密码@RDS地址:5432/数据库名
MATERIAL_DATABASE_SSL=true
ALIYUN_OSS_REGION=oss-cn-hangzhou
ALIYUN_OSS_BUCKET=你的私有Bucket名称
ALIYUN_OSS_ACCESS_KEY_ID=RAM用户AccessKeyID
ALIYUN_OSS_ACCESS_KEY_SECRET=RAM用户AccessKeySecret
ALIYUN_OSS_ENDPOINT=https://oss-cn-hangzhou.aliyuncs.com
```

RDS 的安全组/白名单需允许应用服务器连接；优先让应用和 RDS 使用同一地域的内网连接。OSS Bucket 保持私有，并给应用专用 RAM 用户授予该 Bucket 所需的读、写、删权限。不要把密钥提交到 Git 或放进浏览器环境变量。

选择 `MATERIAL_BACKEND=sqlite` 会继续使用当前本机 SQLite 与 `.data/uploads`，不会删除任何本地素材。切换到 `aliyun` 后，云端库从空库开始；目前没有 SQLite 到 OSS/RDS 的自动迁移。

## 多电脑访问

本地开发服务仍绑定 `127.0.0.1`，所以阿里云适配器接通后，只有运行服务的电脑能直接使用。让多台电脑共享时，还需要把 Node.js 服务部署到一台可访问的主机（例如 ECS），配置 HTTPS 反向代理和 `APP_ORIGIN`，并让所有客户端访问同一个站点。真实登录需要 SMTP 配置；相同登录账号在同一 API 服务下使用相同工作空间。不同账号之间的邀请/成员管理界面目前尚未实现。

当前服务端账号表、会话、验证码和文章草稿仍保存在 API 主机本地 SQLite，因此先按单个 API 实例部署；不要横向运行多个 API 实例，直到这些数据也迁入共享数据库。
