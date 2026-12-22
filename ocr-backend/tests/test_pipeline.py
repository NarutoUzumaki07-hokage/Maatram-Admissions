import hashlib
import io
import os
import tempfile
import unittest
import uuid
from pathlib import Path
from unittest.mock import Mock, patch

import psycopg2
from PIL import Image

from services import fetcher
from services.importer import HEADERS, import_sheet, read_sheet


class SheetReader(unittest.TestCase):
    def test_ranges(self):
        session = Mock()
        session.get.return_value.json.return_value = {"values": [["sample"]]}
        for cells in ("A1", "A:BI"):
            self.assertEqual(read_sheet(session, "sheet", "Class Data", cells), [["sample"]])
            self.assertTrue(session.get.call_args.args[0].endswith(
                "%27Class%20Data%27%21" + cells.replace(":", "%3A")))



def submission(name):
    values = [""] * 59
    values[:6] = ["12/14/2026 10:00:00", name, "01/01/2008", "1234 5678 9012",
                  "9000000000", "test@example.org"]
    values[17:20] = ["10,000", "No", "0"]
    values[25:27] = ["600001", "Yes"]
    values[28:40] = ["School", "Board", "2024", "010", *["80"]*5, "400", "500", "80"]
    values[40:54] = ["School", "Board", "2026", "012", "Science", *["90"]*6, "540", "600", "90"]
    values[55] = "https://drive.google.com/open?id=certificate_" + name
    return values


@unittest.skipUnless(os.getenv("TEST_DATABASE_URL"), "Provide a disposable PostgreSQL test database")
class Pipeline(unittest.TestCase):
    def test_header_order(self):
        sheets = Mock()
        sheets.get.return_value.json.return_value = {"values": [HEADERS[::-1]]}
        with self.assertRaises(ValueError):
            import_sheet(Mock(), sheets, "sheet", "tab")

    @patch.dict(os.environ, SHEET_DATE_ORDER="MDY")
    def test_isolation(self):
        db = psycopg2.connect(os.environ["TEST_DATABASE_URL"])
        self.addCleanup(db.close)
        schema = "test_" + uuid.uuid4().hex
        cur = db.cursor()
        cur.execute(f"CREATE SCHEMA {schema}")
        cur.execute(f"SET search_path TO {schema}")
        root = Path(__file__).resolve().parents[1]
        cur.execute((root.parent / "system-design/schema.sql").read_text(encoding="utf-8-sig"))
        cur.execute((root / "database/setup.sql").read_text())
        # Force a late failure after the parent and both grade records have been inserted.
        cur.execute("ALTER TABLE documents ADD CHECK (drive_file_id <> 'certificate_Bad')")
        db.commit()
        sheets = Mock()
        sheets.get.return_value.json.return_value = {"values": [HEADERS, submission("One"),
                                                              submission("Bad"), submission("Two")]}
        for _ in range(2):
            self.assertEqual(import_sheet(db, sheets, "sheet", "tab"), 1)
        cur.execute("SELECT full_name,aadhaar_last4 FROM applications ORDER BY id")
        self.assertEqual(cur.fetchall(), [("One", "9012"), ("Two", "9012")])
        cur.execute("SELECT count(*) FROM subject_marks")
        self.assertEqual(cur.fetchone()[0], 22)
        cur.execute("SELECT count(*) FROM checks")
        self.assertEqual(cur.fetchone()[0], 6)
        cur.execute("SELECT application_id,id FROM jobs ORDER BY id")
        (a, j), (b, k) = cur.fetchall()
        db.commit()
        with self.assertRaises(psycopg2.IntegrityError), db:
            cur.execute("""INSERT INTO checks(application_id,job_id,field_path,result,severity)
                VALUES (%s,%s,'field','invalid','high')""", (a, k))

        def drive(url, params, **kwargs):
            response = Mock()
            if url.endswith("certificate_Two"):
                response.status_code = 404
                response.raise_for_status.side_effect = fetcher.requests.HTTPError(response=response)
                return response
            self.assertTrue(url.endswith("certificate_One"))
            response.json.return_value = dict(size=len(image), md5Checksum=hashlib.md5(image).hexdigest(),
                                              headRevisionId="rev1")
            if "alt" in params:
                response = unittest.mock.MagicMock()
                response.__enter__.return_value.iter_content.return_value = [image]
            return response

        buffer = io.BytesIO()
        Image.new("RGB", (8, 8)).save(buffer, "PNG")
        image = buffer.getvalue()
        session = Mock()
        session.get.side_effect = drive
        with tempfile.TemporaryDirectory() as folder, patch.object(fetcher, "ROOT", Path(folder)), patch.dict(os.environ):
            self.assertTrue(fetcher.fetch_one(db, session))
            self.assertTrue(fetcher.fetch_one(db, session))
            self.assertFalse(fetcher.fetch_one(db, session))
            cur.execute("SELECT application_id,job_id FROM checks WHERE result='drive_404'")
            self.assertEqual(cur.fetchall(), [(b, k)])
            cur.execute("SELECT processing_step,state FROM jobs WHERE id=%s", (j,))
            self.assertEqual(cur.fetchone(), ("ocr", "queued"))
            original = Path(folder) / str(a) / str(j) / "1" / "original"
            self.assertEqual(original.read_bytes(), image)
            os.environ["CLEANUP_ENABLED"] = "1"
            fetcher.cleanup(db)
            self.assertTrue(original.exists())
            cur.execute("UPDATE jobs SET state='done' WHERE id=%s", (j,))
            db.commit()
            fetcher.cleanup(db)
            self.assertTrue(original.exists())
            cur.execute("UPDATE work_files SET cleanup_ready=true WHERE job_id=%s", (j,))
            db.commit()
            os.environ["CLEANUP_ENABLED"] = "0"
            fetcher.cleanup(db)
            self.assertTrue(original.exists())
            os.environ["CLEANUP_ENABLED"] = "1"
            fetcher.cleanup(db)
            self.assertFalse(original.exists())

        sheets.get.return_value.json.return_value = {"values": [
            HEADERS + ["submission_id"], submission("New") + ["stable"],
            submission("Edited") + ["stable"]]}
        self.assertEqual(import_sheet(db, sheets, "sheet", "tab"), 1)
        cur.execute("SELECT count(*) FROM applications")
        self.assertEqual(cur.fetchone()[0], 3)
        db.commit()
        with tempfile.TemporaryDirectory() as folder, patch.object(fetcher, "ROOT", Path(folder)):
            session.get.side_effect = fetcher.requests.Timeout()
            self.assertTrue(fetcher.fetch_one(db, session))
            cur.execute("SELECT state,ready_at>now() FROM jobs WHERE error_code='transfer_failed'")
            self.assertEqual(cur.fetchall(), [("queued", True)])
