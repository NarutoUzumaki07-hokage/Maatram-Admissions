import os
import tempfile
import unittest
import uuid
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from pathlib import Path
from threading import Barrier, Event
from unittest.mock import Mock, patch

import psycopg2
from fastapi.testclient import TestClient
from PIL import Image

from services import fetcher
import main
from database import health
from workers.supervisor import workers
from services.exporter import COLUMNS, export_one
from services.importer import save_row, import_sheet, RESPONSE_HEADERS, RESPONSE_KINDS
from services.ocr import process_one
from services.validation import assess
from tests.test_pipeline import submission


def page(*rows):
    return [([10, n*40, 200, n*40+20], line, 95) for n, line in enumerate(rows)]


class Policy(unittest.TestCase):
    def test_document_and_field_scores(self):
        data = page("Community certificate", "Name: Sample", "Community: ABC")
        expected = {"name": "Sample", "community": "ABC"}
        for score, flag in [(90, False), (89.9, True)]:
            box, text, _ = data[1]
            data[1] = (box, text, score)
            _, checks, _ = assess("community_certificate", expected, [data])
            self.assertEqual(any(c[1] != "match" for c in checks), flag)
        for score, flag in [(80, False), (35, True)]:
            _, checks, lowest = assess("community_certificate", expected, [data, [([0,0,1,1], "page", score)]])
            self.assertEqual(lowest, score)
            self.assertEqual(any(c[0] == "document" for c in checks), flag)

    def test_conflicting_words_and_missing_score(self):
        _, checks, score = assess("marks12", {"maximum": 600, "total": 540},
                                  [page("Higher Secondary", "Total 540 FIVE FOUR ONE"), []])
        self.assertIsNone(score)
        self.assertIn("ocr_conflict", [c[1] for c in checks])
        self.assertIn("unreadable", [c[1] for c in checks])

    def test_database_probe_is_read_only(self):
        with patch.object(health, "connect") as connect:
            health.check_database()
        db = connect.return_value
        db.set_session.assert_called_once_with(readonly=True)
        db.cursor.return_value.__enter__.return_value.execute.assert_called_once_with(health.SQL["schema_probe"])
        db.close.assert_called_once()

    def test_health_reports_disabled_export(self):
        with patch("services.health.workers", return_value=["ocr-0"]), patch(
            "services.health.metrics", return_value=(0,0,None,0,0,None,1,False)
        ), patch.dict(os.environ, HEALTH_TOKEN="a"*32), self.assertLogs("kk360") as logs:
            result = TestClient(main.app).get("/internal/v1/health", headers={"Authorization":"Bearer "+"a"*32})
        self.assertEqual(result.json()["status"], "degraded")
        self.assertIn("export_disabled", logs.output[-1])

    def test_private_endpoint(self):
        with patch.dict(os.environ, HEALTH_TOKEN="a"*32):
            client = TestClient(main.app)
            path = "/internal/v1/health"
            self.assertEqual(client.get(path).status_code, 401)
            self.assertEqual(client.get(path, headers={"Authorization":"Bearer wrong"}).status_code, 403)


