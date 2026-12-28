"""Check the stand catalog and all local media references. Python 3.9+."""
import json
from pathlib import Path

root = Path(__file__).resolve().parent / "public"
catalog = json.loads((root / "data/catalog.json").read_text(encoding="utf-8"))
# В старой выгрузке все данные находятся в одном файле. Для новой версии
# собираем тот же объект в памяти, чтобы проверить связи и файлы отзывов.
data_files = {"data/catalog.json", "data/deployment.json"}
if catalog.get("layout") == "stands-v3":
    for part in ("products", "stands", "attributes", "groups", "reviews"):
        name = f"data/{part}.json"
        data_files.add(name)
        catalog[part] = json.loads((root / name).read_text(encoding="utf-8"))
    reviews = catalog.pop("reviews")
    product_ids = {item["id"] for item in catalog["products"]}
    if reviews.keys() != product_ids:
        raise SystemExit("Проверьте соответствие ID в products.json и reviews.json")
    for item in catalog["products"]:
        item["reviews"] = reviews[item["id"]]
products = catalog["products"]
by_id = {item["id"]: item for item in products}
errors = []
if len(by_id) != len(products):
    errors.append("Повторяется идентификатор товара")
stands = catalog["stands"]
for stand in {"small", "medium", "large", catalog["defaultStand"]} - set(stands):
    errors.append(f"Отсутствует стенд {stand}")
for name, stand in stands.items():
    ids = stand["uniqueProductIds"]
    if len(set(ids)) != len(ids) or len(ids) != stand["uniqueCount"]:
        errors.append(f"{name} — проверьте количество моделей и дубли")
    for key in ids:
        if key not in by_id:
            errors.append(f"{name} — нет карточки {key}")
        elif by_id[key]["status"] not in catalog["publicStatuses"]:
            errors.append(f"{name} — скрытая модель {key}")
    print(f"{name} — {len(ids)}")
if "B0061430" not in stands.get("small", {}).get("uniqueProductIds", []):
    errors.append("Ссылка на Б0061430 больше не открывает карточку на малом стенде")


def assets(value):
    if isinstance(value, dict):
        for child in value.values():
            yield from assets(child)
    elif isinstance(value, list):
        for child in value:
            yield from assets(child)
    elif isinstance(value, str) and value.startswith("assets/"):
        yield value


files = set(assets(catalog))
for path in sorted(files):
    target = (root / path).resolve()
    if not target.is_relative_to(root / "assets") or not target.is_file() or not target.stat().st_size:
        errors.append(f"Проверьте файл {path}")
if errors:
    raise SystemExit("\n".join(errors))
print(f"Проверено товаров — {len(products)}, медиафайлов — {len(files)}.")
