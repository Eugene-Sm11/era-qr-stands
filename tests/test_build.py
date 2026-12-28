"""Integration tests for the actual Python scripts on disposable pilot catalogs."""
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest


class BuildTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.public = self.root / 'public'
        self.dist = self.root / 'dist'
        for name in ('check_catalog.py', 'build_site.py'):
            shutil.copyfile(name, self.root / name)
        (self.public / 'data').mkdir(parents=True)
        for name in ('index.html', 'app.js', 'styles.css', 'data/deployment.json'):
            (self.public / name).write_text('test', encoding='utf-8')
        self.image = self.public / 'assets/products/one.jpg'
        self.image.parent.mkdir(parents=True)
        self.image.write_bytes(b'fixture')
        self.record = {
            'id': 'B0061430', 'status': 'ready',
            'media': {'gallery': ['assets/products/one.jpg']},
        }
        self.stands = {k: {'uniqueCount': 1, 'uniqueProductIds': ['B0061430']}
                       for k in ('small', 'medium', 'large')}
        self.catalog = {
            'defaultStand': 'small', 'publicStatuses': ['ready'],
            'products': [self.record], 'stands': self.stands,
        }

    def build(self, error=None):
        (self.public / 'data/catalog.json').write_text(json.dumps(self.catalog), encoding='utf-8')
        proc = subprocess.run([sys.executable, '-B', '-X', 'utf8', 'build_site.py'],
                              cwd=self.root, capture_output=True, encoding='utf-8')
        if error is None:
            self.assertEqual(proc.returncode, 0, proc.stderr)
        else:
            self.assertNotEqual(proc.returncode, 0, proc.stdout)
            self.assertIn(error, proc.stderr)

    def test_only_referenced_files(self):
        (self.public / 'assets/unused.png').write_bytes(b'not in catalog')
        self.build()
        self.assertEqual({f.relative_to(self.dist).as_posix() for f in self.dist.rglob('*') if f.is_file()},
                         {'app.js', 'styles.css', 'index.html', 'data/catalog.json',
                          'data/deployment.json', 'assets/products/one.jpg'})
        self.assertEqual((self.dist / 'assets/products/one.jpg').read_bytes(), self.image.read_bytes())

    def split(self):
        for part in ("products", "stands", "attributes", "groups", "reviews"):
            data = self.catalog.pop(part, [])
            (self.public / f"data/{part}.json").write_text(json.dumps(data), encoding="utf-8")
        self.catalog["layout"] = "stands-v3"

    def test_split_catalog_keeps_review_media_and_excludes_editor(self):
        self.catalog["reviews"] = {"B0061430": [{"src": "assets/clip.mp4"}]}
        (self.public / "assets/clip.mp4").write_bytes(b"fixture")
        (self.public / "admin.html").write_text("admin")
        (self.public / "project.json").write_text("{}")
        self.split()
        self.build()
        self.assertTrue((self.dist / "assets/clip.mp4").is_file())
        self.assertEqual(len(list((self.dist / "data").glob("*.json"))), 7)
        self.assertFalse((self.dist / "admin.html").exists())
        self.assertFalse((self.dist / "project.json").exists())

    def test_reviews_id_mismatch(self):
        self.catalog["reviews"] = {"wrong": []}
        self.split()
        self.build("Проверьте соответствие ID")

    def test_duplicate_product(self):
        self.catalog['products'].append(self.record.copy())
        self.build('Повторяется идентификатор')

    def test_duplicate_on_stand(self):
        self.stands['medium'].update(uniqueProductIds=['B0061430'] * 2, uniqueCount=2)
        self.build('medium — проверьте количество моделей и дубли')

    def test_missing_stand(self):
        del self.stands['large']
        self.build('Отсутствует стенд large')

    def test_count_mismatch(self):
        self.stands['small']['uniqueCount'] = 2
        self.build('small — проверьте количество')

    def test_unknown_product(self):
        self.stands['large']['uniqueProductIds'] = ['no-such-product']
        self.build('large — нет карточки no-such-product')

    def test_unpublished_product(self):
        self.record['status'] = 'draft'
        self.build('скрытая модель B0061430')

    def test_printed_link_protected(self):
        self.stands['small'].update(uniqueProductIds=[], uniqueCount=0)
        self.build('Ссылка на Б0061430')

    def test_zero_byte_file(self):
        self.image.write_bytes(b'')
        self.build('Проверьте файл assets/products/one.jpg')

    def test_missing_video_preserves_last_good_build(self):
        self.build()
        target = self.dist / 'data/catalog.json'
        old = target.read_bytes()
        self.record['reviews'] = [{'kind': 'video', 'src': 'assets/reviews/missing.mp4'}]
        self.build('Проверьте файл assets/reviews/missing.mp4')
        self.assertEqual(target.read_bytes(), old)


if __name__ == '__main__':
    unittest.main(verbosity=2)
