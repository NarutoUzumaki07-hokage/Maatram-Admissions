import base64
import io
import os
import tempfile
import unittest
from contextlib import nullcontext
from pathlib import Path
from unittest import mock

import numpy as np

from PIL import Image, ImageDraw

from services import importer, ocr, preprocessor, vision_client
from services.parser import clean_name, digit_words, parse_vision_fields, parse_vision_result
from services.recognition import read_page
from services.validation import assess, assess_hybrid, assess_vision, needs_ocr_fallback


def cell(x, y, text, width=70, score=98):
    return ([x, y, x+width, y+25], text, score)


def sheet():
    return [cell(10, 0, "Higher Secondary"), cell(10, 40, "Name: Demo"),
            cell(350, 90, "Theory"), cell(650, 90, "Marks"),
            cell(10, 130, "Tamil 90", 740), cell(10, 180, "English 90", 740),
            cell(10, 245, "Physics"), cell(350, 230, "052"), cell(480, 230, "030"),
            cell(660, 230, "082"), cell(810, 230, "ZERO EIGHT TWO"),
            cell(10, 290, "Chemistry 83", 740), cell(10, 340, "CS 84", 740),
            cell(10, 390, "Maths 81", 740), cell(10, 440, "Total Marks :"),
            cell(490, 446, "0510"), cell(640, 448, "ZERO FIVE ONE ZERO")]


EXPECTED = dict(name="Demo", maximum=600, total=510, Tamil=90, English=90,
                Mathematics=81, Physics=82, Chemistry=83, Computer_Science=84)


def flags(checks):
    return {(c[0], c[1]) for c in checks if c[1] != "match"}


