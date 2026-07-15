# -*- coding: utf-8 -*-
import csv
import datetime as dt
import json
import os
import shutil
import sqlite3
import uuid
from pathlib import Path
from urllib.parse import urlparse

from flask import Flask, jsonify, make_response, render_template, request, send_from_directory
from PIL import Image, UnidentifiedImageError
from werkzeug.http import http_date


BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = Path(os.environ.get("TOY_DATA_DIR", BASE_DIR / "data")).resolve()
IMAGE_DIR = Path(os.environ.get("TOY_IMAGE_DIR", DATA_DIR / "images")).resolve()
THUMB_DIR = Path(os.environ.get("TOY_THUMB_DIR", DATA_DIR / "thumbs")).resolve()
DB_PATH = Path(os.environ.get("TOY_DB_PATH", DATA_DIR / "toy_cabinet.sqlite")).resolve()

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

DATA_DIR.mkdir(parents=True, exist_ok=True)
IMAGE_DIR.mkdir(parents=True, exist_ok=True)
THUMB_DIR.mkdir(parents=True, exist_ok=True)

app = Flask(__name__, static_folder="static", template_folder="templates")


def now_iso():
    return dt.datetime.now().replace(microsecond=0).isoformat()


def db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def rows(cur):
    return [dict(row) for row in cur.fetchall()]


