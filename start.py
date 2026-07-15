# -*- coding: utf-8 -*-
import os
import subprocess
import sys
import time
import traceback


BASE_DIR = os.path.abspath(os.path.dirname(__file__))
REQ_PATH = os.path.join(BASE_DIR, "requirements.txt")
DATA_DIR = os.environ.get("TOY_DATA_DIR", os.path.join(BASE_DIR, "data"))
LOG_PATH = os.path.join(DATA_DIR, "startup.log")


def log(message):
    os.makedirs(DATA_DIR, exist_ok=True)
    line = f"{time.strftime('%Y-%m-%d %H:%M:%S')} {message}"
    print(line, flush=True)
    with open(LOG_PATH, "a", encoding="utf-8") as f:
        f.write(line + "\n")


def ensure_dependencies():
    cmd = [
        sys.executable,
        "-m",
        "pip",
        "install",
        "--no-cache-dir",
        "-r",
        REQ_PATH,
        "-i",
        "https://pypi.tuna.tsinghua.edu.cn/simple",
    ]
    log("Installing dependencies: " + " ".join(cmd))
    with open(LOG_PATH, "a", encoding="utf-8") as f:
        subprocess.check_call(cmd, stdout=f, stderr=subprocess.STDOUT)


def main():
    try:
        log("Booting toy-cabinet")
        log(f"Python: {sys.executable}")
        log(f"Base dir: {BASE_DIR}")
        log(f"Files: {', '.join(sorted(os.listdir(BASE_DIR)))}")
        log(f"TOY_DATA_DIR={os.environ.get('TOY_DATA_DIR', '')}")
        log(f"TOY_LEGACY_JSON={os.environ.get('TOY_LEGACY_JSON', '')}")

        ensure_dependencies()
        os.chdir(BASE_DIR)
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
        log("Container will stay alive for 30 minutes so you can read startup.log")
        time.sleep(1800)


if __name__ == "__main__":
    main()