class Recognition(unittest.TestCase):
    def test_reordered_and_multi_column(self):
        for scale in (1, 2):
            boxes = [([x * scale for x in b], t, c) for b, t, c in sheet()]
            evidence, checks, _ = assess("marks12", EXPECTED, [boxes])
            self.assertEqual(flags(checks), set())
            self.assertEqual(evidence[0][3]["Physics"], 82)
            self.assertEqual(evidence[0][3]["total"], 510)
        swapped = dict(EXPECTED, Mathematics=82, Physics=81)
        _, checks, _ = assess("marks12", swapped, [sheet()])
        self.assertEqual(flags(checks), {("Mathematics", "mismatch"), ("Physics", "mismatch")})

    def test_unsafe_columns_and_digit_conflict(self):
        self.assertEqual(digit_words("ZERO NINETWO"), 92)
        self.assertIsNone(digit_words("ZERO EXTRA NINE TWO"))
        row = sheet()
        row[9] = cell(660, 230, "082", score=78)
        row[10] = cell(810, 230, "ZERO EIGHT THREE")
        _, checks, _ = assess("marks12", EXPECTED, [row])
        self.assertIn(("Physics", "ocr_conflict"), flags(checks))
        self.assertIn(("Physics", "low_confidence"), flags(checks))
        del row[3]
        _, checks, _ = assess("marks12", EXPECTED, [row])
        self.assertIn(("Physics", "missing_in_ocr"), flags(checks))

    def test_no_anonymous_subject_confirmation(self):
        _, checks, _ = assess("marks12", {"group_1":81, "maximum":600, "total":510}, [sheet()])
        self.assertIn(("subject", "unverified_subject_order"), flags(checks))

    def test_every_page_and_pdf_text_must_agree(self):
        for extra in ("Unknown page", "Aadhaar", "SSLC Higher Secondary"):
            _, checks, _ = assess("marks12", EXPECTED, [sheet(), [cell(10, 0, extra)]])
            self.assertTrue(any(c[:3] == ("layout", "wrong_or_unknown", 2) for c in checks))
        _, checks, _ = assess("marks12", EXPECTED, [sheet()], [{"income_certificate"}])
        self.assertIn(("layout", "pdf_text_conflict"), flags(checks))
        _, checks, _ = assess("marks12", EXPECTED, [[]], [{"marks12"}])
        self.assertIn(("layout", "wrong_or_unknown"), flags(checks))

    def test_identity_fields_and_redaction(self):
        page = [cell(10, 10, "Aadhaar"), cell(15, 80, "Demo"), cell(15, 110, "DOB: 01/02/2008"),
                cell(10, 150, "1234 5678 9012"), cell(500, 150, "XXXX XXXX 9012")]
        expected = dict(name="Demo", dob="2008-02-01", last4="9012")
        evidence, checks, _ = assess("aadhaar", expected, [page])
        self.assertEqual(flags(checks), set())
        self.assertNotIn("1234", str((evidence, checks)))
        page.append(cell(15, 190, "XXXX XXXX 3333"))
        self.assertIn(("last4","ambiguous"), flags(assess("aadhaar", expected, [page])[1]))
        certificate = [cell(10, 10, "Community Certificate"),
                       cell(10, 40, "This is to certify that Demo daughter of Sample"),
                       cell(10, 80, "belongs to ABC community.")]
        _, checks, _ = assess("community_certificate", dict(name="Demo", community="ABC"), [certificate])
        self.assertFalse(flags(checks))

    def test_bilingual_name_and_spaced_virtual_id(self):
        page = [cell(10, 10, "Aadhaar"), cell(10, 55, "Other"), cell(10, 80, "Demo"),
                cell(10, 108, "DOB: 01/02/2008"), cell(10, 150, "XXXX XXXX 9012"),
                cell(10, 180, "VID: 1111 2222 3333 4444")]
        expected = dict(name="Demo", dob="2008-02-01", last4="9012")
        evidence, checks, _ = assess("aadhaar", expected, [page])
        self.assertFalse(flags(checks))
        self.assertNotIn("3333", str(evidence))
        del page[4]
        self.assertIn(("last4", "missing_in_ocr"), flags(assess("aadhaar", expected, [page])[1]))

    def test_crop_preserves_boxes_and_stage_timing(self):
        image = np.full((1000, 1000), 255, dtype=np.uint8)
        image[200:800, 200:800] = 0

        def engine(cropped):
            self.assertLess(cropped.shape[0], 1000)
            return [([[16,16], [46,16], [46,36], [16,36]], "TEST", .97)], [.01,.02,.03]

        timings = dict.fromkeys(("preprocess", "detect", "orientation", "recognize"), 0.0)
        boxes = read_page(image, engine, timings)
        self.assertEqual(boxes[0][0], [200,200,230,220])
        self.assertEqual(timings["recognize"], .03)
        self.assertEqual(read_page(image[:150], engine, timings), [])

    def test_tamil_nadu_real_scan_layouts(self):
        marks10_page = [
            cell(200, 100, "SECONDARYSCHOOLLEAVINGCERTIFICATE"),
            cell(270, 200, "CiOflLW / NAME OF THE CANDIDATE UOJLD/SESSION", 500),
            cell(140, 260, "BALAJI S MAY2022", 400),
            cell(295, 320, "SUBJECT THEORY PRAC. MARKSOBTAINEDFOR100", 600),
            cell(110, 380, "TAMIL 089 ZERO EIGHT NINE (P)", 600),
            cell(110, 440, "ENGLISH 094 ZERO NINEFOUR (P)", 600),
            cell(110, 500, "MATHEMATICS 073 ZEROSEVENTHREE (P)", 600),
            cell(110, 560, "SCIENCE 067 025 092 ZERONINE TWO", 600),
            cell(110, 620, "SOCIALSCIENCE 093 ZERO NINE THREE", 600),
            cell(110, 700, "QDIT L$UGL66T/TOTAL MARKS : 441 FOURFOURONE (PASS)", 700),
        ]
        exp10 = dict(name="Balaji S", maximum=500, total=441, Tamil=89, English=94, Mathematics=73, Science=92, Social_Science=93)
        ev10, checks10, _ = assess("marks10", exp10, [marks10_page])
        self.assertEqual(flags(checks10), set())
        self.assertEqual(ev10[0][3]["name"], "BALAJI S")
        self.assertEqual(ev10[0][3]["total"], 441)

        marks12_page = [
            cell(360, 100, "HIGHER SECONDARY COURSE- SECOND YEAR MARK CERTIFICATE", 600),
            ([339, 200, 855, 234], "CU/NAMEOFTHECANDIDATE", 92),
            ([116, 229, 272, 265], "eg Q", 54),
            ([116, 268, 226, 301], "BALAJI S", 94),
            ([1128, 272, 1310, 293], "ANDYEAROFISSUEOF", 98),
            ([528, 320, 1279, 353], "70/90 10/25 MARKS SESSION,YEARAND", 96),
            cell(104, 380, "TAMIL 085 010 095 6117530MAR2024", 700),
            cell(103, 440, "ENGLISH 077 010 087 6117530MAR2024", 700),
            cell(102, 500, "PHYSICS 067 020 010 097 6117530MAR2024", 700),
            ([107, 560, 238, 585], "CHEMISTRY", 99),
            ([922, 540, 968, 568], "096", 100),
            ([107, 620, 336, 646], "COMPUTERSCIENCE", 99),
            ([924, 602, 970, 629], "098", 100),
            cell(102, 680, "MATHEMATICS 077 010 087 6117530MAR2024", 700),
            cell(103, 740, "DTDO6T/TOTALMARKS: 0560 ZEROFIVESIXZERO", 700),
        ]
        exp12 = dict(name="Balaji S", maximum=600, total=560, Tamil=95, English=87, Physics=97, Chemistry=96, Computer_Science=98, Mathematics=87)
        ev12, checks12, _ = assess("marks12", exp12, [marks12_page])
        self.assertEqual(flags(checks12), set())
        self.assertEqual(ev12[0][3]["Chemistry"], 96)
        self.assertEqual(ev12[0][3]["Computer_Science"], 98)

        comm_page = [
            cell(480, 100, "COMMUNITYCERTIFICATE"),
            cell(170, 200, "Thisistocertify thatSelvanBalajiSsonof ThiruSenthilvel NresidingatDoorNo.6/1146,", 800),
            cell(80, 250, "NadubelongstoKammalarCommunity,whichisrecognized asaBackward ClassasperGovernment", 800),
        ]
        ev_comm, checks_comm, _ = assess("community_certificate", dict(name="Balaji S", community="BC"), [comm_page])
        self.assertEqual(flags(checks_comm), set())
        self.assertEqual(ev_comm[0][3]["community"], "BC")

        inc_page = [
            cell(400, 100, "INCOME CERTIFICATE"),
            cell(100, 200, "This is to certify that Selvan Balaji S son of Thiru Senthilvel N", 700),
            cell(100, 250, "has an annual family income of Rs. 1,20,000/-", 700),
        ]
        ev_inc, checks_inc, _ = assess("income_certificate", dict(name="Balaji S", income=120000), [inc_page])
        self.assertEqual(flags(checks_inc), {("document", "manual_review")})
        self.assertEqual(ev_inc[0][3]["income"], "120000")


