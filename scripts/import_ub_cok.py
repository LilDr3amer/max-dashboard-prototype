"""Import the UB COK workbook into local JSON. Excel and JSON remain untracked."""
import argparse
import json
import re
from datetime import date
from pathlib import Path
from openpyxl import load_workbook

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "data/incoming/ub_cok/Мониторинг УБ ЦОК.xlsx"
OUTPUT = ROOT / "frontend/data/ub-cok.json"
TARGET_PERCENT = 15
MIN_PERCENT = 12


def school_name(value):
    return re.sub(r"№\s*", "№ ", " ".join(str(value).split()))


def integer(cell, allow_empty=False):
    value = cell.value
    if value is None and allow_empty:
        return None
    if isinstance(value, bool) or not isinstance(value, (int, float)) or value < 0 or int(value) != value:
        raise ValueError(f"Некорректное число: {cell.parent.title}!{cell.coordinate}: {value!r}")
    return int(value)


def period_bounds(label, year, previous_start=None):
    match = re.fullmatch(r"\s*(\d{1,2})\.(\d{1,2})(?:\.(\d{4}))?\s*[-–—]\s*(\d{1,2})\.(\d{1,2})(?:\.(\d{4}))?\s*", label)
    if not match:
        raise ValueError(f"Неизвестный формат периода: {label}")
    sd, sm, sy, ed, em, ey = match.groups()
    start_year = int(sy) if sy else (int(ey) - (int(sm) > int(em)) if ey else year)
    start = date(start_year, int(sm), int(sd))
    if previous_start and start < previous_start:
        if not sy and not ey and previous_start.month == 12 and int(sm) == 1:
            start = date(start_year + 1, int(sm), int(sd))
        else:
            raise ValueError(f"Нарушен порядок отчётных периодов: {label}. Укажите даты в хронологическом порядке.")
    end = date(int(ey) if ey else start.year + (int(em) < int(sm)), int(em), int(ed))
    if (end - start).days != 6:
        raise ValueError(f"Ожидался недельный период: {label}")
    return start, end


def read_book(path, year):
    book = load_workbook(path, data_only=True)
    try:
        indicators, monitor = book["Показатели"], book["Мониторинг"]
        if "уникальных пользователей" not in str(indicators["E1"].value).lower():
            raise ValueError("Изменился формат листа Показатели")
        schools = {}
        for row in indicators.iter_rows(min_row=2, max_col=6):
            if not isinstance(row[0].value, (int, float)):
                continue
            name = school_name(row[1].value)
            teachers, students, target = map(integer, row[2:5])
            total = teachers + students
            if target != (total * TARGET_PERCENT + 99) // 100:
                raise ValueError(f"Целевое значение не соответствует 15%: {name}")
            if name in schools:
                raise ValueError(f"Повтор учреждения: {name}")
            schools[name] = dict(teachers=teachers, students=students, total=total,
                                 target=target, minimum=(target * 80 + 99) // 100)
        if not schools:
            raise ValueError("Нет учреждений в листе Показатели")
        monitor_rows = {}
        total_row = None
        for row in monitor.iter_rows(min_row=2, max_col=2):
            if isinstance(row[0].value, (int, float)):
                name = school_name(row[1].value)
                if name in monitor_rows:
                    raise ValueError(f"Повтор учреждения: {name}")
                monitor_rows[name] = row[0].row
            elif str(row[0].value).strip().lower().startswith("итого"):
                total_row = row[0].row
        if set(schools) != set(monitor_rows):
            raise ValueError("Списки учреждений на двух листах различаются")
        if total_row is None:
            raise ValueError("Нет строки Итого в листе Мониторинг")
        population = sum(s["total"] for s in schools.values())
        if not population:
            raise ValueError("Общая численность равна нулю")
        periods, previous_start = [], None
        for col in range(3, monitor.max_column + 1):
            header = monitor.cell(1, col).value
            if header is None:
                continue
            start, end = period_bounds(str(header), previous_start.year if previous_start else year, previous_start)
            previous_start = start
            values = {name: integer(monitor.cell(row, col), allow_empty=True) for name, row in monitor_rows.items()}
            if all(v is None for v in values.values()):
                continue
            count = sum(v for v in values.values() if v is not None)
            complete = all(v is not None for v in values.values())
            rate = count / population * 100
            source_rate = monitor.cell(total_row, col).value
            if source_rate is not None and (not isinstance(source_rate, (int, float)) or abs(source_rate - rate) > 0.011):
                print(f"Внимание: итог Excel отличается от расчёта за {header}: {source_rate} / {rate:.4f}")
            if any(v is not None and v > schools[n]["total"] for n, v in values.items()):
                print(f"Внимание: количество пользователей превышает численность за {header}")
            periods.append(dict(startDate=start.isoformat(), endDate=end.isoformat(),
                                schools=schools, values=values, actual=count,
                                rate=rate, complete=complete))
        if not periods:
            raise ValueError("Нет заполненных отчётных периодов")
        if len({(p["startDate"], p["endDate"]) for p in periods}) != len(periods):
            raise ValueError("Повтор отчётного периода")
        return periods
    finally:
        book.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", nargs="?", type=Path, default=SOURCE)
    parser.add_argument("--year", type=int, default=2026, help="Год начала первого периода без года")
    parser.add_argument("--output", type=Path, default=OUTPUT)
    args = parser.parse_args()
    incoming = read_book(args.source, args.year)
    previous = json.loads(args.output.read_text(encoding="utf-8"))["periods"] if args.output.exists() else []
    merged = {(p["startDate"], p["endDate"]): p for p in previous}
    for p in incoming:
        merged[p["startDate"], p["endDate"]] = p
    periods = sorted(merged.values(), key=lambda p: (p["endDate"], p["startDate"]))
    result = dict(targetPercent=TARGET_PERCENT, minimumPercent=MIN_PERCENT, periods=periods)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    temp = args.output.with_suffix(".tmp")
    temp.write_text(json.dumps(result, ensure_ascii=False, indent=2, allow_nan=False), encoding="utf-8")
    temp.replace(args.output)
    print(f"Импорт завершён: {len(periods[-1]['schools'])} учреждений, {len(periods)} периодов.")


if __name__ == "__main__":
    main()
