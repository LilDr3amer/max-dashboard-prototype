from pathlib import Path
from datetime import date
import argparse
import json
import re
from openpyxl import load_workbook

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "data/incoming/max/5. Рейтинг_MAX_школы.xlsx"
OUTPUT = ROOT / "frontend/data/max.json"

def bounds(label):
    m = re.fullmatch(r"(\d{2})\.(\d{2})(?:\.(\d{4}))?-(\d{2})\.(\d{2})\.(\d{4})", label.strip())
    if not m:
        raise ValueError(f"Unknown period: {label}")
    d, mo, y, d2, mo2, y2 = m.groups()
    end = date(int(y2), int(mo2), int(d2))
    start = date(int(y) if y else end.year - (int(mo) > end.month), int(mo), int(d))
    if start > end:
        raise ValueError(label)
    return start.isoformat(), end.isoformat()

def name_key(name):
    return re.sub(r"(?<=[А-Я]),(?=[А-Я])|(?<=[А-Я]),(?=\s|[А-Я])", ".", " ".join(name.split())).replace("им,", "им.")

def percentage(cell):
    v = cell.value
    if v is None or v == "":
        return None
    if isinstance(v, str):
        v = float(v.replace("%", "").replace(",", ".").strip())
    elif isinstance(v, (int, float)) and not isinstance(v, bool):
        v = float(v) * (100 if "%" in cell.number_format else 1)
    else:
        raise ValueError(f"Invalid value: {cell.coordinate}")
    if not 0 <= v <= 100:
        raise ValueError(f"Out of range: {cell.coordinate}")
    return round(v, 8)

def read_book(path):
    book = load_workbook(path, data_only=True)
    periods = []
    try:
        for sheet in book:
            start, end = bounds(sheet.title)
            p = dict(period=sheet.title.strip(), startDate=start, endDate=end, teachers={}, students={})
            for row in sheet.iter_rows(min_row=3, max_col=5):
                for key, n, v in (("teachers", row[0], row[1]), ("students", row[3], row[4])):
                    if n.value is None:
                        continue
                    name = name_key(str(n.value))
                    if name in p[key]:
                        raise ValueError(f"Duplicate organization: {sheet.title}: {name}")
                    p[key][name] = percentage(v)
            if not p["teachers"] or not p["students"]:
                raise ValueError(f"Empty report: {sheet.title}")
            periods.append(p)
    finally:
        book.close()
    return periods

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("source", nargs="?", type=Path, default=SOURCE)
    args = parser.parse_args()
    incoming = read_book(args.source)
    previous = json.loads(OUTPUT.read_text(encoding="utf-8"))["periods"] if OUTPUT.exists() else []
    merged = {(p["startDate"], p["endDate"]): p for p in previous}
    for p in incoming:
        key = (p["startDate"], p["endDate"])
        old = merged.get(key, {})
        for metric in ("teachers", "students"):
            p[metric] = {**old.get(metric, {}), **p[metric]}
        merged[key] = p
    periods = sorted(merged.values(), key=lambda p: (p["endDate"], p["startDate"]))
    schools = sorted({n for p in periods for metric in ("teachers", "students") for n in p[metric]}, key=str.casefold)
    result = dict(schools=schools, periods=periods, latestPeriod=periods[-1]["period"])
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    tmp = OUTPUT.with_suffix(".tmp")
    tmp.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(OUTPUT)
    print(f"Imported: {len(schools)} organizations, {len(periods)} periods")

if __name__ == "__main__":
    main()
