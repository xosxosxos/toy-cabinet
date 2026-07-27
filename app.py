# -*- coding: utf-8 -*-
import csv
import datetime as dt
import gzip
import hmac
import io
import json
import logging
import os
import secrets
import shutil
import sqlite3
import threading
import uuid
from logging.handlers import RotatingFileHandler
from pathlib import Path
from urllib.parse import urlparse

from flask import Flask, g, jsonify, make_response, render_template, request, send_from_directory
from PIL import Image, UnidentifiedImageError
from werkzeug.http import http_date
from werkzeug.exceptions import HTTPException

from cabinet_core import (
    SCHEMA_VERSION,
    collection_report,
    create_backup,
    list_backups,
    move_orphans_to_recycle,
    run_migrations,
    schedule_restore,
    verify_backup,
)


BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = Path(os.environ.get("TOY_DATA_DIR", BASE_DIR / "data")).resolve()
IMAGE_DIR = Path(os.environ.get("TOY_IMAGE_DIR", DATA_DIR / "images")).resolve()
THUMB_DIR = Path(os.environ.get("TOY_THUMB_DIR", DATA_DIR / "thumbs")).resolve()
DB_PATH = Path(os.environ.get("TOY_DB_PATH", DATA_DIR / "toy_cabinet.sqlite")).resolve()
BACKUP_DIR = Path(os.environ.get("TOY_BACKUP_DIR", DATA_DIR / "backups")).resolve()
RECYCLE_DIR = Path(os.environ.get("TOY_RECYCLE_DIR", DATA_DIR / "recycle-bin")).resolve()
IMPORT_DIR = Path(os.environ.get("TOY_IMPORT_DIR", DATA_DIR / "import-staging")).resolve()
APP_VERSION = os.environ.get("TOY_APP_VERSION", "V1.1")

LEGACY_JSON = Path(os.environ.get("TOY_LEGACY_JSON", r"F:\Desktop\toy-manager\data\data.json"))
LEGACY_IMAGE_DIR = Path(os.environ.get("TOY_LEGACY_IMAGE_DIR", r"F:\Desktop\toy-manager\data\images"))
LEGACY_PAINT_CSV = Path(os.environ.get("TOY_PAINT_CSV", r"F:\Desktop\toy-manager\玩具测试.xlsx - 油漆色号.csv"))

STATUSES = ["预定中", "未拼装", "拼装中", "拼装未水贴", "拼装未消光", "已完成"]
STATUS_ALIASES = {
    "棰勫畾涓?": "预定中",
    "鏈嫾瑁?": "未拼装",
    "鎷艰涓?": "拼装中",
    "鎷艰鏈按璐?": "拼装未水贴",
    "鎷艰鏈秷鍏?": "拼装未消光",
    "宸插畬鎴?": "已完成",
}
ALLOWED_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".gif"}
ALLOWED_IMAGE_FORMATS = {"JPEG", "PNG", "WEBP", "GIF"}
MAX_IMAGE_BYTES = 24 * 1024 * 1024
MAX_IMAGE_PIXELS = 36_000_000
MAX_BATCH_IMAGES = 80

DATA_DIR.mkdir(parents=True, exist_ok=True)
IMAGE_DIR.mkdir(parents=True, exist_ok=True)
THUMB_DIR.mkdir(parents=True, exist_ok=True)
BACKUP_DIR.mkdir(parents=True, exist_ok=True)
RECYCLE_DIR.mkdir(parents=True, exist_ok=True)
IMPORT_DIR.mkdir(parents=True, exist_ok=True)

app = Flask(__name__, static_folder="static", template_folder="templates")
app.config["MAX_CONTENT_LENGTH"] = MAX_IMAGE_BYTES * MAX_BATCH_IMAGES
trusted_hosts = [item.strip() for item in os.environ.get("TOY_TRUSTED_HOSTS", "").split(",") if item.strip()]
if trusted_hosts:
    app.config["TRUSTED_HOSTS"] = trusted_hosts

file_handler = RotatingFileHandler(DATA_DIR / "app.log", maxBytes=2 * 1024 * 1024, backupCount=5, encoding="utf-8")
file_handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(message)s"))
app.logger.addHandler(file_handler)
app.logger.setLevel(logging.INFO)


class ClosingConnection(sqlite3.Connection):
    def __exit__(self, exc_type, exc_value, traceback):
        try:
            return super().__exit__(exc_type, exc_value, traceback)
        finally:
            self.close()


def now_iso():
    return dt.datetime.now().replace(microsecond=0).isoformat()


def db():
    conn = sqlite3.connect(DB_PATH, timeout=10, factory=ClosingConnection)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA busy_timeout = 10000")
    return conn


def rows(cur):
    return [dict(row) for row in cur.fetchall()]


def json_string_list(value):
    try:
        parsed = json.loads(value or "[]")
    except (TypeError, ValueError, json.JSONDecodeError):
        parsed = []
    return list(dict.fromkeys(str(item).strip() for item in parsed if str(item).strip())) if isinstance(parsed, list) else []


def curated_payload(conn, curated):
    result = dict(curated)
    result["categories"] = json_string_list(result.pop("categories_json", "[]"))
    result["toy_ids"] = [row["toy_id"] for row in conn.execute(
        "SELECT toy_id FROM curated_list_items WHERE list_id=? ORDER BY sort_order, toy_id", (result["id"],)
    )]
    if result["categories"]:
        placeholders = ",".join("?" for _ in result["categories"])
        result["toy_count"] = conn.execute(
            f"SELECT COUNT(*) FROM toys WHERE category IN ({placeholders})", result["categories"]
        ).fetchone()[0]
    else:
        result["toy_count"] = len(result["toy_ids"])
    return result


