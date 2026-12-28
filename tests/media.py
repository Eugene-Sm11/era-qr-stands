"""Optional check of the actual assets. Requires Pillow and FFmpeg on PATH."""
from pathlib import Path
from collections import Counter
import json
import subprocess
from concurrent.futures import ThreadPoolExecutor
from PIL import Image


ROOT = Path("public")
data = json.loads((ROOT / "data/catalog.json").read_text(encoding="utf-8"))
data["products"]=json.loads((ROOT / "data/products.json").read_text(encoding="utf-8"))
durations = {
    x["media"]["audio"]["src"]: x["media"]["audio"].get("durationSec")
    for x in data["products"] if x.get("media", {}).get("audio", {}).get("src")
}


def check(path):
    if path.suffix.lower() in {".jpg", ".jpeg", ".png", ".webp"}:
        with Image.open(path) as image:
            image.load()
        return "image", None
    if path.suffix.lower() not in {".mp3", ".mp4"}:
        return "other", None
    meta = json.loads(subprocess.check_output([
        "ffprobe", "-v", "error", "-show_entries",
        "stream=codec_type,codec_name:format=duration", "-of", "json", str(path)
    ]))
    stream = "video" if path.suffix.lower() == ".mp4" else "audio"
    duration = float(meta["format"]["duration"])
    if duration <= 0 or not any(st["codec_type"] == stream for st in meta["streams"]):
        raise ValueError(f"{path}: нет потока {stream} или длительности")
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-xerror", "-threads", "2",
                    "-i", str(path), "-map", "0:v?", "-map", "0:a?", "-f", "null", "-"],
                   check=True)
    ref = durations.get(path.relative_to(ROOT).as_posix())
    warning = None
    if ref is not None and abs(duration - ref) > 1:
        warning = f"{path}: каталог {ref} с, файл {duration:.2f} с"
    return stream, warning


if __name__ == "__main__":
    paths = sorted(p for p in (ROOT / "assets").rglob("*") if p.is_file())
    with ThreadPoolExecutor(max_workers=3) as pool:
        results = list(pool.map(check, paths))
    print("Decoded:", dict(Counter(kind for kind, _ in results)))
    for _, note in results:
        if note:
            print("WARNING", note)
