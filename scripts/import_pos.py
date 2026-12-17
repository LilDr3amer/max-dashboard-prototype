"""Read the POS summary sheet into local JSON; never commit the source or output."""
import argparse
import json
import re
from datetime import date, datetime
from pathlib import Path
from openpyxl import load_workbook

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "data/incoming/pos/1. ПОС.xlsx"
OUTPUT = ROOT / "frontend/data/pos.json"
MONTHS = dict(zip(
    "января февраля марта апреля мая июня июля августа сентября октября ноября декабря".split(),
    range(1, 13),
))
HEADERS = {
    "organization": "образовательная организация",
    "id": "№ обращения",
    "submitted": "дата подачи",
    "deadline": "срок ответа",
    "category": "категория",
    "status": "статус",
    "informed": "исполнитель проинформирован",
    "approved": "согласование с уо",
    "correctness": "корректность ответа",
    "notes": "примечания",
}

# Only identity and submission date are required. Other columns may be omitted.
REQUIRED = {"id", "organization", "submitted"}
CATEGORY_ALIASES = ("категория", "подкатегория")
OPTIONAL_DEFAULTS = {
    "deadline": None, "category": "", "categoryLabel": "Категория / подкатегория",
    "status": "", "correctness": "", "notes": "",
    "informed": None, "approved": None, "informedText": "",
    "approvedText": "", "hasRemarks": None,
}


def clean(value):
    return str(value).strip() if value is not None else ""


def key(value):
    return " ".join(clean(value).lower().replace("ё", "е").split())


def parse_date(value, optional=False):
    if not clean(value):
        if optional:
            return None
        raise ValueError("Отсутствует дата подачи")
    if isinstance(value, datetime):
        return value.date().isoformat()
    if isinstance(value, date):
        return value.isoformat()
    text = key(value)
    try:
        return date.fromisoformat(text).isoformat()
    except ValueError:
        pass
    match = re.fullmatch(r"(\d{1,2})[./](\d{1,2})[./](\d{4})", text)
    if match:
        d, m, y = map(int, match.groups())
        return date(y, m, d).isoformat()
    match = re.fullmatch(r"(\d{1,2})\s+([а-я]+)\s+(\d{4})(?:\s*г\.?)?", text)
    if match and match[2] in MONTHS:
        return date(int(match[3]), MONTHS[match[2]], int(match[1])).isoformat()
    raise ValueError(f"Неизвестный формат даты: {value!r}")


def appeal_id(value):
    if isinstance(value, bool):
        raise ValueError("Некорректный номер обращения")
    if isinstance(value, float) and value.is_integer():
        value = int(value)
    text = clean(value)
    if not re.fullmatch(r"\d+", text):
        raise ValueError(f"Некорректный номер обращения: {value!r}")
    return text


def yes_no(value):
    text = key(value)
    return True if text == "да" else False if text == "нет" else None


def correctness_flag(value):
    text = key(value)
    if text in ("", "-", "—", "нет данных", "не проверено"):
        return None
    if text in ("корректно", "без замечаний", "замечаний нет", "нет замечаний"):
        return False
    return True


def read_book(path):
    book = load_workbook(path, data_only=True)
    try:
        sheet = book["Свод"]
        columns = {}
        category_label = 'Категория'
        for cell in sheet[1]:
            title = key(cell.value)
            for name, prefix in HEADERS.items():
                aliases = CATEGORY_ALIASES if name == "category" else (prefix,)
                if any(title == alias or title.startswith(alias + " (") for alias in aliases):
                    if name == "category":
                        category_label = "Подкатегория" if title.startswith("подкатегория") else "Категория"
                    if name in columns:
                        raise ValueError(f"Повтор заголовка: {prefix}")
                    columns[name] = cell.column
        missing = REQUIRED - columns.keys()
        if missing:
            raise ValueError("Нет обязательных столбцов: " + ", ".join(HEADERS[k] for k in sorted(missing)))
        records = {}
        for row in range(2, sheet.max_row + 1):
            values = {name: sheet.cell(row, col).value for name, col in columns.items()}
            if not any(clean(v) for v in values.values()):
                continue  # numbered placeholder rows have no relevant data
            try:
                ident = appeal_id(values["id"])
                organization = clean(values["organization"])
                if not organization:
                    raise ValueError("Отсутствует образовательная организация")
                if ident in records:
                    raise ValueError(f"Повтор номера обращения {ident}")
                submitted = parse_date(values["submitted"])
                record = dict(id=ident, organization=organization, submitted=submitted)
                if "deadline" in values:
                    deadline = parse_date(values["deadline"], optional=True)
                    if deadline and deadline < submitted:
                        raise ValueError("Срок ответа раньше даты подачи")
                    record["deadline"] = deadline
                for name in ("category", "status", "correctness", "notes"):
                    if name in values:
                        record[name] = clean(values[name])
                if "category" in values:
                    record["categoryLabel"] = category_label
                for name in ("informed", "approved"):
                    if name in values:
                        record[name] = yes_no(values[name])
                        record[name + "Text"] = clean(values[name])
                if "correctness" in values:
                    record["hasRemarks"] = correctness_flag(values["correctness"])
                records[ident] = record
            except ValueError as exc:
                raise ValueError(f"Лист Свод, строка {row}: {exc}") from exc
        if not records:
            raise ValueError("Лист Свод не содержит обращений")
        return records
    finally:
        book.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", nargs="?", type=Path, default=SOURCE)
    parser.add_argument("--output", type=Path, default=OUTPUT)
    args = parser.parse_args()
    incoming = read_book(args.source)
    previous = json.loads(args.output.read_text(encoding="utf-8"))["appeals"] if args.output.exists() else []
    merged = {record["id"]: record for record in previous}
    for ident, record in incoming.items():
        # An omitted column is not an explicit correction; an empty cell is.
        prior = merged.get(ident, {})
        merged[ident] = {**OPTIONAL_DEFAULTS, **prior, **record}
        if merged[ident]["deadline"] and merged[ident]["deadline"] < merged[ident]["submitted"]:
            raise ValueError(f"Обращение {ident}: срок ответа раньше даты подачи. Уточните срок в новой выгрузке.")
    records = sorted(merged.values(), key=lambda r: (r["submitted"], r["id"]))
    output = {"appeals": records}
    args.output.parent.mkdir(parents=True, exist_ok=True)
    tmp = args.output.with_suffix(".tmp")
    tmp.write_text(json.dumps(output, ensure_ascii=False, indent=2, allow_nan=False), encoding="utf-8")
    tmp.replace(args.output)
    print(f"Импорт завершён: {len(records)} обращений, обработано в выгрузке: {len(incoming)}.")


if __name__ == "__main__":
    main()
