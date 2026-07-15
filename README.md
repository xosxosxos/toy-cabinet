# 模型展示柜重构版

这是一个面向 NAS Docker 的轻量版原型：

- Flask 后端
- SQLite 数据库
- 本地图片与缩略图目录
- 无前端构建步骤，浏览器直接访问
- 支持从旧版 `data.json` 自动迁移

## 本地运行

```powershell
cd F:\Codex_project\toy-cabinet
pip install -r requirements.txt
python app.py
```

打开 `http://127.0.0.1:5000`。

## Docker 运行

```bash
docker compose up -d --build
```

Docker 内使用 Waitress 跑 Flask，不使用开发服务器。绿联 Docker 图形界面中可以把运行命令设为 `python /app/start.py`。NAS 上建议把 `/app/data` 映射到你的持久化目录。旧数据迁移可以通过环境变量指定：

```yaml
environment:
  TOY_LEGACY_JSON: /app/import/data.json
  TOY_LEGACY_IMAGE_DIR: /app/import/images
volumes:
  - /volume1/docker/toy-cabinet/data:/app/data
  - /volume1/docker/toy-manager/data:/app/import:ro
```