def log_action(conn, area, action, target="", detail="", *, entity_type="", target_id="", before=None, after=None):
    conn.execute(
        """INSERT INTO audit_logs
        (area, action, target, detail, entity_type, target_id, before_json, after_json, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (
            area,
            action,
            str(target or ""),
            str(detail or ""),
            str(entity_type or ""),
            str(target_id or ""),
            json.dumps(before, ensure_ascii=False) if before is not None else "",
            json.dumps(after, ensure_ascii=False) if after is not None else "",
            now_iso(),
        ),
    )


def ensure_column(conn, table, column, definition):
    existing = {row["name"] for row in conn.execute(f"PRAGMA table_info({table})")}
    if column not in existing:
        conn.execute(f"ALTER TABLE {table} ADD COLUMN {column} {definition}")


def image_filename(value):
    if not value:
        return ""
    path = urlparse(str(value)).path
    return Path(path).name


def parse_price(value):
    raw = str(value or "").strip()
    digits = "".join(ch for ch in raw if ch.isdigit() or ch == ".")
    try:
        return float(digits) if digits else 0.0
    except ValueError:
        return 0.0


def normalize_status(status):
    clean = str(status or "").strip()
    return STATUS_ALIASES.get(clean, clean if clean in STATUSES else "未拼装")


def init_db():
    with db() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS toys (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                platform TEXT DEFAULT '',
                category TEXT DEFAULT '',
                price REAL DEFAULT 0,
                price_text TEXT DEFAULT '',
                purchased_on TEXT DEFAULT '',
                cover_image TEXT DEFAULT '',
                notes TEXT DEFAULT '',
                kanban_ignored INTEGER DEFAULT 0,
                sold INTEGER DEFAULT 0,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS gallery_images (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                toy_id TEXT NOT NULL,
                filename TEXT NOT NULL,
                sort_order INTEGER DEFAULT 0,
                created_at TEXT NOT NULL,
                FOREIGN KEY(toy_id) REFERENCES toys(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS progress_items (
                id TEXT PRIMARY KEY,
                toy_id TEXT,
                name TEXT NOT NULL,
                status TEXT NOT NULL,
                sort_order INTEGER DEFAULT 0,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                FOREIGN KEY(toy_id) REFERENCES toys(id) ON DELETE SET NULL
            );

            CREATE TABLE IF NOT EXISTS status_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                progress_id TEXT NOT NULL,
                from_status TEXT DEFAULT '',
                to_status TEXT NOT NULL,
                changed_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS manuals (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                folder TEXT NOT NULL,
                name TEXT NOT NULL,
                sort_order INTEGER DEFAULT 0
            );

            CREATE TABLE IF NOT EXISTS manual_drawers (
                folder TEXT PRIMARY KEY,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS supply_items (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                kind TEXT NOT NULL,
                brand TEXT DEFAULT '',
                code TEXT DEFAULT '',
                name TEXT NOT NULL,
                sort_order INTEGER DEFAULT 0
            );

            CREATE TABLE IF NOT EXISTS sales (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                price REAL DEFAULT 0,
                price_text TEXT DEFAULT '',
                sold_on TEXT DEFAULT ''
            );

            CREATE TABLE IF NOT EXISTS audit_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                area TEXT NOT NULL,
                action TEXT NOT NULL,
                target TEXT DEFAULT '',
                detail TEXT DEFAULT '',
                entity_type TEXT DEFAULT '',
                target_id TEXT DEFAULT '',
                before_json TEXT DEFAULT '',
                after_json TEXT DEFAULT '',
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS curated_lists (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                description TEXT DEFAULT '',
                categories_json TEXT DEFAULT '[]',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS curated_list_items (
                list_id TEXT NOT NULL,
                toy_id TEXT NOT NULL,
                sort_order INTEGER DEFAULT 0,
                PRIMARY KEY (list_id, toy_id),
                FOREIGN KEY(list_id) REFERENCES curated_lists(id) ON DELETE CASCADE,
                FOREIGN KEY(toy_id) REFERENCES toys(id) ON DELETE CASCADE
            );

            """
        )
        for column, definition in (
            ("entity_type", "TEXT DEFAULT ''"),
            ("target_id", "TEXT DEFAULT ''"),
            ("before_json", "TEXT DEFAULT ''"),
            ("after_json", "TEXT DEFAULT ''"),
        ):
            ensure_column(conn, "audit_logs", column, definition)
        ensure_column(conn, "curated_lists", "categories_json", "TEXT DEFAULT '[]'")
        for curated in conn.execute("SELECT id, categories_json FROM curated_lists"):
            if json_string_list(curated["categories_json"]):
                continue
            categories = [row["category"] for row in conn.execute(
                """
                SELECT DISTINCT toys.category
                FROM curated_list_items
                JOIN toys ON toys.id=curated_list_items.toy_id
                WHERE curated_list_items.list_id=? AND toys.category<>''
                ORDER BY toys.category
                """,
                (curated["id"],),
            )]
            if categories:
                conn.execute(
                    "UPDATE curated_lists SET categories_json=? WHERE id=?",
                    (json.dumps(categories, ensure_ascii=False), curated["id"]),
                )
        conn.execute("CREATE INDEX IF NOT EXISTS idx_audit_logs_target ON audit_logs(entity_type, target_id, id DESC)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_status_history_progress ON status_history(progress_id, id DESC)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_curated_list_order ON curated_list_items(list_id, sort_order)")
        conn.execute("PRAGMA journal_mode = WAL")
        run_migrations(conn)

        toy_count = conn.execute("SELECT COUNT(*) FROM toys").fetchone()[0]
        if toy_count == 0 and LEGACY_JSON.exists():
            import_legacy_json(conn, LEGACY_JSON)

        normalize_existing_statuses(conn)
        sync_manual_drawers(conn)


def normalize_existing_statuses(conn):
    for row in conn.execute("SELECT id, status FROM progress_items").fetchall():
        normalized = normalize_status(row["status"])
        if normalized != row["status"]:
            conn.execute("UPDATE progress_items SET status=? WHERE id=?", (normalized, row["id"]))


def sync_manual_drawers(conn):
    timestamp = now_iso()
    for row in conn.execute("SELECT DISTINCT folder FROM manuals WHERE TRIM(folder) != ''").fetchall():
        conn.execute(
            "INSERT OR IGNORE INTO manual_drawers (folder, created_at) VALUES (?, ?)",
            (row["folder"], timestamp),
        )


