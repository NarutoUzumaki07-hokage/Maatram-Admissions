import unittest

import numpy as np

from services.parser import digit_words
from services.recognition import read_page
from services.validation import assess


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
