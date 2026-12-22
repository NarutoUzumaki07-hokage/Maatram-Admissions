"""Compare visible OCR evidence with one application's submitted fields."""
import re
from statistics import mean

from services.parser import clean_name, identity, layout_names, lines, marks


def _normalize_compare(key, value):
    s = " ".join(str(value).split()).strip()
    if key == "name":
        return re.sub(r"\s+", "", clean_name(s)).casefold()
    if key == "income":
        return re.sub(r"[^0-9]", "", s.split(".")[0])
    return s.casefold()


def assess(kind, expected, pages, hints=None):
    evidence, issues, fields = [], [], {}
    scores = []
    for number, page in enumerate(pages, 1):
        score = mean(d[2] for d in page) if page else None
        scores.append(score)
        rows = list(lines(page))
        matches = layout_names(" ".join(row[0] for row in rows))
        layout = next(iter(matches)) if len(matches) == 1 else "unknown"
        # Only persist geometry, confidence and allowlisted fields. Never persist raw OCR.
        evidence.append((layout, score, [{"bbox": b, "confidence": c} for b, _, c in page], {}))
        if not page:
            issues.append(("page", "unreadable", number, None, None, None, None))
        if layout != kind or layout == "unknown":
            issues.append(("layout", "wrong_or_unknown", number, score, None, None, None))
            continue
        if hints and hints[number - 1] and hints[number - 1] != matches:
            issues.append(("layout", "pdf_text_conflict", number, score, None, None, None))

        values = list(identity(kind, page))
        # Recover labels and values split into different OCR boxes on one line.
        found = {item[0] for item in values}
        split = [(box, text, confidence) for text, confidence, box in rows]
        values.extend(item for item in identity(kind, split) if item[0] not in found)
        if kind in ("marks10", "marks12"):
            for key, value, confidence, box, conflict in marks(page):
                if conflict:
                    issues.append((key, "ocr_conflict", number, confidence, box, None, str(value)))
                values.append((key, value, confidence, box))

        for key, value, confidence, box in values:
            if key in fields:
                # Aadhaar front and back can repeat the same field (or last4); keep highest-confidence match.
                if _normalize_compare(key, fields[key][0]) == _normalize_compare(key, value):
                    if confidence <= fields[key][2]:
                        continue
                else:
                    issues.append((key, "ambiguous", number, confidence, box, None, None))
                    if confidence <= fields[key][2]:
                        continue
            fields[key] = (value, number, confidence, box)
            evidence[-1][3][key] = value

    if kind == "income_certificate":
        issues.append(("document", "manual_review", None, None, None, None, None))
    if not pages:
        issues.append(("layout", "wrong_or_unknown", None, None, None, None, None))
    minimum = min(scores) if scores and None not in scores else None
    if minimum is None or minimum < 80:
        issues.append(("document", "low_confidence", None, minimum, None, None, None))
    for key, wanted in expected.items():
        if key == "maximum":
            continue
        value, number, confidence, box = fields.get(key, (None, None, None, None))
        if wanted is None or wanted == "":
            verdict = "missing_in_form"
        elif value is None:
            verdict = "missing_in_ocr"
        elif _normalize_compare(key, value) != _normalize_compare(key, wanted):
            verdict = "mismatch"
        elif confidence < 90:
            verdict = "low_confidence"
        else:
            verdict = "match"
        issues.append((key, verdict, number, confidence, box,
                       str(wanted) if wanted is not None else None, str(value) if value is not None else None))
    if kind in ("marks10", "marks12"):
        subjects = {k: item[0] for k, item in fields.items() if isinstance(item[0], int) and k != "total"}
        count = 6 if kind == "marks12" else 5
        total = fields.get("total", (None,))[0]
        if (len(subjects) != count or total != sum(subjects.values()) or expected["maximum"] != count * 100
                or total > expected["maximum"] or any(m > 100 for m in subjects.values())):
            issues.append(("total", "invalid_sum_or_range", None, None, None, None, None))
        if any(k.startswith("group_") for k in expected):
            issues.append(("subject", "unverified_subject_order", None, None, None, None, None))
    return evidence, issues, minimum
