import hashlib
import json
import os
import re
from datetime import datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation
from pathlib import Path
from urllib.parse import parse_qs, quote, urlsplit

import psycopg2

from database import applications
from progress import log
from services.parser import SUBJECTS

HEADERS = json.loads(Path(__file__).with_name("headers.json").read_text())
KINDS = ("community_certificate", "marks12", "marks10", "aadhaar")
RESPONSE_HEADERS = HEADERS[:47] + [
    "Maths Marks", "Physics Marks", "Chemistry Marks", "Computer Science Marks",
    *HEADERS[51:55], "Aadhar Card", "10th Marksheet", "12th Marksheet", "Community Card", "Income Certificate",
]
RESPONSE_KINDS = ("aadhaar", "marks10", "marks12", "community_certificate", "income_certificate")
IST = timezone(timedelta(hours=5, minutes=30))


def drive_id(value):
    url = urlsplit(value)
    candidate = value
    if url.scheme == "https" and url.netloc == "drive.google.com":
        match = re.fullmatch(r"/(?:file/)?d/([^/]+)(?:/view)?/?", url.path)
        candidate = match[1] if match else parse_qs(url.query).get("id", [""])[0]
    return candidate if re.fullmatch(r"[\w-]{10,200}", candidate, re.ASCII) else None


def save_row(cur, source, values, has_id, kinds=KINDS):
    width = 55 + len(kinds)
    cells = [v.strip() for v in values]
    if len(cells) > width + has_id or (has_id and (len(cells) != width + 1 or not cells[-1])):
        raise ValueError("row shape or missing submission ID")
    cells += [""] * (width - len(cells))
    # shortcut: identical rows collapse without an ID, use protected submission_id before allowing edits.
    identity = ["id", cells[width]] if has_id else ["row", cells]
    key = hashlib.sha256(json.dumps([source, identity]).encode()).hexdigest()
    date_format = {"MDY": "%m/%d/%Y", "DMY": "%d/%m/%Y"}[os.getenv("SHEET_DATE_ORDER", "MDY")]
    submitted = datetime.strptime(cells[0], date_format + " %H:%M:%S").replace(tzinfo=IST)
    issues = []

    def parse(index, convert, field=None):
        try:
            return convert(cells[index])
        except (ValueError, KeyError, InvalidOperation, OverflowError):
            issues.append((field or HEADERS[index], "invalid" if cells[index] else "missing"))
            return None

    def integer(value):
        if not re.fullmatch(r"[0-9]{1,9}", value):
            raise ValueError
        return int(value)

    def amount(value):
        if not re.fullmatch(r"\d{1,12}(?:\.\d{1,2})?", value):
            raise ValueError
        return Decimal(value)

    def yes_no(value):
        return {"yes": True, "no": False}[value.lower()]

    profile = [v or None for v in cells[1:28]]
    profile[1] = parse(2, lambda s: datetime.strptime(s, date_format).date())
    digits = re.sub(r"[\s-]", "", cells[3])
    profile[2] = digits[-4:] if re.fullmatch("[0-9]{12}", digits) else None
    if not profile[2]:
        issues.append(("aadhaar", "invalid"))
    for i, pattern in [(1, r".+"), (4, r"(?:\+91)?[6-9]\d{9}"), (5, r"[^@\s]+@[^@\s]+\.[^@\s]+"), (25, r"\d{6}")]:
        if not re.fullmatch(pattern, cells[i]):
            issues.append((HEADERS[i], "invalid"))
    profile[16] = parse(17, lambda s: amount(s.replace(",", "")))
    profile[17] = parse(18, yes_no)
    profile[18] = parse(19, integer) if cells[19] or profile[17] else 0
    profile[25] = parse(26, yes_no)
    if profile[25] is False and not profile[26]:
        issues.append(("permanent_address", "missing"))

    digest = hashlib.sha256(json.dumps(cells).encode()).hexdigest()
    args = [key, digest, submitted, *profile, cells[54]]
    app = applications.insert_application(cur, args, has_id)
    if app is None:
        return False
    group = ("Mathematics Physics Chemistry Computer_Science" if kinds == RESPONSE_KINDS
             else _resolve_group_slots(cells[44]))
    for grade, start, first, subjects in [
        (10, 28, 32, "Tamil English Mathematics Science Social_Science"),
        (12, 40, 45, "Tamil English " + group),
    ]:
        slots = subjects.split()
        end = first + len(slots)
        total, maximum = parse(end, integer), parse(end+1, integer)
        percent = parse(end+2, lambda s: amount(s.removesuffix("%")))
        academic = (app, grade, cells[start], cells[start+1], parse(start+2, integer),
                    cells[start+3], cells[44] if grade == 12 else None, total, maximum, percent)
        marks = []
        for i, slot in enumerate(slots, first):
            mark = parse(i, integer, f"{grade}.{slot}")
            marks.append(mark)
        applications.add_grade(cur, academic, zip(slots, marks, strict=True))
        if (total is not None and maximum is not None and (not maximum or total > maximum)
                or percent is not None and percent > 100):
            issues.append((str(grade), "out_of_range"))
        if None not in marks and total != sum(marks):
            issues.append((str(grade), "total_mismatch"))

    for kind, links in zip(kinds, cells[55:width], strict=True):
        if kind == "income_certificate" and not links:
            continue
        for slot, link in enumerate(re.split(r"[,\n]+", links), 1):
            file_id = drive_id(link.strip())
            status = "pending" if file_id else ("invalid" if link.strip() else "missing")
            applications.add_document(cur, app, kind, slot, file_id, status)
            if not file_id:
                issues.append((f"{kind}.{slot}", status))
    applications.finish_import(cur, app, issues)
    return True


