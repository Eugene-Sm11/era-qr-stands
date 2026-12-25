"""One-time transfer of the owner's published static media into this repository."""
import hashlib
import json
import re
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import urlopen
from urllib.error import HTTPError, URLError
from zipfile import ZipFile

source = "https://era-qr-stands.plumpeel512.chatgpt.site/"
archive = Path(__file__).with_name("catalog-source.zip")
if hashlib.sha256(archive.read_bytes()).hexdigest() != "425896a2860593eb72a3f52d4e3d3da311d8d9772e56aa79779918254227c2fa":
    raise ValueError("Unexpected source archive")
with ZipFile(archive) as z:
    media = json.loads(z.read("asset-checksums.json"))
    for name in z.namelist():
        if name != "asset-checksums.json":
            z.extract(name)


def copy_media(entry):
    name, expected = entry
    if not re.fullmatch(r"assets/(?:[A-Za-z0-9._-]+/)*[A-Za-z0-9._-]+\.(jpg|webp|mp3|mp4)",name) or ".." in name:
        raise ValueError(name)
    for attempt in range(4):
        try:
            with urlopen(source + name, timeout=60) as response:
                data = response.read(26*1024*1024)
            if hashlib.sha256(data).hexdigest() != expected:
                raise ValueError(f"Media mismatch: {name}")
            target = Path("public") / name
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data)
            return
        except (URLError, TimeoutError, ConnectionError) as error:
            if attempt == 3 or (isinstance(error, HTTPError) and error.code not in {429,500,502,503,504}):
                raise
            time.sleep(3*(attempt+1))


with ThreadPoolExecutor(max_workers=4) as pool:
    for count, _ in enumerate(pool.map(copy_media, media.items()), 1):
        if count % 25 == 0 or count == len(media):
            print(f"Verified {count}/{len(media)}", flush=True)