@unittest.skipUnless(os.getenv("TEST_DATABASE_URL"), "Provide a disposable PostgreSQL database")
class Workers(unittest.TestCase):
    def setUp(self):
        self.schema = "test_" + uuid.uuid4().hex
        self.db = self.connect()
        self.addCleanup(self.db.close)
        root = Path(__file__).resolve().parents[1]
        with self.db, self.db.cursor() as cur:
            cur.execute("CREATE SCHEMA " + self.schema)
            cur.execute((root.parent / "system-design/schema.sql").read_text(encoding="utf-8-sig"))
            cur.execute((root / "database/setup.sql").read_text(encoding="utf-8-sig"))
        tmp = self.enterContext(tempfile.TemporaryDirectory())
        self.enterContext(patch.object(fetcher, "ROOT", Path(tmp)))
        self.enterContext(patch.dict(os.environ, SHEET_DATE_ORDER="MDY", HEALTH_TOKEN="a"*32,
                                     EXPORT_SPREADSHEET_ID="backup", CLEANUP_ENABLED="1"))

    def connect(self):
        return psycopg2.connect(os.environ["TEST_DATABASE_URL"], options="-c search_path=" + self.schema)

    def seed(self, cur):
        row = submission("Sample")
        row[7] = "ABC"
        row[55:] = ["file_reference_" + str(i) for i in range(4)]
        save_row(cur, "test", row, False, RESPONSE_KINDS)
        cur.execute("UPDATE documents SET availability='available',drive_revision='v1'")
        cur.execute("UPDATE jobs SET processing_step='ocr',attempts=1 RETURNING id,application_id")
        for jid, app in cur.fetchall():
            cur.execute("INSERT INTO work_files(job_id,attempt,host_id) VALUES (%s,1,%s)", (jid, fetcher.HOST))
            folder = fetcher.ROOT / str(app) / str(jid) / "1"
            folder.mkdir(parents=True)
            Image.new("L", (600, 800), jid).save(folder/"original", format="PNG")

    def test_live_layout_and_replay(self):
        row = submission("Sample")
        row[47:51] = ["81","82","83","84"]
        row[51] = "510"
        row[55:] = [f"https://drive.google.com/open?id=uploaded_file_{n}" for n in range(5)]
        session = Mock()
        session.get.return_value.json.return_value = {"values": [RESPONSE_HEADERS, row, row]}
        with patch.dict(os.environ, SHEET_DATE_ORDER="MDY"):
            self.assertEqual(import_sheet(self.db, session, "sheet", "Form Responses 1"), 0)
        with self.db, self.db.cursor() as cur:
            cur.execute("SELECT kind,drive_file_id FROM documents ORDER BY id")
            kinds = ["aadhaar","marks10","marks12","community_certificate","income_certificate"]
            self.assertEqual(cur.fetchall(), [(kind, f"uploaded_file_{n}") for n,kind in enumerate(kinds)])
            cur.execute("SELECT count(*) FROM jobs")
            self.assertEqual(cur.fetchone()[0], 5)
            cur.execute("SELECT subject_slot,reported_mark FROM subject_marks WHERE grade=12")
            self.assertEqual(dict(cur.fetchall()), {"Tamil":90, "English":90, "Mathematics":81,
                                                   "Physics":82, "Chemistry":83, "Computer_Science":84})
        _, checks, _ = assess("income_certificate", {"name":"Sample"}, [page("Income Certificate","Name: Sample")])
        self.assertIn("manual_review", [c[1] for c in checks])

        session.get.return_value.json.return_value = {"values": [RESPONSE_HEADERS, row[:-1]]}
        with patch.dict(os.environ, SHEET_DATE_ORDER="MDY"):
            self.assertEqual(import_sheet(self.db, session, "another-sheet", "Form Responses 1"), 0)
        with self.db, self.db.cursor() as cur:
            cur.execute("SELECT kind FROM documents WHERE application_id=(SELECT max(id) FROM applications) ORDER BY id")
            self.assertEqual([kind for kind, in cur.fetchall()], kinds[:4])

    def test_fetch_and_ocr_overlap_across_applicants(self):
        names = {1: "Alex", 2: "Chris"}
        with self.db, self.db.cursor() as cur:
            for name in names.values():
                row = submission(name)
                row[7] = "ABC"
                save_row(cur, "test", row, False)

        def download(session, file_id, folder):
            index = next(n for n, name in names.items() if file_id == "certificate_" + name)
            Image.new("L", (600, 800), index).save(folder/"original", format="PNG")
            return "revision"

        first = Event()
        both = Barrier(2, timeout=10)

        def read(image, *_):
            first.set()
            both.wait()
            return page("Community certificate", "Name: " + names[int(image[0,0])], "Community: ABC")

        def worker():
            with closing(self.connect()) as db:
                return process_one(db, None)

        with patch.object(fetcher, "download", download), patch("services.recognition.read_page", read), \
                ThreadPoolExecutor(max_workers=2) as pool:
            self.assertTrue(fetcher.fetch_one(self.db, None))
            one = pool.submit(worker)
            self.assertTrue(first.wait(10))
            self.assertTrue(fetcher.fetch_one(self.db, None))
            two = pool.submit(worker)
            self.assertTrue(one.result() and two.result())

        with self.db, self.db.cursor() as cur:
            cur.execute("""SELECT a.full_name, c.extracted_value, c.result, j.state, w.cleanup_ready
                           FROM checks c JOIN applications a ON a.id=c.application_id
                           JOIN jobs j ON j.id=c.job_id JOIN work_files w ON w.job_id=j.id
                           WHERE c.field_path='community_certificate.name' ORDER BY a.id""")
            self.assertEqual(cur.fetchall(), [(name, name, "match", "done", True) for name in names.values()])

    def test_parallel_verification(self):
        with self.db, self.db.cursor() as cur:
            self.seed(cur)
        docs = {
            4: page("Community certificate", "Name: Sample", "Community: ABC"),
            3: page("HSC", "Name: Sample", "Tamil 90", "English 90", "Physics 90", "Chemistry 90",
                    "Computer Science 90", "Mathematics 90", "Total 540"),
            2: page("SSLC", "Name: Sample", "Tamil 80", "English 80", "Mathematics 80", "Science 80",
                    "Social Science 80", "Total 400"),
            1: page("Aadhaar", "Name: Sample", "DOB: 01/01/2008", "1234 5678 9012"),
        }
        gate = Barrier(3, timeout=10)

        def run(_):
            with closing(self.connect()) as db:
                return process_one(db, None)

        def read(image, engine, timings):
            gate.wait()
            return docs[int(image[0, 0])]

        with patch("services.recognition.read_page", read), ThreadPoolExecutor(max_workers=3) as pool:
            self.assertEqual(list(pool.map(run, range(3))), [True]*3)
        with self.db, self.db.cursor() as cur:
            cur.execute("SELECT count(*) FROM ocr_pages")
            self.assertEqual(cur.fetchone()[0], 3)
            cur.execute("SELECT ocr_state FROM applications")
            self.assertEqual(cur.fetchone()[0], "processing")
        with patch("services.recognition.read_page", side_effect=lambda img, *_: docs[int(img[0,0])]):
            self.assertTrue(run(0))
            self.assertFalse(run(0))
        with self.db, self.db.cursor() as cur:
            cur.execute("SELECT ocr_state,confirmed_total,approved_at FROM applications")
            self.assertEqual(cur.fetchone(), ("successful", 540, None))
            cur.execute("SELECT * FROM ocr_pages")
            self.assertNotIn("1234 5678", str(cur.fetchall()))
            for name in workers():
                cur.execute("INSERT INTO worker_health(worker) VALUES (%s)", (name,))
        fetcher.cleanup(self.db)
        self.assertFalse(list(fetcher.ROOT.rglob("original")))
        with patch.object(health, "connect", self.connect):
            response = TestClient(main.app).get("/internal/v1/health", headers={"Authorization":"Bearer "+"a"*32})
            self.assertEqual(response.json()["status"], "healthy")

    def test_community_certificate_in_marks12_slot(self):
        with self.db, self.db.cursor() as cur:
            self.seed(cur)
            cur.execute("UPDATE jobs SET state='done' WHERE document_id<>3")
        wrong = page("Community Certificate", "Name: Sample", "Community: ABC")
        with self.assertLogs("kk360", level="INFO") as logs, patch("services.recognition.read_page", return_value=wrong):
            self.assertTrue(process_one(self.db, None))
        self.assertIn("expected=marks12 detected=community_certificate", logs.output[-1])
        self.assertIn("wrong_or_unknown", logs.output[-1])
        self.assertIn("ocr_state=flagged", logs.output[-1])
        self.assertNotIn("Sample", str(logs.output))
        with self.db, self.db.cursor() as cur:
            cur.execute("SELECT layout FROM ocr_pages")
            self.assertEqual(cur.fetchone(), ("community_certificate",))
            cur.execute("SELECT result, severity FROM checks WHERE field_path='marks12.layout'")
            self.assertEqual(cur.fetchone(), ("wrong_or_unknown", "high"))
            cur.execute("SELECT a.confirmed_total, q.queue FROM applications a JOIN verification_queue q USING(id)")
            self.assertEqual(cur.fetchone(), (None, "manual_verification"))

    def test_disputed_and_confirmed_totals(self):
        with self.db, self.db.cursor() as cur:
            self.seed(cur)
            cur.execute("UPDATE jobs SET state='done' WHERE document_id<>3")
        disputed = page("HSC", "Name: Sample", "Tamil 90", "English 90", "Physics 90",
                        "Chemistry 90", "Computer Science 39", "Mathematics 90", "Total 489")
        with patch("services.recognition.read_page", return_value=disputed):
            self.assertTrue(process_one(self.db, None))
        with self.db, self.db.cursor() as cur:
            cur.execute("SELECT confirmed_total,eligibility,ocr_state FROM applications")
            self.assertEqual(cur.fetchone(), (None,"unresolved","flagged"))
            cur.execute("SELECT form_value,extracted_value FROM checks WHERE field_path='marks12.total'")
            self.assertEqual(cur.fetchone(), ("540","489"))
            cur.execute("UPDATE checks SET resolved_by='reviewer',resolved_at=now(),resolution='replaced'")
            cur.execute("UPDATE academics SET reported_total=489 WHERE grade=12")
            cur.execute("UPDATE subject_marks SET reported_mark=39 WHERE subject_slot='Computer_Science'")
            cur.execute("INSERT INTO jobs(application_id,document_id,processing_step,attempts) VALUES (1,3,'ocr',1) RETURNING id")
            jid = cur.fetchone()[0]
            cur.execute("INSERT INTO work_files(job_id,attempt,host_id) VALUES (%s,1,%s)", (jid, fetcher.HOST))
            folder = fetcher.ROOT / "1" / str(jid) / "1"
            folder.mkdir(parents=True)
            Image.new("L", (600,800)).save(folder/"original",format="PNG")
        with patch("services.recognition.read_page", return_value=disputed):
            self.assertTrue(process_one(self.db, None))
        with self.db, self.db.cursor() as cur:
            cur.execute("SELECT confirmed_total,eligibility,approved_at FROM applications")
            self.assertEqual(cur.fetchone(), (489,"globally_rejected",None))

    def test_stale_attempt(self):
        with self.db, self.db.cursor() as cur:
            self.seed(cur)

        def expire(*args):
            with self.db, self.db.cursor() as cur:
                cur.execute("UPDATE jobs SET lease_until=now()-interval '1 minute' WHERE state='running'")
            return []

        with patch("services.recognition.read_page", expire):
            self.assertTrue(process_one(self.db, None))
        with self.db, self.db.cursor() as cur:
            cur.execute("SELECT count(*) FROM work_files WHERE cleanup_ready")
            self.assertEqual(cur.fetchone()[0], 0)
            cur.execute("SELECT count(*) FROM ocr_pages")
            self.assertEqual(cur.fetchone()[0], 0)

    def test_export_recovery(self):
        with self.db, self.db.cursor() as cur:
            self.seed(cur)
        session = Mock()
        session.get.return_value.json.side_effect = [{"values":[COLUMNS]}, {}, {"values":[COLUMNS]}, {}]
        session.put.side_effect = TimeoutError
        with self.assertRaises(TimeoutError):
            export_one(self.db, session, "source", "backup", "Backup")
        with self.db, self.db.cursor() as cur:
            cur.execute("UPDATE sheet_exports SET retry_at=now() RETURNING attempts,exported_at")
            self.assertEqual(cur.fetchone(), (1,None))
        session.put.side_effect = None
        sent = session.put.call_args.kwargs["json"]
        self.assertNotIn("Sample", str(sent))
        session.put.return_value.json.return_value = {"updatedData":sent}
        self.assertTrue(export_one(self.db, session, "source", "backup", "Backup"))
        self.assertFalse(export_one(self.db, session, "source", "backup", "Backup"))
        self.assertEqual(session.put.call_args_list[0], session.put.call_args_list[1])
