"""Build only the files needed by the static catalog. Requires Python 3.9+."""
import shutil
import tempfile
from pathlib import Path

from check_catalog import files, root


def build():
    output = root.parent / "dist"
    pages = {"index.html", "styles.css", "app.js", "data/catalog.json", "data/deployment.json"}
    with tempfile.TemporaryDirectory(dir=root.parent) as stage:
        tree = Path(stage) / "dist"
        for name in sorted(pages | files):
            source = root / name
            if (not source.resolve().is_relative_to(root) or source.is_symlink()
                    or source.resolve() != source or ".." in Path(name).parts):
                raise SystemExit(f"Недопустимый путь {name}")
            target = tree / name
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source, target)
        if output.is_symlink():
            raise SystemExit("Папка dist не должна быть символической ссылкой.")
        if output.exists():
            shutil.rmtree(output)
        tree.rename(output)
    print(f"В dist собрано файлов — {len(files | pages)}.")


if __name__ == "__main__":
    build()
