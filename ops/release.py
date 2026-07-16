import argparse
import hashlib
import json
import shutil
from pathlib import Path


ALLOWED_DIRECTORIES = {"cabinet_core", "ops", "static", "templates"}
ALLOWED_ROOT_FILES = {
    ".dockerignore", ".env.example", ".gitignore", "CHANGELOG_UI.md",
    "CODEX_HANDOFF.md", "DESIGN.md", "Dockerfile", "NEXT_VERSION_PLAN.md",
    "PRODUCT.md", "README.md", "app.py", "docker-compose.yml",
    "performance-budget.json", "requirements.txt", "start.py",
}
EXCLUDED_SUFFIXES = {".log", ".sqlite", ".sqlite3", ".db", ".pyc", ".tmp", ".bak"}
PROTECTED_RELEASE_PARTS = {"data", "images", "thumbs", "backups", "logs", "cache"}
STALE_CODE_DIRECTORIES = {".github", "__pycache__", "frontend-effects", "tests"}


def sha256(path):
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def included(path, root):
    relative = path.relative_to(root)
    if path.suffix.lower() in EXCLUDED_SUFFIXES:
        return False
    if len(relative.parts) == 1:
        return relative.name in ALLOWED_ROOT_FILES
    return relative.parts[0] in ALLOWED_DIRECTORIES and "__pycache__" not in relative.parts


def verify_release(release):
    manifest_path = release / "release-manifest.json"
    if not manifest_path.exists():
        raise SystemExit("Release manifest is missing")
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    mismatches = []
    for relative, expected in manifest.get("files", {}).items():
        path = release / relative
        if not path.is_file() or sha256(path) != expected:
            mismatches.append(relative)
    if mismatches:
        raise SystemExit("Release hash mismatch: " + ", ".join(mismatches))
    print(f"verified={len(manifest.get('files', {}))} mismatches=0")


def main():
    parser = argparse.ArgumentParser(description="Synchronize a safe NAS release directory and verify hashes.")
    parser.add_argument("--source", default=str(Path(__file__).resolve().parents[1]))
    parser.add_argument("--release", required=True)
    parser.add_argument("--verify-only", action="store_true")
    args = parser.parse_args()
    source = Path(args.source).resolve()
    release = Path(args.release).resolve()
    release.mkdir(parents=True, exist_ok=True)
    if args.verify_only:
        verify_release(release)
        return
    manifest_path = release / "release-manifest.json"
    previous = json.loads(manifest_path.read_text(encoding="utf-8")) if manifest_path.exists() else {"files": {}}
    files = {}
    for path in source.rglob("*"):
        if not path.is_file() or not included(path, source):
            continue
        relative = path.relative_to(source)
        target = release / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(path, target)
        files[relative.as_posix()] = sha256(target)
    for relative in set(previous.get("files", {})) - set(files):
        candidate = release / relative
        if candidate.exists() and not (set(Path(relative).parts) & PROTECTED_RELEASE_PARTS):
            candidate.unlink()
    for name in STALE_CODE_DIRECTORIES:
        candidate = release / name
        if candidate.is_dir():
            shutil.rmtree(candidate)
    mismatches = []
    for relative, expected in files.items():
        if sha256(release / relative) != expected:
            mismatches.append(relative)
    manifest = {"format": 1, "source": str(source), "files": files, "mismatches": mismatches}
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    if mismatches:
        raise SystemExit("Release hash mismatch: " + ", ".join(mismatches))
    print(f"synced={len(files)} mismatches=0")


if __name__ == "__main__":
    main()