def import_legacy_json(conn, source):
    with source.open("r", encoding="utf-8") as f:
        data = json.load(f)

    name_to_toy_id = {}
    timestamp = now_iso()
    for item in data.get("bill_items", []):
        toy_id = str(item.get("id") or f"toy_{uuid.uuid4().hex[:10]}")
        name = str(item.get("name") or "").strip()
        if not name:
            continue
        cover = image_filename(item.get("image"))
        price_text = str(item.get("price_str") or item.get("price") or "")
        conn.execute(
            """
            INSERT OR REPLACE INTO toys
            (id, name, platform, category, price, price_text, purchased_on, cover_image, notes, kanban_ignored, sold, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
            """,
            (
                toy_id,
                name,
                str(item.get("platform") or ""),
                str(item.get("type") or ""),
                float(item.get("price") or parse_price(price_text)),
                price_text,
                str(item.get("date") or ""),
                cover,
                str(item.get("comments") or ""),
                1 if item.get("kanban_ignored") else 0,
                timestamp,
                timestamp,
            ),
        )
        name_to_toy_id.setdefault(name.lower(), toy_id)
        for order, img in enumerate(item.get("gallery") or []):
            filename = image_filename(img)
            if filename:
                conn.execute(
                    "INSERT INTO gallery_images (toy_id, filename, sort_order, created_at) VALUES (?, ?, ?, ?)",
                    (toy_id, filename, order, timestamp),
                )

    for order, item in enumerate(data.get("progress_items", [])):
        name = str(item.get("name") or "").strip()
        status = normalize_status(item.get("status") or "未拼装")
        if not name:
            continue
        progress_id = str(item.get("id") or f"prog_{uuid.uuid4().hex[:10]}")
        toy_id = name_to_toy_id.get(name.lower())
        conn.execute(
            """
            INSERT OR REPLACE INTO progress_items
            (id, toy_id, name, status, sort_order, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (progress_id, toy_id, name, status, order, timestamp, timestamp),
        )

    for folder, items in (data.get("manual_items") or {}).items():
        for order, name in enumerate(items or []):
            if str(name).strip():
                conn.execute(
                    "INSERT INTO manuals (folder, name, sort_order) VALUES (?, ?, ?)",
                    (str(folder), str(name).strip(), order),
                )

    for kind, key in [("water", "water_items"), ("part", "parts_items")]:
        for order, name in enumerate(data.get(key) or []):
            if str(name).strip():
                conn.execute(
                    "INSERT INTO supply_items (kind, name, sort_order) VALUES (?, ?, ?)",
                    (kind, str(name).strip(), order),
                )

    for item in data.get("sell_items") or []:
        name = str(item.get("name") or "").strip()
        if name:
            conn.execute(
                "INSERT INTO sales (name, price, price_text, sold_on) VALUES (?, ?, ?, ?)",
                (name, float(item.get("price") or 0), str(item.get("price") or ""), str(item.get("date") or "")),
            )


def import_paints(conn, source):
    with source.open("r", encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        order = 0
        for row in reader:
            for brand, value in row.items():
                if not brand or brand.startswith("Unnamed") or not value:
                    continue
                text = str(value).strip()
                if not text:
                    continue
                code, name = split_paint(text)
                conn.execute(
                    "INSERT INTO supply_items (kind, brand, code, name, sort_order) VALUES ('paint', ?, ?, ?, ?)",
                    (brand.strip(), code, name, order),
                )
                order += 1


def split_paint(text):
    bits = text.split(maxsplit=1)
    if len(bits) == 2 and any(ch.isdigit() for ch in bits[0]):
        return bits[0], bits[1]
    return "", text


def copy_from_legacy_if_needed(filename):
    if not filename:
        return
    target = IMAGE_DIR / filename
    source = LEGACY_IMAGE_DIR / filename
    if not target.exists() and source.exists():
        shutil.copy2(source, target)


def image_url(filename, thumb=False):
    if not filename:
        return ""
    endpoint = "thumb" if thumb else "media"
    return f"/{endpoint}/{filename}"


def toy_payload(toy):
    item = dict(toy)
    item["kanban_ignored"] = bool(item.get("kanban_ignored"))
    item["sold"] = bool(item.get("sold"))
    item["cover_url"] = image_url(item.get("cover_image"))
    item["cover_thumb_url"] = image_url(item.get("cover_image"), thumb=True)
    return item


def gallery_payload(conn, toy_id):
    gallery = rows(
        conn.execute(
            "SELECT id, filename, sort_order FROM gallery_images WHERE toy_id=? ORDER BY sort_order, id",
            (toy_id,),
        )
    )
    for image in gallery:
        image["url"] = image_url(image["filename"])
        image["thumb_url"] = image_url(image["filename"], thumb=True)
    return gallery


def complete_toy_payload(conn, toy_id):
    toy = conn.execute("SELECT * FROM toys WHERE id=?", (toy_id,)).fetchone()
    if not toy:
        return None
    item = toy_payload(toy)
    item["gallery"] = gallery_payload(conn, toy_id)
    return item


def create_thumbnail(filename, size=1200):
    source = IMAGE_DIR / filename
    target = THUMB_DIR / filename
    with Image.open(source) as image:
        image.seek(0)
        if image.mode not in ("RGB", "L"):
            image = image.convert("RGB")
        image.thumbnail((size, size), Image.Resampling.LANCZOS)
        suffix = source.suffix.lower()
        image_format = "WEBP" if suffix == ".webp" else "PNG" if suffix == ".png" else "JPEG"
        if image_format == "JPEG" and image.mode != "RGB":
            image = image.convert("RGB")
        image.save(target, image_format, quality=86, optimize=True)


def save_image(file_storage, toy_id, upload_type):
    original = Path(file_storage.filename or "").name
    ext = Path(original).suffix.lower()
    if ext not in ALLOWED_EXTS:
        raise ValueError("仅支持 JPG、PNG、WEBP 或 GIF 图片")
    mimetype = str(file_storage.mimetype or "").lower()
    if mimetype and not mimetype.startswith("image/") and mimetype != "application/octet-stream":
        raise ValueError("上传文件的 MIME 类型不是图片")

    raw = file_storage.read(MAX_IMAGE_BYTES + 1)
    if not raw:
        raise ValueError("图片文件为空")
    if len(raw) > MAX_IMAGE_BYTES:
        raise ValueError("单张图片不能超过 24MB")

    try:
        probe = Image.open(io.BytesIO(raw))
        image_format = str(probe.format or "").upper()
        if image_format not in ALLOWED_IMAGE_FORMATS:
            raise ValueError("图片文件头与支持格式不匹配")
        width, height = probe.size
        if width < 32 or height < 32:
            raise ValueError("图片尺寸过小")
        if width * height > MAX_IMAGE_PIXELS:
            raise ValueError("图片像素总量不能超过 3600 万")
        probe.verify()
    except (UnidentifiedImageError, OSError) as error:
        raise ValueError("无法识别图片内容") from error

    suffix = f"cover_{uuid.uuid4().hex[:8]}" if upload_type == "cover" else f"gal_{uuid.uuid4().hex[:8]}"
    normalized_ext = {"JPEG": ".jpg", "PNG": ".png", "WEBP": ".webp", "GIF": ".jpg"}[image_format]
    filename = f"{toy_id}_{suffix}{normalized_ext}"
    target = IMAGE_DIR / filename

    try:
        img = Image.open(io.BytesIO(raw))
        img.seek(0)
        if img.mode not in ("RGB", "L"):
            img = img.convert("RGB")
        img.thumbnail((2400, 2400), Image.Resampling.LANCZOS)
        save_format = "JPEG" if normalized_ext == ".jpg" else "WEBP" if normalized_ext == ".webp" else "PNG" if normalized_ext == ".png" else "JPEG"
        if save_format == "JPEG" and img.mode != "RGB":
            img = img.convert("RGB")
        img.save(target, format=save_format, quality=90, optimize=True)
    except (UnidentifiedImageError, OSError) as error:
        raise ValueError("图片处理失败") from error

    create_thumbnail(filename)
    return filename


def cached_file(directory, filename):
    clean = Path(filename).name
    path = Path(directory) / clean
    if not path.exists():
        return "", 404
    stat = path.stat()
    etag = f"{stat.st_mtime_ns:x}-{stat.st_size:x}"
    fresh_by_time = request.if_modified_since and request.if_modified_since.timestamp() >= int(stat.st_mtime)
    if request.if_none_match.contains(etag) or fresh_by_time:
        response = make_response("", 304)
    else:
        response = make_response(send_from_directory(directory, clean))
    response.set_etag(etag)
    response.headers["Last-Modified"] = http_date(stat.st_mtime)
    response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
    response.headers["X-Cache-Policy"] = "thumbs-one-year"
    return response


def asset_url(filename):
    clean = str(filename or "").lstrip("/")
    path = BASE_DIR / "static" / clean
    version = path.stat().st_mtime_ns if path.exists() else 0
    return f"/static/{clean}?v={version:x}"


@app.context_processor
def template_helpers():
    return {"asset_url": asset_url}


@app.before_request
def request_guard():
    g.request_id = request.headers.get("X-Request-ID") or uuid.uuid4().hex[:16]
    if request.method in {"GET", "HEAD", "OPTIONS"} or not request.path.startswith("/api/"):
        return None
    cookie_token = request.cookies.get("toy_csrf", "")
    header_token = request.headers.get("X-CSRF-Token", "")
    if not cookie_token or not header_token or not hmac.compare_digest(cookie_token, header_token):
        return jsonify({"error": "安全令牌已失效，请刷新页面后重试", "request_id": g.request_id}), 403
    return None


@app.after_request
def response_policy(response):
    path = request.path
    if path == "/" or path.endswith(".html"):
        response.headers["Cache-Control"] = "no-cache, must-revalidate"
    elif path.startswith("/static/"):
        response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
    elif path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"

    if not request.cookies.get("toy_csrf"):
        response.set_cookie(
            "toy_csrf",
            secrets.token_urlsafe(32),
            max_age=60 * 60 * 24 * 30,
            secure=request.is_secure,
            httponly=False,
            samesite="Strict",
        )
    response.headers["X-Request-ID"] = getattr(g, "request_id", "")
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; "
        "script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; "
        "media-src 'self'; connect-src 'self'; worker-src 'self' blob:; form-action 'self'"
    )

    accepts_gzip = "gzip" in request.headers.get("Accept-Encoding", "").lower()
    compressible = response.mimetype in {"text/html", "text/css", "application/javascript", "application/json"}
    if accepts_gzip and compressible and not response.direct_passthrough and "Content-Encoding" not in response.headers:
        data = response.get_data()
        if len(data) >= 1024:
            compressed = gzip.compress(data, compresslevel=5)
            if len(compressed) < len(data):
                response.set_data(compressed)
                response.headers["Content-Encoding"] = "gzip"
                response.headers["Content-Length"] = str(len(compressed))
                response.headers.add("Vary", "Accept-Encoding")
    return response


@app.errorhandler(Exception)
def unexpected_error(error):
    if isinstance(error, HTTPException):
        return error
    request_id = getattr(g, "request_id", uuid.uuid4().hex[:16])
    app.logger.exception("request_id=%s method=%s path=%s", request_id, request.method, request.path)
    try:
        with db() as conn:
            conn.execute(
                """INSERT INTO operation_errors
                (request_id, method, path, error_type, message, created_at)
                VALUES (?, ?, ?, ?, ?, ?)""",
                (request_id, request.method, request.path, type(error).__name__, str(error)[:500], now_iso()),
            )
    except Exception:
        app.logger.exception("Unable to persist operation error request_id=%s", request_id)
    if request.path.startswith("/api/"):
        return jsonify({"error": "服务暂时无法完成操作", "request_id": request_id}), 500
    return make_response("服务暂时无法完成操作", 500)


@app.route("/healthz")
def healthz():
    return jsonify({"ok": True, "version": APP_VERSION})


@app.route("/readyz")
def readyz():
    try:
        with db() as conn:
            conn.execute("SELECT 1").fetchone()
        probe = DATA_DIR / ".write-probe"
        probe.write_text("ok", encoding="utf-8")
        probe.unlink(missing_ok=True)
    except Exception as error:
        return jsonify({"ok": False, "error": type(error).__name__}), 503
    return jsonify({"ok": True, "schema_version": SCHEMA_VERSION, "version": APP_VERSION})


def prewarm_thumbnails():
    def worker():
        for source in IMAGE_DIR.iterdir():
            if not source.is_file() or source.suffix.lower() not in ALLOWED_EXTS:
                continue
            target = THUMB_DIR / source.name
            if target.exists():
                continue
            try:
                create_thumbnail(source.name)
            except (OSError, UnidentifiedImageError):
                continue

    threading.Thread(target=worker, name="toy-thumb-prewarm", daemon=True).start()


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/api/bootstrap")
def api_bootstrap():
    with db() as conn:
        toys = [toy_payload(row) for row in conn.execute("SELECT * FROM toys ORDER BY purchased_on DESC, id DESC")]
        for toy in toys:
            copy_from_legacy_if_needed(toy.get("cover_image"))
            toy["gallery"] = gallery_payload(conn, toy["id"])
            for img in toy["gallery"]:
                copy_from_legacy_if_needed(img["filename"])

        progress = rows(conn.execute("SELECT * FROM progress_items ORDER BY status, sort_order, created_at"))
        for item in progress:
            item["status"] = normalize_status(item.get("status"))
        manuals = rows(conn.execute("SELECT * FROM manuals ORDER BY folder, sort_order, id"))
        manual_drawers = rows(conn.execute("SELECT folder FROM manual_drawers ORDER BY folder"))
        supplies = rows(conn.execute("SELECT * FROM supply_items ORDER BY kind, brand, sort_order, id"))
        sales = rows(conn.execute("SELECT * FROM sales ORDER BY sold_on DESC, id DESC"))
        curated_lists = [curated_payload(conn, curated) for curated in conn.execute(
            "SELECT * FROM curated_lists ORDER BY updated_at DESC, name"
        )]

    return jsonify({
        "toys": toys,
        "progress": progress,
        "manuals": manuals,
        "manual_drawers": manual_drawers,
        "supplies": supplies,
        "sales": sales,
        "statuses": STATUSES,
        "curated_lists": curated_lists,
    })


@app.route("/api/logs")
def api_logs():
    init_db()
    try:
        limit = int(request.args.get("limit", 160))
    except ValueError:
        limit = 160
    limit = min(300, max(20, limit))
    clauses = []
    values = []
    area = str(request.args.get("area") or "").strip()
    action = str(request.args.get("action") or "").strip()
    query = str(request.args.get("q") or "").strip()
    toy_id = str(request.args.get("toy_id") or "").strip()
    if area:
        clauses.append("area = ?")
        values.append(area)
    if action:
        clauses.append("action = ?")
        values.append(action)
    if toy_id:
        clauses.append("entity_type = 'toy' AND target_id = ?")
        values.append(toy_id)
    if query:
        clauses.append("(target LIKE ? OR detail LIKE ? OR action LIKE ?)")
        wildcard = f"%{query}%"
        values.extend([wildcard, wildcard, wildcard])
    where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    with db() as conn:
        logs = rows(conn.execute(f"SELECT * FROM audit_logs {where} ORDER BY id DESC LIMIT ?", (*values, limit)))
        existing_toys = {row["id"] for row in conn.execute("SELECT id FROM toys")}
    for item in logs:
        for key in ("before_json", "after_json"):
            raw = item.pop(key, "")
            try:
                item[key.removesuffix("_json")] = json.loads(raw) if raw else None
            except json.JSONDecodeError:
                item[key.removesuffix("_json")] = None
        item["target_exists"] = item.get("entity_type") != "toy" or item.get("target_id") in existing_toys
    return jsonify({"logs": logs})


@app.route("/api/toys/<toy_id>/changes")
def api_toy_changes(toy_id):
    try:
        limit = min(80, max(5, int(request.args.get("limit", 16))))
    except ValueError:
        limit = 16
    with db() as conn:
        logs = rows(conn.execute(
            "SELECT * FROM audit_logs WHERE entity_type='toy' AND target_id=? ORDER BY id DESC LIMIT ?",
            (toy_id, limit),
        ))
    for item in logs:
        for key in ("before_json", "after_json"):
            raw = item.pop(key, "")
            try:
                item[key.removesuffix("_json")] = json.loads(raw) if raw else None
            except json.JSONDecodeError:
                item[key.removesuffix("_json")] = None
    return jsonify({"logs": logs})


@app.route("/api/toys/<toy_id>", methods=["PATCH"])
def api_update_toy(toy_id):
    payload = request.get_json(force=True) or {}
    allowed = {"name", "platform", "category", "price", "price_text", "purchased_on", "notes", "kanban_ignored", "sold"}
    updates = {k: payload[k] for k in allowed if k in payload}
    if not updates:
        return jsonify({"ok": True})
    if "name" in updates:
        updates["name"] = str(updates["name"] or "").strip()
        if not updates["name"]:
            return jsonify({"error": "name required"}), 400
    updates["updated_at"] = now_iso()
    with db() as conn:
        current = conn.execute("SELECT * FROM toys WHERE id=?", (toy_id,)).fetchone()
        if not current:
            return jsonify({"error": "toy not found"}), 404
        before = dict(current)
        old_name = current["name"]
        assignments = ", ".join([f"{key}=?" for key in updates])
        conn.execute(f"UPDATE toys SET {assignments} WHERE id=?", [*updates.values(), toy_id])
        synced_progress = 0
        if "name" in updates and updates["name"] != old_name:
            cur = conn.execute(
                "UPDATE progress_items SET name=?, updated_at=? WHERE toy_id=?",
                (updates["name"], updates["updated_at"], toy_id),
            )
            synced_progress = cur.rowcount if cur.rowcount is not None else 0
        detail = "、".join(updates.keys())
        if synced_progress:
            detail = f"{detail}；机库同步 {synced_progress} 项"
        toy = conn.execute("SELECT * FROM toys WHERE id=?", (toy_id,)).fetchone()
        log_action(conn, "展示柜", "编辑藏品", old_name, detail, entity_type="toy", target_id=toy_id, before=before, after=dict(toy))
        progress = rows(conn.execute("SELECT * FROM progress_items WHERE toy_id=?", (toy_id,)))
    return jsonify({"ok": True, "toy": toy_payload(toy), "progress": progress, "synced_progress": synced_progress})


@app.route("/api/toys", methods=["POST"])
def api_create_toy():
    payload = request.get_json(force=True) or {}
    name = str(payload.get("name") or "").strip()
    if not name:
        return jsonify({"error": "name required"}), 400

    toy_id = f"toy_{uuid.uuid4().hex[:10]}"
    price_text = str(payload.get("price_text") or payload.get("price") or "0").strip()
    timestamp = now_iso()
    with db() as conn:
        conn.execute(
            """
            INSERT INTO toys
            (id, name, platform, category, price, price_text, purchased_on, cover_image, notes, kanban_ignored, sold, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, '', ?, 0, 0, ?, ?)
            """,
            (
                toy_id,
                name,
                str(payload.get("platform") or "").strip(),
                str(payload.get("category") or "").strip(),
                parse_price(price_text),
                price_text,
                str(payload.get("purchased_on") or dt.date.today().isoformat()),
                str(payload.get("notes") or ""),
                timestamp,
                timestamp,
            ),
        )
        toy = conn.execute("SELECT * FROM toys WHERE id=?", (toy_id,)).fetchone()
        log_action(conn, "展示柜", "新增藏品", name, entity_type="toy", target_id=toy_id, after=dict(toy))
    return jsonify({"ok": True, "toy": toy_payload(toy)})


@app.route("/api/manual-drawers", methods=["POST"])
def api_create_manual_drawer():
    payload = request.get_json(force=True) or {}
    folder = str(payload.get("folder") or "").strip()
    if not folder:
        return jsonify({"error": "folder required"}), 400
    with db() as conn:
        conn.execute(
            "INSERT OR IGNORE INTO manual_drawers (folder, created_at) VALUES (?, ?)",
            (folder, now_iso()),
        )
        log_action(conn, "说明书水贴", "新增说明书抽屉", folder)
    return jsonify({"ok": True, "folder": folder})


@app.route("/api/manuals", methods=["POST"])
def api_create_manual():
    payload = request.get_json(force=True) or {}
    folder = str(payload.get("folder") or "").strip()
    name = str(payload.get("name") or "").strip()
    if not folder or not name:
        return jsonify({"error": "folder and name required"}), 400
    with db() as conn:
        conn.execute(
            "INSERT OR IGNORE INTO manual_drawers (folder, created_at) VALUES (?, ?)",
            (folder, now_iso()),
        )
        order = conn.execute("SELECT COALESCE(MAX(sort_order), 0) + 1 FROM manuals WHERE folder=?", (folder,)).fetchone()[0]
        cur = conn.execute(
            "INSERT INTO manuals (folder, name, sort_order) VALUES (?, ?, ?)",
            (folder, name, order),
        )
        item = conn.execute("SELECT * FROM manuals WHERE id=?", (cur.lastrowid,)).fetchone()
        log_action(conn, "说明书水贴", "新增说明书", name, folder)
    return jsonify({"ok": True, "manual": dict(item)})


@app.route("/api/supplies", methods=["POST"])
def api_create_supply():
    payload = request.get_json(force=True) or {}
    kind = str(payload.get("kind") or "").strip()
    name = str(payload.get("name") or "").strip()
    if kind not in {"water", "part"}:
        return jsonify({"error": "invalid kind"}), 400
    if not name:
        return jsonify({"error": "name required"}), 400
    with db() as conn:
        order = conn.execute("SELECT COALESCE(MAX(sort_order), 0) + 1 FROM supply_items WHERE kind=?", (kind,)).fetchone()[0]
        cur = conn.execute(
            "INSERT INTO supply_items (kind, name, sort_order) VALUES (?, ?, ?)",
            (kind, name, order),
        )
        item = conn.execute("SELECT * FROM supply_items WHERE id=?", (cur.lastrowid,)).fetchone()
        log_action(conn, "说明书水贴", "新增水贴/补件", name, "水贴" if kind == "water" else "补件")
    return jsonify({"ok": True, "supply": dict(item)})


@app.route("/api/progress", methods=["POST"])
def api_create_progress():
    payload = request.get_json(force=True) or {}
    name = str(payload.get("name") or "").strip()
    status = normalize_status(payload.get("status") or "未拼装")
    if not name:
        return jsonify({"error": "name required"}), 400

    timestamp = now_iso()
    with db() as conn:
        toys = rows(conn.execute("SELECT id, name FROM toys"))
        toy = next((t for t in toys if normalize_name(t["name"]) == normalize_name(name)), None)
        existing = conn.execute(
            "SELECT id FROM progress_items WHERE toy_id=? OR LOWER(name)=LOWER(?)",
            (toy["id"] if toy else "", name),
        ).fetchone()
        if existing:
            return jsonify({"ok": True, "id": existing["id"], "matched": bool(toy)})

        progress_id = f"prog_{uuid.uuid4().hex[:10]}"
        order = conn.execute(
            "SELECT COALESCE(MAX(sort_order), 0) + 1 FROM progress_items WHERE status=?",
            (status,),
        ).fetchone()[0]
        conn.execute(
            "INSERT INTO progress_items (id, toy_id, name, status, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
            (progress_id, toy["id"] if toy else None, toy["name"] if toy else name, status, order, timestamp, timestamp),
        )
        log_action(conn, "机库流程", "加入机库", toy["name"] if toy else name, status, entity_type="toy" if toy else "progress", target_id=toy["id"] if toy else progress_id, after={"progress_id": progress_id, "status": status})
    return jsonify({"ok": True, "id": progress_id, "matched": bool(toy)})


@app.route("/api/toys/<toy_id>/send-to-kanban", methods=["POST"])
def api_send_to_kanban(toy_id):
    payload = request.get_json(silent=True) or {}
    status = normalize_status(payload.get("status") or "未拼装")
    with db() as conn:
        toy = conn.execute("SELECT id, name FROM toys WHERE id=?", (toy_id,)).fetchone()
        if not toy:
            return jsonify({"error": "toy not found"}), 404
        exists = conn.execute("SELECT id FROM progress_items WHERE toy_id=?", (toy_id,)).fetchone()
        if exists:
            return jsonify({"ok": True, "id": exists["id"]})
        progress_id = f"prog_{uuid.uuid4().hex[:10]}"
        order = conn.execute("SELECT COALESCE(MAX(sort_order), 0) + 1 FROM progress_items WHERE status=?", (status,)).fetchone()[0]
        conn.execute(
            "INSERT INTO progress_items (id, toy_id, name, status, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
            (progress_id, toy_id, toy["name"], status, order, now_iso(), now_iso()),
        )
        log_action(conn, "机库流程", "加入机库", toy["name"], status, entity_type="toy", target_id=toy_id, after={"progress_id": progress_id, "status": status})
    return jsonify({"ok": True, "id": progress_id})


@app.route("/api/progress/<progress_id>", methods=["PATCH", "DELETE"])
def api_update_progress(progress_id):
    if request.method == "DELETE":
        with db() as conn:
            current = conn.execute("SELECT * FROM progress_items WHERE id=?", (progress_id,)).fetchone()
            conn.execute("DELETE FROM progress_items WHERE id=?", (progress_id,))
            if current:
                log_action(conn, "机库流程", "删除机库项", current["name"], current["status"], entity_type="toy" if current["toy_id"] else "progress", target_id=current["toy_id"] or progress_id, before=dict(current))
        return jsonify({"ok": True})

    payload = request.get_json(force=True) or {}
    with db() as conn:
        current = conn.execute("SELECT * FROM progress_items WHERE id=?", (progress_id,)).fetchone()
        if not current:
            return jsonify({"error": "progress not found"}), 404
        new_status = normalize_status(payload.get("status", current["status"]))
        sort_order = int(payload.get("sort_order", current["sort_order"] or 0))
        conn.execute("UPDATE progress_items SET status=?, sort_order=?, updated_at=? WHERE id=?", (new_status, sort_order, now_iso(), progress_id))
        if new_status != current["status"]:
            conn.execute(
                "INSERT INTO status_history (progress_id, from_status, to_status, changed_at) VALUES (?, ?, ?, ?)",
                (progress_id, current["status"], new_status, now_iso()),
            )
            log_action(conn, "机库流程", "移动状态", current["name"], f"{current['status']} → {new_status}", entity_type="toy" if current["toy_id"] else "progress", target_id=current["toy_id"] or progress_id, before={"status": current["status"]}, after={"status": new_status})
        elif sort_order != int(current["sort_order"] or 0):
            log_action(conn, "机库流程", "调整排序", current["name"], new_status)
    return jsonify({"ok": True})


@app.route("/api/progress/<progress_id>/bind", methods=["PATCH"])
def api_bind_progress(progress_id):
    payload = request.get_json(force=True) or {}
    toy_id = str(payload.get("toy_id") or "").strip()
    if not toy_id:
        return jsonify({"error": "toy_id required"}), 400

    with db() as conn:
        current = conn.execute("SELECT * FROM progress_items WHERE id=?", (progress_id,)).fetchone()
        if not current:
            return jsonify({"error": "progress not found"}), 404
        toy = conn.execute("SELECT id, name FROM toys WHERE id=?", (toy_id,)).fetchone()
        if not toy:
            return jsonify({"error": "toy not found"}), 404

        timestamp = now_iso()
        conn.execute(
            "UPDATE progress_items SET toy_id=?, name=?, updated_at=? WHERE id=?",
            (toy["id"], toy["name"], timestamp, progress_id),
        )
        log_action(conn, "kanban", "bind toy", current["name"], toy["name"])
        updated = conn.execute("SELECT * FROM progress_items WHERE id=?", (progress_id,)).fetchone()

    return jsonify({"ok": True, "item": dict(updated)})


@app.route("/api/manual-drawers/<path:folder>", methods=["PATCH", "DELETE"])
def api_update_manual_drawer(folder):
    current_folder = str(folder or "").strip()
    if not current_folder:
        return jsonify({"error": "folder required"}), 400

    with db() as conn:
        if request.method == "DELETE":
            conn.execute("DELETE FROM manuals WHERE folder=?", (current_folder,))
            conn.execute("DELETE FROM manual_drawers WHERE folder=?", (current_folder,))
            log_action(conn, "说明书水贴", "删除说明书抽屉", current_folder)
            return jsonify({"ok": True})

        payload = request.get_json(force=True) or {}
        new_folder = str(payload.get("folder") or "").strip()
        if not new_folder:
            return jsonify({"error": "folder required"}), 400
        timestamp = now_iso()
        conn.execute(
            "INSERT OR IGNORE INTO manual_drawers (folder, created_at) VALUES (?, ?)",
            (new_folder, timestamp),
        )
        conn.execute("UPDATE manuals SET folder=? WHERE folder=?", (new_folder, current_folder))
        if new_folder != current_folder:
            conn.execute("DELETE FROM manual_drawers WHERE folder=?", (current_folder,))
        log_action(conn, "说明书水贴", "编辑说明书抽屉", current_folder, new_folder)
    return jsonify({"ok": True, "folder": new_folder})


@app.route("/api/manuals/<int:manual_id>", methods=["PATCH", "DELETE"])
def api_update_manual(manual_id):
    with db() as conn:
        if request.method == "DELETE":
            current = conn.execute("SELECT name, folder FROM manuals WHERE id=?", (manual_id,)).fetchone()
            conn.execute("DELETE FROM manuals WHERE id=?", (manual_id,))
            if current:
                log_action(conn, "说明书水贴", "删除说明书", current["name"], current["folder"])
            return jsonify({"ok": True})

        payload = request.get_json(force=True) or {}
        current = conn.execute("SELECT name, folder FROM manuals WHERE id=?", (manual_id,)).fetchone()
        updates = {}
        if "folder" in payload:
            folder = str(payload.get("folder") or "").strip()
            if not folder:
                return jsonify({"error": "folder required"}), 400
            updates["folder"] = folder
            conn.execute(
                "INSERT OR IGNORE INTO manual_drawers (folder, created_at) VALUES (?, ?)",
                (folder, now_iso()),
            )
        if "name" in payload:
            name = str(payload.get("name") or "").strip()
            if not name:
                return jsonify({"error": "name required"}), 400
            updates["name"] = name
        if "sort_order" in payload:
            updates["sort_order"] = int(payload.get("sort_order") or 0)
        if updates:
            assignments = ", ".join([f"{key}=?" for key in updates])
            conn.execute(f"UPDATE manuals SET {assignments} WHERE id=?", [*updates.values(), manual_id])
            log_action(
                conn,
                "说明书水贴",
                "编辑说明书",
                current["name"] if current else manual_id,
                f"{updates.get('folder', current['folder'] if current else '')} / {updates.get('name', current['name'] if current else '')}",
            )
    return jsonify({"ok": True})


@app.route("/api/supplies/<int:supply_id>", methods=["PATCH", "DELETE"])
def api_update_supply(supply_id):
    with db() as conn:
        if request.method == "DELETE":
            current = conn.execute("SELECT name, kind FROM supply_items WHERE id=?", (supply_id,)).fetchone()
            conn.execute("DELETE FROM supply_items WHERE id=?", (supply_id,))
            if current:
                log_action(conn, "说明书水贴", "删除水贴/补件", current["name"], "水贴" if current["kind"] == "water" else "补件")
            return jsonify({"ok": True})

        payload = request.get_json(force=True) or {}
        current = conn.execute("SELECT name, kind FROM supply_items WHERE id=?", (supply_id,)).fetchone()
        updates = {}
        if "kind" in payload:
            kind = str(payload.get("kind") or "").strip()
            if kind not in {"water", "part"}:
                return jsonify({"error": "invalid kind"}), 400
            updates["kind"] = kind
        if "name" in payload:
            name = str(payload.get("name") or "").strip()
            if not name:
                return jsonify({"error": "name required"}), 400
            updates["name"] = name
        if "sort_order" in payload:
            updates["sort_order"] = int(payload.get("sort_order") or 0)
        if updates:
            assignments = ", ".join([f"{key}=?" for key in updates])
            conn.execute(f"UPDATE supply_items SET {assignments} WHERE id=?", [*updates.values(), supply_id])
            kind = updates.get("kind", current["kind"] if current else "")
            log_action(
                conn,
                "说明书水贴",
                "编辑水贴/补件",
                current["name"] if current else supply_id,
                f"{'水贴' if kind == 'water' else '补件'} / {updates.get('name', current['name'] if current else '')}",
            )
    return jsonify({"ok": True})


@app.route("/api/progress/reorder", methods=["POST"])
def api_reorder_progress():
    payload = request.get_json(force=True) or {}
    columns = payload.get("columns") or {}
    timestamp = now_iso()
    with db() as conn:
        for raw_status, ids in columns.items():
            status = normalize_status(raw_status)
            for order, progress_id in enumerate(ids):
                current = conn.execute("SELECT name, status, sort_order FROM progress_items WHERE id=?", (progress_id,)).fetchone()
                if not current:
                    continue
                conn.execute(
                    "UPDATE progress_items SET status=?, sort_order=?, updated_at=? WHERE id=?",
                    (status, order, timestamp, progress_id),
                )
                if normalize_status(current["status"]) != status:
                    conn.execute(
                        "INSERT INTO status_history (progress_id, from_status, to_status, changed_at) VALUES (?, ?, ?, ?)",
                        (progress_id, current["status"], status, timestamp),
                    )
                    progress = conn.execute("SELECT toy_id FROM progress_items WHERE id=?", (progress_id,)).fetchone()
                    log_action(conn, "机库流程", "移动状态", current["name"], f"{current['status']} → {status}", entity_type="toy" if progress and progress["toy_id"] else "progress", target_id=progress["toy_id"] if progress and progress["toy_id"] else progress_id, before={"status": current["status"]}, after={"status": status})
    return jsonify({"ok": True})


@app.route("/api/progress/<progress_id>/history")
def api_progress_history(progress_id):
    with db() as conn:
        item = conn.execute("SELECT * FROM progress_items WHERE id=?", (progress_id,)).fetchone()
        if not item:
            return jsonify({"error": "progress not found"}), 404
        history = rows(conn.execute(
            "SELECT * FROM status_history WHERE progress_id=? ORDER BY id DESC", (progress_id,)
        ))
    return jsonify({"item": dict(item), "history": history})


@app.route("/api/curated-lists", methods=["POST"])
def api_create_curated_list():
    payload = request.get_json(force=True) or {}
    name = str(payload.get("name") or "").strip()
    if not name:
        return jsonify({"error": "name required"}), 400
    list_id = f"list_{uuid.uuid4().hex[:10]}"
    timestamp = now_iso()
    with db() as conn:
        valid_categories = {row["category"] for row in conn.execute("SELECT DISTINCT category FROM toys WHERE category<>''")}
        categories = list(dict.fromkeys(
            str(value).strip() for value in (payload.get("categories") or []) if str(value).strip() in valid_categories
        ))
        conn.execute(
            "INSERT INTO curated_lists (id, name, description, categories_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
            (list_id, name, str(payload.get("description") or "").strip(), json.dumps(categories, ensure_ascii=False), timestamp, timestamp),
        )
        curated = curated_payload(conn, conn.execute("SELECT * FROM curated_lists WHERE id=?", (list_id,)).fetchone())
        log_action(conn, "策展清单", "新增清单", name, entity_type="curated_list", target_id=list_id, after=curated)
    return jsonify({"ok": True, "list": curated})


@app.route("/api/curated-lists/<list_id>", methods=["PATCH", "DELETE"])
def api_update_curated_list(list_id):
    with db() as conn:
        current = conn.execute("SELECT * FROM curated_lists WHERE id=?", (list_id,)).fetchone()
        if not current:
            return jsonify({"error": "curated list not found"}), 404
        if request.method == "DELETE":
            conn.execute("DELETE FROM curated_lists WHERE id=?", (list_id,))
            log_action(conn, "策展清单", "删除清单", current["name"], entity_type="curated_list", target_id=list_id, before=dict(current))
            return jsonify({"ok": True})

        payload = request.get_json(force=True) or {}
        updates = {}
        if "name" in payload:
            name = str(payload.get("name") or "").strip()
            if not name:
                return jsonify({"error": "name required"}), 400
            updates["name"] = name
        if "description" in payload:
            updates["description"] = str(payload.get("description") or "").strip()
        if "categories" in payload:
            valid_categories = {row["category"] for row in conn.execute("SELECT DISTINCT category FROM toys WHERE category<>''")}
            categories = list(dict.fromkeys(
                str(value).strip() for value in (payload.get("categories") or []) if str(value).strip() in valid_categories
            ))
            updates["categories_json"] = json.dumps(categories, ensure_ascii=False)
        updates["updated_at"] = now_iso()
        assignments = ", ".join(f"{key}=?" for key in updates)
        conn.execute(f"UPDATE curated_lists SET {assignments} WHERE id=?", (*updates.values(), list_id))
        updated = curated_payload(conn, conn.execute("SELECT * FROM curated_lists WHERE id=?", (list_id,)).fetchone())
        log_action(conn, "策展清单", "编辑清单", current["name"], entity_type="curated_list", target_id=list_id, before=dict(current), after=updated)
    return jsonify({"ok": True, "list": updated})


@app.route("/api/curated-lists/<list_id>/items", methods=["PUT"])
def api_replace_curated_items(list_id):
    payload = request.get_json(force=True) or {}
    toy_ids = list(dict.fromkeys(str(value) for value in (payload.get("toy_ids") or []) if value))
    with db() as conn:
        curated = conn.execute("SELECT * FROM curated_lists WHERE id=?", (list_id,)).fetchone()
        if not curated:
            return jsonify({"error": "curated list not found"}), 404
        valid = {row["id"] for row in conn.execute("SELECT id FROM toys")}
        toy_ids = [toy_id for toy_id in toy_ids if toy_id in valid]
        before = [row["toy_id"] for row in conn.execute("SELECT toy_id FROM curated_list_items WHERE list_id=? ORDER BY sort_order", (list_id,))]
        conn.execute("DELETE FROM curated_list_items WHERE list_id=?", (list_id,))
        for order, toy_id in enumerate(toy_ids):
            conn.execute("INSERT INTO curated_list_items (list_id, toy_id, sort_order) VALUES (?, ?, ?)", (list_id, toy_id, order))
        categories = [row["category"] for row in conn.execute(
            "SELECT DISTINCT category FROM toys WHERE id IN ({}) AND category<>'' ORDER BY category".format(
                ",".join("?" for _ in toy_ids) or "NULL"
            ),
            toy_ids,
        )]
        conn.execute(
            "UPDATE curated_lists SET categories_json=?, updated_at=? WHERE id=?",
            (json.dumps(categories, ensure_ascii=False), now_iso(), list_id),
        )
        log_action(conn, "策展清单", "更新藏品", curated["name"], f"{len(toy_ids)} 件", entity_type="curated_list", target_id=list_id, before={"toy_ids": before}, after={"toy_ids": toy_ids})
        result = curated_payload(conn, conn.execute("SELECT * FROM curated_lists WHERE id=?", (list_id,)).fetchone())
    return jsonify({"ok": True, "list": result})


@app.route("/api/upload/<toy_id>", methods=["POST"])
def api_upload(toy_id):
    file = request.files.get("image")
    upload_type = request.form.get("type", "cover")
    if not file:
        return jsonify({"error": "missing image"}), 400
    if upload_type not in {"cover", "gallery"}:
        return jsonify({"error": "invalid upload type"}), 400
    with db() as conn:
        existing = conn.execute("SELECT * FROM toys WHERE id=?", (toy_id,)).fetchone()
        if not existing:
            return jsonify({"error": "toy not found"}), 404
    try:
        filename = save_image(file, toy_id, upload_type)
    except ValueError as error:
        return jsonify({"error": str(error), "file": file.filename}), 400
    with db() as conn:
        toy = conn.execute("SELECT * FROM toys WHERE id=?", (toy_id,)).fetchone()
        if upload_type == "cover":
            conn.execute("UPDATE toys SET cover_image=?, updated_at=? WHERE id=?", (filename, now_iso(), toy_id))
            log_action(
                conn, "展示柜", "上传封面", toy["name"], filename,
                entity_type="toy", target_id=toy_id,
                before={"cover_image": toy["cover_image"]}, after={"cover_image": filename},
            )
        else:
            order = conn.execute("SELECT COALESCE(MAX(sort_order), 0) + 1 FROM gallery_images WHERE toy_id=?", (toy_id,)).fetchone()[0]
            cur = conn.execute("INSERT INTO gallery_images (toy_id, filename, sort_order, created_at) VALUES (?, ?, ?, ?)", (toy_id, filename, order, now_iso()))
            log_action(
                conn, "展示柜", "上传图库", toy["name"], filename,
                entity_type="toy", target_id=toy_id, after={"gallery_id": cur.lastrowid, "filename": filename},
            )
        updated = complete_toy_payload(conn, toy_id)
    return jsonify({
        "ok": True,
        "filename": filename,
        "url": image_url(filename),
        "thumb_url": image_url(filename, thumb=True),
        "toy": updated,
    })


@app.route("/api/toys/<toy_id>/gallery/reorder", methods=["POST"])
def api_reorder_gallery(toy_id):
    payload = request.get_json(force=True) or {}
    image_ids = payload.get("image_ids") or []
    with db() as conn:
        toy = conn.execute("SELECT name FROM toys WHERE id=?", (toy_id,)).fetchone()
        if not toy:
            return jsonify({"error": "toy not found"}), 404
        allowed = {row["id"] for row in conn.execute("SELECT id FROM gallery_images WHERE toy_id=?", (toy_id,))}
        ordered = [int(image_id) for image_id in image_ids if str(image_id).isdigit() and int(image_id) in allowed]
        ordered.extend(sorted(allowed - set(ordered)))
        for order, image_id in enumerate(ordered):
            conn.execute("UPDATE gallery_images SET sort_order=? WHERE id=? AND toy_id=?", (order, image_id, toy_id))
        log_action(conn, "展示柜", "调整图库排序", toy["name"], f"{len(ordered)} 张", entity_type="toy", target_id=toy_id, after={"image_ids": ordered})
        updated = complete_toy_payload(conn, toy_id)
    return jsonify({"ok": True, "toy": updated})


@app.route("/api/toys/<toy_id>/gallery/<int:image_id>", methods=["DELETE"])
def api_delete_gallery_image(toy_id, image_id):
    with db() as conn:
        toy = conn.execute("SELECT name FROM toys WHERE id=?", (toy_id,)).fetchone()
        image = conn.execute("SELECT * FROM gallery_images WHERE id=? AND toy_id=?", (image_id, toy_id)).fetchone()
        if not toy or not image:
            return jsonify({"error": "gallery image not found"}), 404
        conn.execute("DELETE FROM gallery_images WHERE id=?", (image_id,))
        log_action(
            conn, "展示柜", "删除图库图片", toy["name"], image["filename"],
            entity_type="toy", target_id=toy_id, before=dict(image),
        )
        updated = complete_toy_payload(conn, toy_id)
    return jsonify({"ok": True, "toy": updated})


@app.route("/api/batch-covers", methods=["POST"])
def api_batch_covers():
    files = request.files.getlist("images")
    if not files:
        return jsonify({"error": "missing images"}), 400
    if len(files) > MAX_BATCH_IMAGES:
        return jsonify({"error": f"单次最多上传 {MAX_BATCH_IMAGES} 张图片"}), 400

    with db() as conn:
        toys = rows(conn.execute("SELECT id, name FROM toys"))
        exact = {normalize_name(t["name"]): t for t in toys}
        matched = []
        skipped = []
        failed = []

        for file in files:
            raw_name = Path(file.filename or "").stem
            key = normalize_name(raw_name)
            toy = exact.get(key)
            if not toy:
                # Fallback: tolerate common extra spaces or shorter filename labels.
                toy = next((t for t in toys if key and (key in normalize_name(t["name"]) or normalize_name(t["name"]) in key)), None)
            if not toy:
                skipped.append(file.filename)
                continue

            try:
                filename = save_image(file, toy["id"], "cover")
            except ValueError as error:
                failed.append({"file": file.filename, "error": str(error)})
                continue
            conn.execute("UPDATE toys SET cover_image=?, updated_at=? WHERE id=?", (filename, now_iso(), toy["id"]))
            log_action(conn, "展示柜", "批量匹配封面", toy["name"], file.filename, entity_type="toy", target_id=toy["id"], after={"cover_image": filename})
            matched.append({"file": file.filename, "toy": toy["name"], "filename": filename})

    return jsonify({"ok": not failed, "matched": len(matched), "skipped": len(skipped), "failed": len(failed), "matched_items": matched, "skipped_files": skipped, "failed_files": failed})


def normalize_name(value):
    return "".join(str(value or "").lower().split())


def maintenance_payload():
    with db() as conn:
        report = collection_report(conn, IMAGE_DIR, THUMB_DIR)
        integrity = conn.execute("PRAGMA quick_check").fetchone()[0]
        foreign_keys = len(conn.execute("PRAGMA foreign_key_check").fetchall())
        recent_errors = rows(conn.execute(
            "SELECT request_id, method, path, error_type, message, created_at FROM operation_errors ORDER BY id DESC LIMIT 10"
        ))
        schema_version = int(conn.execute("PRAGMA user_version").fetchone()[0])
    return {
        "report": report,
        "backups": list_backups(BACKUP_DIR),
        "database": {
            "integrity": integrity,
            "foreign_key_errors": foreign_keys,
            "size": DB_PATH.stat().st_size if DB_PATH.exists() else 0,
            "schema_version": schema_version,
        },
        "recent_errors": recent_errors,
        "version": APP_VERSION,
        "restore_pending": (DATA_DIR / "pending-restore.json").exists(),
    }


@app.route("/api/maintenance")
def api_maintenance():
    return jsonify(maintenance_payload())


@app.route("/api/maintenance/backups", methods=["POST"])
def api_create_backup():
    payload = request.get_json(silent=True) or {}
    result = create_backup(DB_PATH, IMAGE_DIR, BACKUP_DIR, label=payload.get("label", "manual"), app_version=APP_VERSION)
    with db() as conn:
        log_action(conn, "系统维护", "创建备份", result["name"], f"{result['size']} bytes")
    return jsonify({"ok": True, "backup": result})


@app.route("/api/maintenance/backups/<path:name>")
def api_download_backup(name):
    clean = Path(name).name
    path = BACKUP_DIR / clean
    if not path.exists() or path.suffix != ".toybackup":
        return jsonify({"error": "备份不存在"}), 404
    return send_from_directory(BACKUP_DIR, clean, as_attachment=True, download_name=clean)


@app.route("/api/maintenance/backups/<path:name>/verify", methods=["POST"])
def api_verify_backup(name):
    path = BACKUP_DIR / Path(name).name
    if not path.exists():
        return jsonify({"error": "备份不存在"}), 404
    return jsonify({"ok": True, "backup": verify_backup(path)})


@app.route("/api/maintenance/backups/<path:name>/restore", methods=["POST"])
def api_schedule_restore(name):
    result = schedule_restore(BACKUP_DIR, DATA_DIR, name)
    with db() as conn:
        log_action(conn, "系统维护", "计划恢复", result["name"], "将在下次容器启动前恢复")
    return jsonify({"ok": True, "backup": result, "restart_required": True})


@app.route("/api/maintenance/backups/<path:name>", methods=["DELETE"])
def api_delete_backup(name):
    clean = Path(name).name
    path = BACKUP_DIR / clean
    if not path.exists() or path.suffix != ".toybackup":
        return jsonify({"error": "备份不存在"}), 404
    path.unlink()
    return jsonify({"ok": True})


@app.route("/api/maintenance/recycle-orphans", methods=["POST"])
def api_recycle_orphans():
    with db() as conn:
        result = move_orphans_to_recycle(conn, IMAGE_DIR, THUMB_DIR, RECYCLE_DIR)
        log_action(conn, "系统维护", "回收孤立文件", "文件维护", f"移动 {len(result['moved'])} 个文件")
    return jsonify({"ok": True, **result, "maintenance": maintenance_payload()})


EXPORT_FIELDS = ("id", "name", "platform", "category", "price", "price_text", "purchased_on", "notes", "cover_image", "created_at", "updated_at")
IMPORT_FIELDS = ("id", "name", "platform", "category", "price", "price_text", "purchased_on", "notes")


@app.route("/api/maintenance/export/<format_name>")
def api_export_collection(format_name):
    with db() as conn:
        toys = rows(conn.execute(f"SELECT {','.join(EXPORT_FIELDS)} FROM toys ORDER BY purchased_on DESC, id DESC"))
    stamp = dt.datetime.now().strftime("%Y%m%d")
    if format_name == "json":
        response = make_response(json.dumps({"version": APP_VERSION, "exported_at": now_iso(), "toys": toys}, ensure_ascii=False, indent=2))
        response.mimetype = "application/json"
        response.headers["Content-Disposition"] = f'attachment; filename="toy-cabinet-{stamp}.json"'
        return response
    if format_name == "csv":
        output = io.StringIO()
        writer = csv.DictWriter(output, fieldnames=EXPORT_FIELDS)
        writer.writeheader()
        writer.writerows(toys)
        response = make_response("\ufeff" + output.getvalue())
        response.mimetype = "text/csv"
        response.headers["Content-Disposition"] = f'attachment; filename="toy-cabinet-{stamp}.csv"'
        return response
    return jsonify({"error": "仅支持 CSV 或 JSON"}), 400


def parse_import_file(file):
    raw = file.read(5 * 1024 * 1024 + 1)
    if len(raw) > 5 * 1024 * 1024:
        raise ValueError("导入文件不能超过 5MB")
    suffix = Path(file.filename or "").suffix.lower()
    text = raw.decode("utf-8-sig")
    if suffix == ".csv":
        items = list(csv.DictReader(io.StringIO(text)))
    elif suffix == ".json":
        payload = json.loads(text)
        items = payload.get("toys", []) if isinstance(payload, dict) else payload
    else:
        raise ValueError("仅支持 CSV 或 JSON 文件")
    if not isinstance(items, list) or len(items) > 5000:
        raise ValueError("导入内容格式错误或超过 5000 条")
    return [{key: str(item.get(key, "") or "").strip() for key in IMPORT_FIELDS} for item in items if isinstance(item, dict)]


@app.route("/api/maintenance/import/preview", methods=["POST"])
def api_import_preview():
    file = request.files.get("file")
    if not file:
        return jsonify({"error": "请选择 CSV 或 JSON 文件"}), 400
    try:
        items = parse_import_file(file)
    except (ValueError, UnicodeDecodeError, json.JSONDecodeError) as error:
        return jsonify({"error": str(error)}), 400
    with db() as conn:
        existing = {row["id"]: dict(row) for row in conn.execute("SELECT * FROM toys")}
        names = {}
        for row in existing.values():
            names.setdefault(normalize_name(row["name"]), []).append(row["id"])
    accepted, preview = [], []
    for index, item in enumerate(items, start=2):
        if not item["name"]:
            preview.append({"row": index, "action": "invalid", "name": "", "reason": "名称为空"})
            continue
        item_id = item["id"]
        name_matches = names.get(normalize_name(item["name"]), [])
        if item_id and item_id in existing:
            action = "update"
        elif name_matches:
            preview.append({"row": index, "action": "conflict", "name": item["name"], "reason": "存在同名藏品"})
            continue
        else:
            action = "create"
            item["id"] = item_id or uuid.uuid4().hex[:12]
        accepted.append({"action": action, "item": item})
        preview.append({"row": index, "action": action, "name": item["name"], "reason": ""})
    token = uuid.uuid4().hex
    (IMPORT_DIR / f"{token}.json").write_text(json.dumps(accepted, ensure_ascii=False), encoding="utf-8")
    counts = {action: sum(item["action"] == action for item in preview) for action in ("create", "update", "conflict", "invalid")}
    return jsonify({"ok": True, "token": token, "counts": counts, "preview": preview[:200], "total": len(preview)})


@app.route("/api/maintenance/import/commit", methods=["POST"])
def api_import_commit():
    payload = request.get_json(silent=True) or {}
    token = "".join(ch for ch in str(payload.get("token", "")) if ch.isalnum())
    path = IMPORT_DIR / f"{token}.json"
    if not token or not path.exists():
        return jsonify({"error": "导入预览已失效，请重新选择文件"}), 400
    accepted = json.loads(path.read_text(encoding="utf-8"))
    now = now_iso()
    with db() as conn:
        for entry in accepted:
            item = entry["item"]
            price_text = item.get("price_text") or item.get("price") or ""
            values = (
                item["name"], item.get("platform", ""), item.get("category", ""),
                parse_price(price_text), price_text, item.get("purchased_on", ""), item.get("notes", ""), now,
            )
            if entry["action"] == "update":
                before = complete_toy_payload(conn, item["id"])
                conn.execute(
                    """UPDATE toys SET name=?, platform=?, category=?, price=?, price_text=?, purchased_on=?, notes=?, updated_at=? WHERE id=?""",
                    (*values, item["id"]),
                )
                log_action(conn, "系统维护", "导入更新", item["name"], entity_type="toy", target_id=item["id"], before=before, after=item)
            else:
                conn.execute(
                    """INSERT INTO toys
                    (id, name, platform, category, price, price_text, purchased_on, notes, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                    (item["id"], *values[:-1], now, now),
                )
                log_action(conn, "系统维护", "导入新增", item["name"], entity_type="toy", target_id=item["id"], after=item)
    path.unlink(missing_ok=True)
    return jsonify({"ok": True, "processed": len(accepted)})


@app.route("/media/<path:filename>")
def media(filename):
    clean = Path(filename).name
    copy_from_legacy_if_needed(clean)
    return cached_file(IMAGE_DIR, clean)


@app.route("/thumb/<path:filename>")
def thumb(filename):
    clean = Path(filename).name
    copy_from_legacy_if_needed(clean)
    source = IMAGE_DIR / clean
    target = THUMB_DIR / clean
    if not source.exists():
        return "", 404
    should_generate = not target.exists()
    if target.exists():
        try:
            with Image.open(target) as existing:
                should_generate = max(existing.size) < 1100
        except UnidentifiedImageError:
            should_generate = True
    if should_generate:
        try:
            create_thumbnail(clean)
        except (OSError, UnidentifiedImageError):
            return "", 415
    return cached_file(THUMB_DIR, clean)


if __name__ == "__main__":
    init_db()
    prewarm_thumbnails()
    app.run(
        host="0.0.0.0",
        port=int(os.environ.get("PORT", "5000")),
        debug=os.environ.get("FLASK_DEBUG") == "1",
    )
else:
    init_db()
    prewarm_thumbnails()
