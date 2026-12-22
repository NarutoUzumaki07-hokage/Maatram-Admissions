"""Compare visible OCR evidence with one application's submitted fields."""
import re
from statistics import mean

from services.parser import COMMUNITY_CODES, clean_name, identity, layout_names, lines, marks, parse_vision_fields

_CANON_COMMUNITIES = set(COMMUNITY_CODES.values())


def _edit_distance_one(a, b):
    if abs(len(a) - len(b)) > 1:
        return False
    if len(a) == len(b):
        return sum(x != y for x, y in zip(a, b)) == 1
    short, long_s = (a, b) if len(a) < len(b) else (b, a)
    i = j = diffs = 0
    while i < len(short) and j < len(long_s):
        if short[i] == long_s[j]:
            i += 1
        else:
            diffs += 1
            if diffs > 1:
                return False
        j += 1
    return True


def _normalize_compare(key, value):
    s = " ".join(str(value).split()).strip()
    if key == "name":
        return re.sub(r"\s+", "", clean_name(s)).casefold()
    if key == "income":
        return re.sub(r"[^0-9]", "", s.split(".")[0])
    return s.casefold()


def _collect_ocr(kind, pages, hints=None):
    evidence, issues, fields, scores = [], [], {}, []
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
            _merge_field(fields, evidence[-1][3], issues, number, key, value, confidence, box)
    return evidence, fields, scores, issues


def assess(kind, expected, pages, hints=None):
    evidence, fields, scores, issues = _collect_ocr(kind, pages, hints)
    return _finalize_assessment(kind, expected, evidence, fields, scores, issues, bool(pages))


def _merge_field(fields, page_fields, issues, number, key, value, confidence, box):
    if key in fields:
        # Prefer canonical Tamil Nadu community codes (BC/MBC/SC/ST) over sub-caste names (e.g. Kammalar).
        if key == "community":
            old_canon = fields[key][0] in _CANON_COMMUNITIES
            new_canon = value in _CANON_COMMUNITIES
            if old_canon and not new_canon:
                return
            if new_canon and not old_canon:
                fields[key] = (value, number, confidence, box)
                page_fields[key] = value
                return
        # Aadhaar front and back can repeat the same field (or last4); keep highest-confidence match.
        if _normalize_compare(key, fields[key][0]) == _normalize_compare(key, value):
            if confidence <= fields[key][2]:
                return
        else:
            issues.append((key, "ambiguous", number, confidence, box, None, None))
            if confidence <= fields[key][2]:
                return
    fields[key] = (value, number, confidence, box)
    page_fields[key] = value


def _finalize_assessment(kind, expected, evidence, fields, scores, issues, has_pages):
    if kind == "income_certificate":
        issues.append(("document", "manual_review", None, None, None, None, None))
    if not has_pages:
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
            norm_v = _normalize_compare(key, value)
            norm_w = _normalize_compare(key, wanted)
            if key == "name" and len(norm_v) >= 4 and len(norm_w) >= 4 and _edit_distance_one(norm_v, norm_w):
                verdict = "low_confidence"
            else:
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


def _collect_vision(kind, vision_results, hints=None):
    evidence, issues, fields, scores = [], [], {}, []
    for number, item in enumerate(vision_results, 1):
        layout, score, parsed, field_scores = parse_vision_fields(kind, item)
        scores.append(score)
        # Never persist raw LLM text or full Aadhaar numbers; parsed holds allowlisted values only.
        evidence.append((layout, score, [], {}))
        if not isinstance(item, dict) or item.get("status") != "success" or score is None:
            issues.append(("page", "unreadable", number, None, None, None, None))
        if layout != kind or layout == "unknown":
            issues.append(("layout", "wrong_or_unknown", number, score, None, None, None))
            continue
        if hints and number <= len(hints) and hints[number - 1] and hints[number - 1] != {layout}:
            issues.append(("layout", "pdf_text_conflict", number, score, None, None, None))
        for key, value in parsed.items():
            _merge_field(fields, evidence[-1][3], issues, number, key, value, field_scores.get(key, score), None)
    return evidence, fields, scores, issues


def assess_vision(kind, expected, vision_results, hints=None):
    """Assess Cloudflare Workers AI structured extraction items with the exact policy rules as assess."""
    evidence, fields, scores, issues = _collect_vision(kind, vision_results, hints)
    return _finalize_assessment(kind, expected, evidence, fields, scores, issues, bool(vision_results))


def needs_ocr_fallback(checks, score, threshold=80.0):
    if score is None or score < threshold:
        return True
    return any(r in ("unreadable", "wrong_or_unknown", "missing_in_ocr", "low_confidence", "invalid_sum_or_range")
               for _, r, *_ in checks)


def assess_hybrid(kind, expected, vision_results, ocr_pages, ocr_hints=None, threshold=80.0):
    """Combine Vision extraction with RapidOCR detections, replacing missing or low-confidence fields."""
    v_ev, v_fields, v_scores, v_issues = _collect_vision(kind, vision_results, ocr_hints)
    o_ev, o_fields, o_scores, o_issues = _collect_ocr(kind, ocr_pages, ocr_hints)
    if not v_ev or (all(p[0] != kind for p in v_ev) and any(p[0] == kind for p in o_ev)):
        return _finalize_assessment(kind, expected, o_ev, o_fields, o_scores, o_issues, bool(o_ev))

    for key, o_item in o_fields.items():
        v_item = v_fields.get(key)
        wanted = expected.get(key)
        vision_wrong = v_item is not None and wanted not in (None, "") and (
            _normalize_compare(key, v_item[0]) != _normalize_compare(key, wanted)
            and _normalize_compare(key, o_item[0]) == _normalize_compare(key, wanted)
        )
        if v_item is None or (v_item[2] < 90 and o_item[2] > v_item[2]) or vision_wrong:
            v_fields[key] = o_item
            page_idx = o_item[1] - 1
            if 0 <= page_idx < len(v_ev):
                v_ev[page_idx][3][key] = o_item[0]

    for idx in range(min(len(v_ev), len(o_ev))):
        o_score = o_scores[idx]
        if o_ev[idx][0] == kind and o_score is not None and (v_scores[idx] is None or (v_scores[idx] < threshold and o_score > v_scores[idx])):
            v_scores[idx] = o_score
            if v_ev[idx][0] != kind:
                v_ev[idx] = (kind, o_score, o_ev[idx][2], v_ev[idx][3])
                v_issues = [i for i in v_issues if not (i[0] in ("page", "layout") and i[2] == idx + 1 and i[1] in ("unreadable", "wrong_or_unknown"))]
    return _finalize_assessment(kind, expected, v_ev, v_fields, v_scores, v_issues, bool(v_ev))