class CloudflareVisionTests(unittest.TestCase):
    def test_prepare_vision_data_url_resizes_and_bounds_size(self):
        img = Image.new("RGB", (1800, 2400), "white")
        draw = ImageDraw.Draw(img)
        for y in range(200, 2000, 120):
            draw.rectangle((200, y, 1500, y + 20), fill="black")
        url = preprocessor.prepare_vision_data_url(img, max_edge=1280, max_bytes=1_900_000)
        self.assertIsNotNone(url)
        self.assertTrue(url.startswith("data:image/jpeg;base64,"))
        self.assertLess(len(url), 2_600_000)

    def test_parse_and_assess_vision_results(self):
        aadhaar_res = [{
            "doc_id": "page_1",
            "status": "success",
            "data": {
                "document_type": "ID Card",
                "full_name": "Selvan BALAJI S",
                "date_of_birth": "14-05-2007",
                "id_number": "1234 5678 9012",
                "confidence": "high",
            },
        }]
        ev, checks, score = assess_vision("aadhaar", {"name": "Balaji S", "dob": "2007-05-14", "last4": "9012"}, aadhaar_res)
        self.assertEqual(score, 95.0)
        self.assertEqual(ev[0][3]["last4"], "9012")
        self.assertNotIn("1234 5678 9012", repr(ev))
        self.assertEqual({(k, r) for k, r, *_ in checks if r != "match"}, set())

        marks12_res = [{
            "doc_id": "page_1",
            "status": "success",
            "data": {
                "document_type": "marks12",
                "full_name": "BALAJI S",
                "total": "0560",
                "subjects": {"Tamil": 95, "English": 87, "Physics": 97, "Chemistry": 96, "Computer Science": 98, "Maths": 87},
                "confidence": "high",
            },
        }]
        exp12 = dict(name="Balaji S", maximum=600, total=560, Tamil=95, English=87, Physics=97, Chemistry=96, Computer_Science=98, Mathematics=87)
        ev12, checks12, _ = assess_vision("marks12", exp12, marks12_res)
        self.assertEqual({(k, r) for k, r, *_ in checks12 if r != "match"}, set())
        self.assertEqual(ev12[0][3]["Mathematics"], 87)

        comm_res = [{
            "doc_id": "page_1",
            "status": "success",
            "data": {"document_type": "community_certificate", "full_name": "Selvan Balaji S", "community_category": "Backward Class", "confidence": "high"},
        }]
        ev_c, checks_c, _ = assess_vision("community_certificate", {"name": "Balaji S", "community": "BC"}, comm_res)
        self.assertEqual(ev_c[0][3]["community"], "BC")
        self.assertEqual({(k, r) for k, r, *_ in checks_c if r != "match"}, set())

        bad_layout, bad_score, _ = parse_vision_result("marks10", {"doc_id": "p1", "status": "parse_error", "raw_text": "oops"})
        self.assertEqual((bad_layout, bad_score), ("unknown", None))

    def test_vision_client_batches_and_handles_quota(self):
        class FakeResp:
            def __init__(self, status_code, payload):
                self.status_code = status_code
                self._payload = payload

            def raise_for_status(self):
                if self.status_code >= 400:
                    raise RuntimeError(f"HTTP {self.status_code}")

            def json(self):
                return self._payload

        session = mock.MagicMock()
        session.post.side_effect = [
            FakeResp(200, {"results": [{"doc_id": f"page_{i}", "status": "success", "data": {}} for i in range(1, 6)]}),
            FakeResp(200, {"results": [{"doc_id": "page_6", "status": "success", "data": {}}]}),
        ]
        with mock.patch.dict(os.environ, {"CLOUDFLARE_OCR_WORKER_URL": "https://ocr.example.workers.dev", "CLOUDFLARE_API_SECRET": "sec"}, clear=False):
            out = vision_client.extract_pages(42, ["data:image/jpeg;base64,a"] * 6, doc_kind="aadhaar", session=session)
        self.assertEqual(len(out), 6)
        self.assertEqual(session.post.call_count, 2)
        self.assertEqual(session.post.call_args_list[0].kwargs["headers"]["X-API-Key"], "sec")

        session.post.side_effect = [FakeResp(429, {"error": "DAILY_FREE_QUOTA_EXCEEDED"})]
        with mock.patch.dict(os.environ, {"CLOUDFLARE_OCR_WORKER_URL": "https://ocr.example.workers.dev"}, clear=False):
            with self.assertRaises(vision_client.QuotaExceededError):
                vision_client.extract_pages(42, ["data:image/jpeg;base64,a"], session=session)

    def test_vision_preprocessing_crops_wide_margins_and_low_contrast(self):
        # Simulate a low-contrast, skewed sheet photographed inside wide margins (1800x2200 -> cropped before scaling).
        img = Image.new("RGB", (1800, 2200), (235, 235, 235))
        draw = ImageDraw.Draw(img)
        for y in range(500, 1400, 70):
            draw.rectangle((450, y, 1300, y + 18), fill=(155, 155, 155))
        img = img.rotate(4, expand=False, fillcolor=(235, 235, 235))
        url = preprocessor.prepare_vision_data_url(img, max_edge=1280)
        self.assertIsNotNone(url)
        raw = base64.b64decode(url.split(",", 1)[1])
        out = Image.open(io.BytesIO(raw))
        self.assertLess(max(out.size), 1280)  # cropped content area kept smaller than full 1280px cap
        self.assertGreater(np.asarray(out.convert("L")).std(), 20)

    def test_confidence_score_and_hybrid_ocr_fallback_rescue(self):
        low_dob_vision = [{
            "doc_id": "p1",
            "status": "success",
            "data": {
                "document_type": "ID Card",
                "full_name": "BALAJI S",
                "date_of_birth": "14-05-2001",
                "id_number": "1234 5678 9012",
                "confidence": "medium",
                "confidence_score": 88,
                "low_conf_fields": ["date_of_birth"],
            },
        }]
        _, score, _, fscores = parse_vision_fields("aadhaar", low_dob_vision[0])
        self.assertEqual(score, 88.0)
        self.assertLess(fscores["dob"], 80.0)

        expected = {"name": "Balaji S", "dob": "2007-05-14", "last4": "9012"}
        _, v_checks, v_score = assess_vision("aadhaar", expected, low_dob_vision)
        self.assertTrue(needs_ocr_fallback(v_checks, v_score, threshold=80.0))

        ocr_page = [
            cell(100, 50, "Unique Identification Authority of India Aadhaar", 500, score=96),
            cell(100, 120, "Name : BALAJI S", 250, score=95),
            cell(100, 180, "DOB : 14-05-2007", 250, score=97),
            cell(100, 240, "1234 5678 9012", 250, score=96),
        ]
        ev, checks, merged_score = assess_hybrid("aadhaar", expected, low_dob_vision, [ocr_page], threshold=80.0)
        self.assertEqual({(k, r) for k, r, *_ in checks if r != "match"}, set())
        self.assertEqual(ev[0][3]["dob"], "2007-05-14")
        self.assertGreaterEqual(merged_score, 88.0)

        bad_vision = [{"doc_id": "p1", "status": "parse_error", "raw_text": "bad"}]
        ev_fb, checks_fb, score_fb = assess_hybrid("aadhaar", expected, bad_vision, [ocr_page], threshold=80.0)
        self.assertEqual({(k, r) for k, r, *_ in checks_fb if r != "match"}, set())
        self.assertGreaterEqual(score_fb, 95.0)

    def test_process_one_triggers_rapidocr_fallback_only_when_low_confidence(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            file_path = root / "101" / "11" / "9" / "original"
            file_path.parent.mkdir(parents=True, exist_ok=True)
            img = Image.new("RGB", (900, 600), "white")
            draw = ImageDraw.Draw(img)
            for y in range(60, 500, 60):
                draw.rectangle((60, y, 800, y + 18), fill="black")
            img.save(file_path, format="JPEG")

            fake_db = mock.MagicMock()
            fake_db.__enter__.return_value = fake_db
            fake_db.cursor.return_value.__enter__.return_value = mock.MagicMock()
            expected = {"name": "Balaji S", "dob": "2007-05-14", "last4": "9012"}
            ocr_page = [
                cell(100, 50, "Unique Identification Authority of India Aadhaar", 500, score=96),
                cell(100, 120, "Name : BALAJI S", 250, score=95),
                cell(100, 180, "DOB : 14-05-2007", 250, score=97),
                cell(100, 240, "1234 5678 9012", 250, score=96),
            ]
            with (
                mock.patch.dict(os.environ, {"CLOUDFLARE_OCR_WORKER_URL": "https://ocr.example.workers.dev"}),
                mock.patch.object(ocr, "_FALLBACK_ENGINE", None),
                mock.patch.object(ocr.fetcher, "ROOT", root),
                mock.patch.object(ocr, "renew", lambda *a, **kw: nullcontext()),
                mock.patch.object(ocr, "record") as rec,
                mock.patch.object(ocr.repository, "claim", return_value=(11, 101, 5, "aadhaar", "rev1", "9", 1)),
                mock.patch.object(ocr.repository, "lock_current", return_value=True),
                mock.patch.object(ocr.repository, "expectations", return_value=expected),
                mock.patch.object(ocr.repository, "store", return_value="ready") as stored,
                mock.patch.object(ocr, "make_engine", return_value="fake-engine") as mk_engine,
                mock.patch.object(ocr, "read_document", return_value=([ocr_page], [set()], {"recognize": 5})) as rd_doc,
                mock.patch.object(ocr.vision_client, "extract_pages", return_value=[{
                    "doc_id": "101_p1", "status": "success",
                    "data": {"document_type": "ID Card", "full_name": "BALAJI S", "id_number": "9012", "confidence_score": 72},
                }]),
            ):
                self.assertTrue(ocr.process_one(fake_db, None))
                mk_engine.assert_called_once()
                rd_doc.assert_called_once()
                _, _, _, saved_checks, saved_score, saved_err = stored.call_args.args
                self.assertIsNone(saved_err)
                self.assertGreaterEqual(saved_score, 95.0)
                self.assertEqual({(k, r) for k, r, *_ in saved_checks if r != "match"}, set())
                self.assertEqual(rec.call_args.args[4]["engine"], "vision+rapidocr")

    def test_fr03_marks12_vision_mismatch_blocks_auto_confirm(self):
        exp = dict(name="Balaji S", maximum=600, total=510, Tamil=85, English=85, Physics=85, Chemistry=85, Computer_Science=85, Mathematics=85)
        vision_480 = [{
            "doc_id": "p1",
            "status": "success",
            "data": {
                "document_type": "marks12",
                "full_name": "BALAJI S",
                "total": 480,
                "subjects": {"Tamil": 80, "English": 80, "Physics": 80, "Chemistry": 80, "Computer_Science": 80, "Mathematics": 80},
                "confidence_score": 96,
            },
        }]
        _, checks, _ = assess_vision("marks12", exp, vision_480)
        self.assertIn(("total", "mismatch"), {(k, r) for k, r, *_ in checks})
        fake_cur = mock.MagicMock()
        fake_cur.fetchone.return_value = (1,)
        ocr.repository.confirm_marks(fake_cur, 101, 510, checks)
        self.assertEqual(fake_cur.execute.call_count, 1)  # count_sheets only; SQL["confirm"] not executed

    def test_smart_parser_community_honorifics_typo_and_field_confidence(self):
        # Honorific "Selvan" stripped, real name "Selvam" preserved.
        self.assertEqual(clean_name("Selvan Balaji S"), "Balaji S")
        self.assertEqual(clean_name("SelvanBalajiS"), "Balaji S")
        self.assertEqual(clean_name("Selvam Balaji S"), "Selvam Balaji S")

        # Canonical category code BC beats raw caste name Kammalar even with higher confidence.
        comm_page = [
            cell(100, 50, "COMMUNITY CERTIFICATE", 400, score=98),
            cell(100, 120, "This is to certify that Selvan Balaji S son of Thiru Senthilvel N", 700, score=95),
            cell(100, 180, "belongs to Kammalar community", 400, score=99),
            cell(100, 240, "recognized as a Backward Class", 400, score=94),
        ]
        ev_comm, checks_comm, _ = assess("community_certificate", {"name": "Balaji S", "community": "BC"}, [comm_page])
        self.assertEqual(ev_comm[0][3]["community"], "BC")
        self.assertEqual({(k, r) for k, r, *_ in checks_comm if r != "match"}, set())

        # 1-char OCR typo in name flags low_confidence instead of hard mismatch.
        typo_res = [{
            "doc_id": "p1",
            "status": "success",
            "data": {"document_type": "community_certificate", "full_name": "BALAI S", "community_category": "BC", "confidence_score": 96},
        }]
        _, typo_checks, _ = assess_vision("community_certificate", {"name": "Balaji S", "community": "BC"}, typo_res)
        self.assertEqual({(k, r) for k, r, *_ in typo_checks if r != "match"}, {("name", "low_confidence")})

        # Per-field confidence: rescue only missing/low-confidence Tamil from RapidOCR; keep Vision marks.
        vision_10 = [{
            "doc_id": "p1",
            "status": "success",
            "data": {
                "document_type": "marks10",
                "full_name": "BALAJI S",
                "total": 441,
                "subjects": {"English": 94, "Mathematics": 73, "Science": 92, "Social_Science": 93},
                "confidence_score": 96,
                "field_confidence": {"Tamil": 0, "English": 98, "Mathematics": 97, "Science": 96, "Social_Science": 95, "total": 98, "full_name": 97},
            },
        }]
        ocr_10_page = [
            cell(100, 50, "SECONDARY SCHOOL LEAVING CERTIFICATE", 500, score=95),
            cell(100, 120, "NAME OF THE CANDIDATE", 300, score=95),
            cell(100, 150, "BALAJI S", 200, score=95),
            cell(100, 220, "TAMIL 089 ZERO EIGHT NINE", 400, score=95),
            cell(100, 270, "ENGLISH 091", 400, score=85),  # lower conf than Vision 98 -> Vision kept
            cell(100, 320, "MATHEMATICS 073", 400, score=95),
            cell(100, 370, "SCIENCE 092", 400, score=95),
            cell(100, 420, "SOCIALSCIENCE 093", 400, score=95),
            cell(100, 480, "TOTAL MARKS : 441", 400, score=95),
        ]
        exp10 = dict(name="Balaji S", maximum=500, total=441, Tamil=89, English=94, Mathematics=73, Science=92, Social_Science=93)
        ev10, checks10, _ = assess_hybrid("marks10", exp10, vision_10, [ocr_10_page], threshold=80.0)
        self.assertEqual({(k, r) for k, r, *_ in checks10 if r != "match"}, set())
        self.assertEqual(ev10[0][3]["Tamil"], 89)

        # Dynamic 12th subject group & duplicate-header-safe mapping.
        self.assertEqual(
            importer._resolve_group_slots("Maths, Physics, Chemistry, Computer Science"),
            "Mathematics Physics Chemistry Computer_Science",
        )
        swapped = list(importer.HEADERS)
        swapped[32], swapped[33] = swapped[33], swapped[32]  # swap 10th Tamil/English headers
        mapping = importer._match_header_mapping(swapped, importer.HEADERS)
        self.assertEqual((mapping[32], mapping[33], mapping[45], mapping[46]), (33, 32, 45, 46))