def _resolve_group_slots(combo_text):
    """Map free-text 12th subject group (e.g. 'Maths, Physics, Chemistry, CS') to 4 canonical slots."""
    tokens = re.split(r"[,/&+|]+|\band\b", combo_text or "", flags=re.I)
    found = []
    for token in tokens:
        canon = SUBJECTS.get(re.sub(r"[^a-z]+", "", token.lower()))
        if canon and canon not in ("Tamil", "English") and canon not in found:
            found.append(canon)
    return " ".join(found) if len(found) == 4 else "group_1 group_2 group_3 group_4"


def _match_header_mapping(columns, target):
    """Build target-index -> sheet-column-index mapping by normalized header name, keeping duplicate order."""
    norm = lambda s: " ".join(s.lower().split())
    by_name = {}
    for idx, col in enumerate(columns):
        by_name.setdefault(norm(col), []).append(idx)
    used = {}
    mapping = []
    for col in target:
        key = norm(col)
        pos = used.get(key, 0)
        hits = by_name.get(key, [])
        if pos >= len(hits):
            return None
        mapping.append(hits[pos])
        used[key] = pos + 1
    return mapping


def read_sheet(session, sheet, tab, cells="A:BI"):
    region = quote("'" + tab.replace("'", "''") + "'!" + cells, safe="")
    response = session.get(f"https://sheets.googleapis.com/v4/spreadsheets/{quote(sheet, safe='')}/values/{region}",
                           timeout=45)
    response.raise_for_status()
    return response.json().get("values", [])


def import_sheet(db, session, sheet, tab):
    log.info("IMPORT reading response sheet")
    rows = read_sheet(session, sheet, tab)
    if not rows:
        raise ValueError("Empty sheet")
    header = [v.strip() for v in rows[0]]
    has_id = bool(header and header[-1] == "submission_id")
    columns = header[:-1] if has_id else header
    mapping = None
    if columns == HEADERS:
        kinds = KINDS
    elif columns == RESPONSE_HEADERS:
        kinds = RESPONSE_KINDS
    else:
        for candidate_headers, candidate_kinds in ((RESPONSE_HEADERS, RESPONSE_KINDS), (HEADERS, KINDS)):
            candidate_map = _match_header_mapping(columns, candidate_headers)
            if candidate_map is not None:
                kinds, mapping = candidate_kinds, candidate_map
                break
        if mapping is None:
            raise ValueError("Unexpected sheet headers")
    added = failed = skipped = 0
    for number, values in enumerate(rows[1:], 2):
        if not any(values):
            continue
        if mapping is not None:
            aligned = [values[i] if i < len(values) else "" for i in mapping]
            if has_id:
                aligned.append(values[-1] if len(values) >= len(header) else "")
            values = aligned
        try:
            with db, db.cursor() as cur:
                inserted = save_row(cur, [sheet, tab], values, has_id, kinds)
            if inserted:
                added += 1
                log.info("IMPORT committed row=%d", number)
            else:
                skipped += 1
        except (ValueError, psycopg2.DataError, psycopg2.IntegrityError) as exc:
            log.warning("IMPORT rejected row=%d error=%s", number, type(exc).__name__)
            failed += 1
    log.info("IMPORT complete added=%d duplicates=%d rejected=%d", added, skipped, failed)
    return failed
