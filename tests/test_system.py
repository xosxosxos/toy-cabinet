import importlib
import io
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

from PIL import Image


class ToyCabinetSystemTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory(prefix="toy-cabinet-tests-")
        cls.root = Path(cls.temp.name)
        os.environ.update({
            "TOY_DATA_DIR": str(cls.root),
            "TOY_IMAGE_DIR": str(cls.root / "images"),
            "TOY_THUMB_DIR": str(cls.root / "thumbs"),
            "TOY_DB_PATH": str(cls.root / "test.sqlite"),
            "TOY_BACKUP_DIR": str(cls.root / "backups"),
            "TOY_RECYCLE_DIR": str(cls.root / "recycle"),
            "TOY_IMPORT_DIR": str(cls.root / "imports"),
            "TOY_APP_VERSION": "test",
        })
        sys.modules.pop("app", None)
        cls.module = importlib.import_module("app")

    @classmethod
    def tearDownClass(cls):
        for handler in list(cls.module.app.logger.handlers):
            if getattr(handler, "baseFilename", "").startswith(str(cls.root)):
                cls.module.app.logger.removeHandler(handler)
                handler.close()
        cls.temp.cleanup()

    def setUp(self):
        self.client = self.module.app.test_client()
        self.client.get("/")
        self.csrf = self.client.get_cookie("toy_csrf").value

    def request(self, method, path, **kwargs):
        headers = kwargs.pop("headers", {})
        headers["X-CSRF-Token"] = self.csrf
        return self.client.open(path, method=method, headers=headers, **kwargs)

    @staticmethod
    def image_file(color=(34, 114, 176)):
        stream = io.BytesIO()
        Image.new("RGB", (960, 640), color).save(stream, "JPEG")
        stream.seek(0)
        return stream

    def create_toy(self, name="回归测试模型"):
        response = self.request("POST", "/api/toys", json={
            "name": name, "platform": "PDD", "category": "模型",
            "price_text": "128", "purchased_on": "2026-07-16",
        })
        self.assertEqual(response.status_code, 200, response.data)
        return response.get_json()["toy"]

    def test_health_security_and_csrf(self):
        self.assertEqual(self.client.get("/healthz").status_code, 200)
        self.assertEqual(self.client.get("/readyz").status_code, 200)
        rejected = self.client.post("/api/toys", json={"name": "无令牌"})
        self.assertEqual(rejected.status_code, 403)
        home = self.client.get("/")
        self.assertIn("default-src 'self'", home.headers["Content-Security-Policy"])
        self.assertEqual(home.headers["X-Content-Type-Options"], "nosniff")

    def test_upload_backup_and_maintenance(self):
        toy = self.create_toy("备份回归模型")
        uploaded = self.request(
            "POST", f"/api/upload/{toy['id']}",
            data={"type": "cover", "image": (self.image_file(), "cover.jpg")},
            content_type="multipart/form-data",
        )
        self.assertEqual(uploaded.status_code, 200, uploaded.data)
        maintenance = self.client.get("/api/maintenance").get_json()
        self.assertEqual(maintenance["database"]["integrity"], "ok")
        backup = self.request("POST", "/api/maintenance/backups", json={"label": "test"})
        self.assertEqual(backup.status_code, 200, backup.data)
        name = backup.get_json()["backup"]["name"]
        verified = self.request("POST", f"/api/maintenance/backups/{name}/verify", json={})
        self.assertTrue(verified.get_json()["backup"]["verified"])

    def test_import_preview_and_commit(self):
        payload = {"toys": [{
            "name": "导入回归模型", "platform": "淘宝", "category": "模型",
            "price_text": "88", "purchased_on": "2026-07-01",
        }]}
        preview = self.request(
            "POST", "/api/maintenance/import/preview",
            data={"file": (io.BytesIO(json.dumps(payload, ensure_ascii=False).encode()), "toys.json")},
            content_type="multipart/form-data",
        )
        self.assertEqual(preview.status_code, 200, preview.data)
        token = preview.get_json()["token"]
        committed = self.request("POST", "/api/maintenance/import/commit", json={"token": token})
        self.assertEqual(committed.status_code, 200, committed.data)
        names = [item["name"] for item in self.client.get("/api/bootstrap").get_json()["toys"]]
        self.assertIn("导入回归模型", names)


if __name__ == "__main__":
    unittest.main()
