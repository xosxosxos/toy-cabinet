import datetime as dt
import hashlib
import shutil
from collections import Counter
from pathlib import Path


def _normalized(value):
    return "".join(str(value or "").casefold().split())


def collection_report(conn, image_dir, thumb_dir):
    toys = [dict(row) for row in conn.execute("SELECT * FROM toys ORDER BY name")]
    gallery = [dict(row) for row in conn.execute("SELECT * FROM gallery_images")]
    referenced = {item["cover_image"] for item in toys if item.get("cover_image")}
    referenced.update(item["filename"] for item in gallery if item.get("filename"))
    image_dir = Path(image_dir)
    thumb_dir = Path(thumb_dir)
    image_files = {path.name for path in image_dir.glob("*") if path.is_file()}
    thumb_files = {path.name for path in thumb_dir.glob("*") if path.is_file()}
    names = Counter(_normalized(item["name"]) for item in toys if _normalized(item["name"]))
    duplicate_names = sorted(name for name, count in names.items() if count > 1)
    return {
        "summary": {
            "toys": len(toys),
            "referenced_images": len(referenced),
            "missing_images": len(referenced - image_files),
            "orphan_images": len(image_files - referenced),
            "orphan_thumbs": len(thumb_files - image_files),
            "duplicate_names": len(duplicate_names),
            "missing_cover": sum(not item.get("cover_image") for item in toys),
            "missing_date": sum(not item.get("purchased_on") for item in toys),
            "missing_platform": sum(not item.get("platform") for item in toys),
            "missing_category": sum(not item.get("category") for item in toys),
        },
        "missing_images": sorted(referenced - image_files),
        "orphan_images": sorted(image_files - referenced),
        "orphan_thumbs": sorted(thumb_files - image_files),
        "duplicate_names": duplicate_names,
    }


def move_orphans_to_recycle(conn, image_dir, thumb_dir, recycle_dir):
    report = collection_report(conn, image_dir, thumb_dir)
    stamp = dt.datetime.now().strftime("%Y%m%d-%H%M%S")
    target = Path(recycle_dir) / stamp
    moved = []
    for folder, names in ((Path(image_dir), report["orphan_images"]), (Path(thumb_dir), report["orphan_thumbs"])):
        for name in names:
            source = folder / Path(name).name
            if source.exists():
                destination = target / folder.name / source.name
                destination.parent.mkdir(parents=True, exist_ok=True)
                shutil.move(str(source), destination)
                moved.append({"name": source.name, "sha256": hashlib.sha256(destination.read_bytes()).hexdigest()})
    return {"moved": moved, "recycle": str(target) if moved else ""}
