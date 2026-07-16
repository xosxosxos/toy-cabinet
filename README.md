# 模型展示柜

面向 NAS Docker 的本地收藏管理系统：Flask + SQLite + 本地图片目录，前端无需构建，运行时不访问外部 CDN。

## 数据边界

程序更新时只替换代码与静态资源。以下内容必须持久化并禁止被 release 覆盖：

- `data/toy_cabinet.sqlite`
- `data/images/`
- `data/thumbs/`
- `data/backups/`
- `data/recycle/`
- 日志、缓存和导入暂存文件

## 本地运行

```powershell
cd D:\Codex_Project\toy-cabinet
pip install -r requirements.txt
python start.py
```

打开 `http://127.0.0.1:5000`。依赖只在部署或镜像构建阶段安装，`start.py` 不会在启动时联网安装软件包。

## Docker / NAS

```bash
cp .env.example .env
docker compose up -d --build
```

建议把 NAS 持久化目录挂载到 `/app/data`。容器健康检查使用：

- `GET /healthz`：进程与数据库基础检查
- `GET /readyz`：数据库、图片目录和备份目录可用性检查

可用环境变量见 [.env.example](./.env.example)。当前远程访问继续使用用户已有的 Tailscale，不包含 Grants/Serve 限制配置。

## 备份、恢复与数据维护

管理模式中的“系统维护”提供：

- SQLite 完整性检查、孤立图片扫描与安全回收
- ZIP 备份创建、下载、校验、删除和下次启动恢复
- CSV/JSON 导出
- CSV/JSON 导入预检与确认导入
- 宇宙背景性能档位选择

恢复采用“先生成恢复前备份，再在下次启动替换”的方式，避免运行中的数据库被直接覆盖。命令行工具：

```powershell
python ops\backup.py
python ops\verify_backup.py D:\path\to\backup.zip
```

如需将备份与主数据分离，可设置 `TOY_BACKUP_DIR` 指向 NAS 的另一持久化目录。

## 安全发布与回滚

同步主工程到部署目录：

```powershell
python ops\release.py --release D:\Codex_Project\toy-cabinet-release
```

脚本只同步受管理的程序文件，生成 `RELEASE_MANIFEST.json`，不会复制或删除运行数据。NAS 原子替换和快速回滚示例：

```bash
bash ops/deploy_nas.sh /volume1/docker/toy-cabinet-release /volume1/docker
```

部署脚本会保留原目录为时间戳回滚版本；`data` 必须继续作为独立持久化挂载。

## 验证

```powershell
python -m unittest discover -s tests -v
node --check static\app.js
node --check static\maintenance.js
python ops\check_budgets.py
```

CI 会执行相同的后端、前端语法和资源预算检查。正式发布前还应在装有 Docker 的 NAS 或工作站执行 `docker compose config` 和一次健康检查。
