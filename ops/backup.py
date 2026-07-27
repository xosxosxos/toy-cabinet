import argparse
import os
from pathlib import Path

from cabinet_core import create_backup


def main():
    parser = argparse.ArgumentParser(description="Create a verified Toy Cabinet backup.")
    parser.add_argument("--label", default="manual")
    args = parser.parse_args()
    root = Path(os.environ.get("TOY_DATA_DIR", Path(__file__).resolve().parents[1] / "data"))
    result = create_backup(
        os.environ.get("TOY_DB_PATH", root / "toy_cabinet.sqlite"),
        os.environ.get("TOY_IMAGE_DIR", root / "images"),
        os.environ.get("TOY_BACKUP_DIR", root / "backups"),
        label=args.label,
        app_version=os.environ.get("TOY_APP_VERSION", "unknown"),
    )
    print(result["name"])


if __name__ == "__main__":
    main()
