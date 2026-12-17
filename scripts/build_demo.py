"""Package the local dashboard and the three current JSON files for internal review."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import json
import sys
from tempfile import NamedTemporaryFile

ROOT = Path(__file__).resolve().parents[1]
FILES = (
    "start_dashboard.bat", "launch_dashboard.py",
    "frontend/index.html",
    "frontend/pages/max.html", "frontend/pages/ub-cok.html", "frontend/pages/pos.html",
    "frontend/css/main.css", "frontend/css/navigation.css", "frontend/css/service-layout.css",
    "frontend/css/home.css", "frontend/css/max.css", "frontend/css/ub-cok.css", "frontend/css/pos.css",
    "frontend/js/modules/home.js", "frontend/js/modules/max.js",
    "frontend/js/modules/ub-cok.js", "frontend/js/modules/pos.js",
    "frontend/data/max.json", "frontend/data/ub-cok.json", "frontend/data/pos.json",
    "docs/demo-readme.txt",
)


def build_demo(root):
    absent = [name for name in FILES if not (root / name).is_file()]
    if absent:
        raise ValueError("Missing files: " + ", ".join(absent))
    for filename, fields in (
        ("max.json", ("schools", "periods")),
        ("ub-cok.json", ("periods",)),
        ("pos.json", ("appeals",)),
    ):
        with (root / "frontend/data" / filename).open(encoding="utf-8") as stream:
            data = json.load(stream)
        if not isinstance(data, dict) or any(not isinstance(data.get(key), list) or not data[key] for key in fields):
            raise ValueError(f"Empty or invalid dataset: {filename}")
    output = root / "demo" / "IMC-statistics-demo.zip"
    output.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=output.parent, suffix=".tmp", delete=False) as tmp:
        temporary = Path(tmp.name)
    try:
        with ZipFile(temporary, "w", compression=ZIP_DEFLATED) as archive:
            for name in FILES:
                archive.write(root / name, "README.txt" if name == "docs/demo-readme.txt" else name)
        temporary.replace(output)
    finally:
        temporary.unlink(missing_ok=True)
    return output


if __name__ == "__main__":
    try:
        output = build_demo(ROOT)
    except (OSError, ValueError) as exc:
        print(f"Demo build failed: {exc}", file=sys.stderr)
        raise SystemExit(1)
    print(f"Demo archive: {output}")
    print("Contains current local JSON. Share only via an approved internal channel.")