def log_action(conn, area, action, target="", detail=""):
    conn.execute(
        "INSERT INTO audit_logs (area, action, target, detail, created_at) VALUES (?, ?, ?, ?, ?)",
        (area, action, str(target or ""), str(detail or ""), now_iso()),
    )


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
                created_at TEXT NOT NULL
            );
            """
        )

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


def save_image(file_storage, toy_id, upload_type):
    original = Path(file_storage.filename or "").name
    ext = Path(original).suffix.lower()
    if ext not in ALLOWED_EXTS:
        ext = ".jpg"

    suffix = f"cover_{uuid.uuid4().hex[:8]}" if upload_type == "cover" else f"gal_{uuid.uuid4().hex[:8]}"
    filename = f"{toy_id}_{suffix}{ext}"
    target = IMAGE_DIR / filename

    try:
        img = Image.open(file_storage)
        if img.mode in ("RGBA", "P"):
            img = img.convert("RGB")
        img.thumbnail((2400, 2400), Image.Resampling.LANCZOS)
        save_format = "JPEG" if ext in {".jpg", ".jpeg"} else "WEBP" if ext == ".webp" else "PNG" if ext == ".png" else None
        img.save(target, format=save_format, quality=90, optimize=True)
    except UnidentifiedImageError:
        file_storage.save(target)

    thumb = THUMB_DIR / filename
    if thumb.exists():
        thumb.unlink()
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


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/api/bootstrap")
def api_bootstrap():
    with db() as conn:
        toys = [toy_payload(row) for row in conn.execute("SELECT * FROM toys ORDER BY purchased_on DESC, id DESC")]
        for toy in toys:
            copy_from_legacy_if_needed(toy.get("cover_image"))
            toy["gallery"] = rows(
                conn.execute(
                    "SELECT id, filename, sort_order FROM gallery_images WHERE toy_id=? ORDER BY sort_order, id",
                    (toy["id"],),
                )
            )
            for img in toy["gallery"]:
                copy_from_legacy_if_needed(img["filename"])
                img["url"] = image_url(img["filename"])
                img["thumb_url"] = image_url(img["filename"], thumb=True)

        progress = rows(conn.execute("SELECT * FROM progress_items ORDER BY status, sort_order, created_at"))
        for item in progress:
            item["status"] = normalize_status(item.get("status"))
        manuals = rows(conn.execute("SELECT * FROM manuals ORDER BY folder, sort_order, id"))
        manual_drawers = rows(conn.execute("SELECT folder FROM manual_drawers ORDER BY folder"))
        supplies = rows(conn.execute("SELECT * FROM supply_items ORDER BY kind, brand, sort_order, id"))
        sales = rows(conn.execute("SELECT * FROM sales ORDER BY sold_on DESC, id DESC"))

    return jsonify({
        "toys": toys,
        "progress": progress,
        "manuals": manuals,
        "manual_drawers": manual_drawers,
        "supplies": supplies,
        "sales": sales,
        "statuses": STATUSES,
    })


@app.route("/api/logs")
def api_logs():
    init_db()
    try:
        limit = int(request.args.get("limit", 160))
    except ValueError:
        limit = 160
    limit = min(300, max(20, limit))
    with db() as conn:
        logs = rows(conn.execute("SELECT * FROM audit_logs ORDER BY id DESC LIMIT ?", (limit,)))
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
        current = conn.execute("SELECT name FROM toys WHERE id=?", (toy_id,)).fetchone()
        if not current:
            return jsonify({"error": "toy not found"}), 404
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
        log_action(conn, "展示柜", "编辑藏品", old_name, detail)
        toy = conn.execute("SELECT * FROM toys WHERE id=?", (toy_id,)).fetchone()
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
        log_action(conn, "展示柜", "新增藏品", name)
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
        log_action(conn, "机库流程", "加入机库", toy["name"] if toy else name, status)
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
        log_action(conn, "机库流程", "加入机库", toy["name"], status)
    return jsonify({"ok": True, "id": progress_id})


@app.route("/api/progress/<progress_id>", methods=["PATCH", "DELETE"])
def api_update_progress(progress_id):
    if request.method == "DELETE":
        with db() as conn:
            current = conn.execute("SELECT name, status FROM progress_items WHERE id=?", (progress_id,)).fetchone()
            conn.execute("DELETE FROM progress_items WHERE id=?", (progress_id,))
            if current:
                log_action(conn, "机库流程", "删除机库项", current["name"], current["status"])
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
            log_action(conn, "机库流程", "移动状态", current["name"], f"{current['status']} → {new_status}")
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
                    log_action(conn, "机库流程", "移动状态", current["name"], f"{current['status']} → {status}")
    return jsonify({"ok": True})


@app.route("/api/upload/<toy_id>", methods=["POST"])
def api_upload(toy_id):
    file = request.files.get("image")
    upload_type = request.form.get("type", "cover")
    if not file:
        return jsonify({"error": "missing image"}), 400
    filename = save_image(file, toy_id, upload_type)
    with db() as conn:
        toy = conn.execute("SELECT name FROM toys WHERE id=?", (toy_id,)).fetchone()
        if upload_type == "cover":
            conn.execute("UPDATE toys SET cover_image=?, updated_at=? WHERE id=?", (filename, now_iso(), toy_id))
            log_action(conn, "展示柜", "上传封面", toy["name"] if toy else toy_id, filename)
        else:
            order = conn.execute("SELECT COALESCE(MAX(sort_order), 0) + 1 FROM gallery_images WHERE toy_id=?", (toy_id,)).fetchone()[0]
            conn.execute("INSERT INTO gallery_images (toy_id, filename, sort_order, created_at) VALUES (?, ?, ?, ?)", (toy_id, filename, order, now_iso()))
            log_action(conn, "展示柜", "上传图库", toy["name"] if toy else toy_id, filename)
    return jsonify({"ok": True, "filename": filename, "url": image_url(filename), "thumb_url": image_url(filename, thumb=True)})


@app.route("/api/batch-covers", methods=["POST"])
def api_batch_covers():
    files = request.files.getlist("images")
    if not files:
        return jsonify({"error": "missing images"}), 400

    with db() as conn:
        toys = rows(conn.execute("SELECT id, name FROM toys"))
        exact = {normalize_name(t["name"]): t for t in toys}
        matched = []
        skipped = []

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

            filename = save_image(file, toy["id"], "cover")
            conn.execute("UPDATE toys SET cover_image=?, updated_at=? WHERE id=?", (filename, now_iso(), toy["id"]))
            log_action(conn, "展示柜", "批量匹配封面", toy["name"], file.filename)
            matched.append({"file": file.filename, "toy": toy["name"], "filename": filename})

    return jsonify({"ok": True, "matched": len(matched), "skipped": len(skipped), "matched_items": matched, "skipped_files": skipped})


def normalize_name(value):
    return "".join(str(value or "").lower().split())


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
        img = Image.open(source)
        if img.mode in ("RGBA", "P"):
            img = img.convert("RGB")
        img.thumbnail((1200, 1200), Image.Resampling.LANCZOS)
        suffix = source.suffix.lower()
        img_format = "WEBP" if suffix == ".webp" else "PNG" if suffix == ".png" else "JPEG"
        img.save(target, img_format, quality=88, optimize=True)
    return cached_file(THUMB_DIR, clean)


if __name__ == "__main__":
    init_db()
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", "5000")), debug=True)
else:
    init_db()
