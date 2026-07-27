# -*- coding: utf-8 -*-
import os
import sys
import time
import traceback


BASE_DIR = os.path.abspath(os.path.dirname(__file__))
DATA_DIR = os.environ.get("TOY_DATA_DIR", os.path.join(BASE_DIR, "data"))
LOG_PATH = os.path.join(DATA_DIR, "startup.log")


def log(message):
    os.makedirs(DATA_DIR, exist_ok=True)
    if os.path.exists(LOG_PATH) and os.path.getsize(LOG_PATH) > 2 * 1024 * 1024:
        previous = LOG_PATH + ".1"
        if os.path.exists(previous):
            os.remove(previous)
        os.replace(LOG_PATH, previous)
    line = f"{time.strftime('%Y-%m-%d %H:%M:%S')} {message}"
    print(line, flush=True)
    with open(LOG_PATH, "a", encoding="utf-8") as f:
        f.write(line + "\n")


def main():
    try:
        log("Booting toy-cabinet")
        log(f"Python: {sys.executable}")
        log(f"Base dir: {BASE_DIR}")
        log(f"Files: {', '.join(sorted(os.listdir(BASE_DIR)))}")
        log(f"TOY_DATA_DIR={os.environ.get('TOY_DATA_DIR', '')}")
        log(f"TOY_LEGACY_JSON={os.environ.get('TOY_LEGACY_JSON', '')}")

        os.chdir(BASE_DIR)
        from cabinet_core import apply_pending_restore

        restore = apply_pending_restore(
            DATA_DIR,
            os.environ.get("TOY_DB_PATH", os.path.join(DATA_DIR, "toy_cabinet.sqlite")),
            os.environ.get("TOY_IMAGE_DIR", os.path.join(DATA_DIR, "images")),
            os.environ.get("TOY_BACKUP_DIR", os.path.join(DATA_DIR, "backups")),
        )
        if restore:
            log(f"Applied scheduled restore: {restore}")
        from app import app
        from waitress import serve

        port = int(os.environ.get("PORT", "5000"))
        log(f"Starting waitress on 0.0.0.0:{port}")
        serve(app, host="0.0.0.0", port=port)
    except Exception:
        log("Startup failed:")
        with open(LOG_PATH, "a", encoding="utf-8") as f:
            traceback.print_exc(file=f)
        traceback.print_exc()
        raise


if __name__ == "__main__":
    main()
