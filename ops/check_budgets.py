import json
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


def main():
    budgets = json.loads((ROOT / "performance-budget.json").read_text(encoding="utf-8"))
    failures = []
    for relative, limit in budgets.items():
        if relative == "static-assets-total":
            size = sum(path.stat().st_size for path in (ROOT / "static").rglob("*") if path.is_file())
        else:
            size = (ROOT / relative).stat().st_size
        print(f"{relative}: {size}/{limit}")
        if size > limit:
            failures.append(f"{relative} exceeds budget by {size - limit} bytes")
    if failures:
        raise SystemExit("\n".join(failures))


if __name__ == "__main__":
    main()
