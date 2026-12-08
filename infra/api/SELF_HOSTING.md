# 自托管墨笔

在仓库根目录运行 `docker compose up -d`，访问 <http://localhost:8080>。用 `docker compose logs -f mobi` 查看服务日志。容器默认使用 PGlite 和本地图片存储。停服后备份 `./data`，其中包括图片、数据库和会话签名所需的本机数据。

## 可选 PostgreSQL

在 Compose 的 `mobi.environment` 中设置 `DATABASE_URL` 为 PostgreSQL 连接地址，并确保服务账号能在目标数据库执行启动迁移。用部署环境提供的凭据替换占位值。更换数据库连接地址时，原数据库中的内容需要单独迁移。`docker-compose.dev.yml` 提供仅监听本机的开发实例。

## HTTPS 与局域网

同一局域网的设备可以通过宿主机 IP 和端口 `8080` 访问。部分浏览器只在 HTTPS 或 localhost 上提供完整剪贴板和文件 API。

公网场景可用反向代理终止 TLS，将站点的完整路径转发到墨笔的 `8080` 端口，并转发原始 Host 和协议。使页面、API 和图片共用同一个 HTTPS 源。反向代理与 Compose 在同一宿主机上时，可将端口映射改为 `127.0.0.1:8080:8080`。

## 公众号能力

在墨笔中配置公众号凭据，并在公众号平台登记宿主机的公网出口 IP。启用 Fake-IP DNS 的环境可在 `mobi.environment` 设置 `ALLOW_FAKE_IP_DNS: "true"`，其他环境保持默认。
