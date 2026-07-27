import datetime as dt
import hashlib
import json
import os
import shutil
import sqlite3
import tempfile
import zipfile
from pathlib import Path

from .migrations import SCHEMA_VERSION


BACKUP_SUFFIX = ".toybackup"


def _sha256(path):
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _safe_backup_path(backup_dir, name):
    clean = Path(str(name or "")).name
    if not clean.endswith(BACKUP_SUFFIX):
        raise ValueError("备份文件格式不正确")
    path = Path(backup_dir).resolve() / clean
    if path.parent != Path(backup_dir).resolve():
        raise ValueError("备份路径不正确")
    return path


def create_backup(db_path, image_dir, backup_dir, *, label="manual", app_version="unknown"):
    db_path = Path(db_path)
    image_dir = Path(image_dir)
    backup_dir = Path(backup_dir)
    backup_dir.mkdir(parents=True, exist_ok=True)
    stamp = dt.datetime.now().strftime("%Y%m%d-%H%M%S")
    safe_label = "".join(ch for ch in str(label) if ch.isalnum() or ch in "-_")[:32] or "manual"
    final_path = backup_dir / f"toy-cabinet-{stamp}-{safe_label}{BACKUP_SUFFIX}"

    with tempfile.TemporaryDirectory(prefix="toy-cabinet-backup-") as temp_name:
        temp = Path(temp_name)
        snapshot = temp / "toy_cabinet.sqlite"
        source = sqlite3.connect(db_path, timeout=30)
        target = sqlite3.connect(snapshot)
        try:
            source.backup(target)
        finally:
            target.close()
            source.close()

        check = sqlite3.connect(snapshot)
        try:
            integrity = check.execute("PRAGMA integrity_check").fetchone()[0]
            foreign_keys = check.execute("PRAGMA foreign_key_check").fetchall()
        finally:
            check.close()
        if integrity != "ok" or foreign_keys:
            raise RuntimeError("数据库备份完整性检查失败")

        files = []
        for path in sorted(image_dir.glob("*")):
            if path.is_file():
                files.append({
                    "path": f"images/{path.name}",
                    "size": path.stat().st_size,
                    "sha256": _sha256(path),
                })
        manifest = {
            "format": 1,
            "created_at": dt.datetime.now().replace(microsecond=0).isoformat(),
            "app_version": app_version,
            "schema_version": SCHEMA_VERSION,
            "database": {"path": "toy_cabinet.sqlite", "sha256": _sha256(snapshot)},
            "images": files,
        }
        temp_archive = final_path.with_suffix(final_path.suffix + ".tmp")
        with zipfile.ZipFile(temp_archive, "w", allowZip64=True) as archive:
            archive.write(snapshot, "toy_cabinet.sqlite", compress_type=zipfile.ZIP_DEFLATED)
            archive.writestr("manifest.json", json.dumps(manifest, ensure_ascii=False, indent=2))
            for item in files:
                archive.write(image_dir / Path(item["path"]).name, item["path"], compress_type=zipfile.ZIP_STORED)
        os.replace(temp_archive, final_path)
    return backup_summary(final_path, verified=True)


def backup_summary(path, *, verified=False):
    path = Path(path)
    return {
        "name": path.name,
        "size": path.stat().st_size,
        "modified_at": dt.datetime.fromtimestamp(path.stat().st_mtime).replace(microsecond=0).isoformat(),
        "verified": bool(verified),
    }


def list_backups(backup_dir):
    directory = Path(backup_dir)
    if not directory.exists():
        return []
    return [backup_summary(path) for path in sorted(directory.glob(f"*{BACKUP_SUFFIX}"), reverse=True)]


def verify_backup(path):
    path = Path(path)
    with tempfile.TemporaryDirectory(prefix="toy-cabinet-verify-") as temp_name:
        temp = Path(temp_name)
        with zipfile.ZipFile(path) as archive:
            names = set(archive.namelist())
            if not {"manifest.json", "toy_cabinet.sqlite"}.issubset(names):
                raise ValueError("备份缺少清单或数据库")
            manifest = json.loads(archive.read("manifest.json"))
            archive.extract("toy_cabinet.sqlite", temp)
            database = temp / "toy_cabinet.sqlite"
            if _sha256(database) != manifest["database"]["sha256"]:
                raise ValueError("数据库哈希不匹配")
            for item in manifest.get("images", []):
                if item["path"] not in names:
                    raise ValueError(f"备份缺少图片：{item['path']}")
                digest = hashlib.sha256(archive.read(item["path"])).hexdigest()
                if digest != item["sha256"]:
                    raise ValueError(f"图片哈希不匹配：{item['path']}")
        conn = sqlite3.connect(database)
        try:
            integrity = conn.execute("PRAGMA integrity_check").fetchone()[0]
            foreign_keys = conn.execute("PRAGMA foreign_key_check").fetchall()
        finally:
            conn.close()
        if integrity != "ok" or foreign_keys:
            raise ValueError("备份数据库完整性检查失败")
    return {**backup_summary(path, verified=True), "manifest": manifest}


def schedule_restore(backup_dir, data_dir, name):
    path = _safe_backup_path(backup_dir, name)
    verified = verify_backup(path)
    marker = Path(data_dir) / "pending-restore.json"
    marker.write_text(json.dumps({"backup": path.name}, ensure_ascii=False), encoding="utf-8")
    return verified


def apply_pending_restore(data_dir, db_path, image_dir, backup_dir):
    data_dir = Path(data_dir)
    marker = data_dir / "pending-restore.json"
    if not marker.exists():
        return None
    payload = json.loads(marker.read_text(encoding="utf-8"))
    source = _safe_backup_path(backup_dir, payload.get("backup"))
    verified = verify_backup(source)
    rollback = create_backup(db_path, image_dir, backup_dir, label="pre-restore")
    with tempfile.TemporaryDirectory(prefix="toy-cabinet-restore-", dir=data_dir) as temp_name:
        temp = Path(temp_name)
        with zipfile.ZipFile(source) as archive:
            archive.extractall(temp)
        restored_db = temp / "toy_cabinet.sqlite"
        restored_images = temp / "images"
        Path(image_dir).mkdir(parents=True, exist_ok=True)
        os.replace(restored_db, db_path)
        recycle = data_dir / "restore-replaced-images" / dt.datetime.now().strftime("%Y%m%d-%H%M%S")
        recycle.mkdir(parents=True, exist_ok=True)
        for current in Path(image_dir).glob("*"):
            if current.is_file():
                shutil.move(str(current), recycle / current.name)
        if restored_images.exists():
            for restored in restored_images.glob("*"):
                if restored.is_file():
                    shutil.move(str(restored), Path(image_dir) / restored.name)
    marker.unlink(missing_ok=True)
    return {"restored": verified["name"], "rollback": rollback["name"]}
