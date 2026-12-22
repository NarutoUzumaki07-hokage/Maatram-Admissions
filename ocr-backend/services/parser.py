"""Extract only supported fields from OCR boxes. Coordinates are on the scaled page."""
import re


LAYOUTS = {
    "marks12": r"\b(?:12th|class\s*(?:12|xii)|higher\s*secondary|xii\s*standard|hsc|hse)\b",
    "marks10": r"\b(?:10th|class\s*(?:10|x)|sslc|secondary\s*school\s*leaving|x\s*standard)",
    "income_certificate": r"\bincome\s*certificate\b",
    "community_certificate": r"\bcommunity\s*certificate\b",
    "aadhaar": r"\b(?:aadh?aar|uidai|unique\s*identification\s*authority)\b",
}
SUBJECTS = {
    "tamil": "Tamil",
    "english": "English",
    "maths": "Mathematics",
    "mathematics": "Mathematics",
    "math": "Mathematics",
    "science": "Science",
    "socialscience": "Social_Science",
    "physics": "Physics",
    "chemistry": "Chemistry",
    "biology": "Biology",
    "computerscience": "Computer_Science",
    "cs": "Computer_Science",
    "botany": "Botany",
    "zoology": "Zoology",
    "commerce": "Commerce",
    "economics": "Economics",
    "accountancy": "Accountancy",
    "businessmaths": "Business_Maths",
}
COMMUNITY_CODES = {
    "backwardclass": "BC",
    "bc": "BC",
    "mostbackwardclass": "MBC",
    "mbc": "MBC",
    "scheduledcaste": "SC",
    "sc": "SC",
    "scheduledtribe": "ST",
    "st": "ST",
    "denotifiedcommunity": "DNC",
    "denotifiedcommunities": "DNC",
    "bcm": "BC(M)",
    "oc": "OC",
}
HONORIFICS = re.compile(r"^(?:selvan|selvi|thiru|kumari|chi|mr|mrs|ms|dr)\.?\s+", re.I)
DIGITS = "zero one two three four five six seven eight nine".split()
DIGIT = re.compile("|".join(DIGITS))
TOTAL = re.compile(r"\b(?:grand\s+)?total(?:\s*marks)?\b", re.I)
NAME = re.compile(r"(?:student(?:'s)?\s+|candidate(?:'s)?\s+)?name\s*[:\-]?\s*([^\d:]+)", re.I)
CERTIFY_NAME = re.compile(
    r"certif(?:y|ied)\s*that\s*([A-Za-z .'-]{2,80}?)(?:\s*(?:son|daughter|s/o|d/o)\s*of\b|sonof\b|daughterof\b)",
    re.I,
)


def layout_names(text):
    text = " ".join(text.split())
    return {kind for kind, pattern in LAYOUTS.items() if re.search(pattern, text, re.I)}


def clean_name(raw):
    value = " ".join(raw.split()).strip(" .:-")
    # Split RapidOCR-fused tokens (e.g. "SelvanBalajiS" -> "Selvan Balaji S")
    value = re.sub(r"([a-z])([A-Z])", r"\1 \2", value)
    value = re.sub(r"\b(?:and\s*year\s*of\s*issue.*|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\s*\d{4}.*)$", "", value, flags=re.I)
    while True:
        stripped = HONORIFICS.sub("", value).strip(" .:-")
        if stripped == value:
            break
        value = stripped
    return " ".join(value.split())


def lines(page):
    groups = []
    for item in sorted(page, key=lambda d: d[0][1] + d[0][3]):
        box = item[0]
        center = (box[1] + box[3]) / 2
        if not groups or center - groups[-1][0] > max(5, (box[3] - box[1]) * 0.55):
            groups.append((center, []))
        groups[-1][1].append(item)
    for _, group in groups:
        group.sort(key=lambda d: d[0][0])
        yield " ".join(d[1] for d in group), min(d[2] for d in group), bounds(group)


def bounds(items):
    return [fn(d[0][i] for d in items) for i, fn in enumerate([min, min, max, max])]


def digit_words(words):
    compact = "".join(words.lower().split())
    tokens = DIGIT.findall(compact)
    if not 1 <= len(tokens) <= 4 or "".join(tokens) != compact:
        return None
    return int("".join(str(DIGITS.index(t)) for t in tokens))


def subject(label):
    if TOTAL.search(label):
        return "total"
    compact = re.sub(r"[^a-z]+", "", label.lower())
    return SUBJECTS.get(compact)


def _mark_header_spans(page):
    spans = []
    for box, text, _ in page:
        if TOTAL.search(text):
            continue
        match = re.search(r"\bmarks(?:\s*obtained\s*for\s*100)?", text, re.I)
        if not match:
            continue
        if re.fullmatch(r"marks(?:\s*obtained\s*for\s*100)?", text, re.I):
            spans.append(box)
        else:
            # Merged header box (e.g. "70/90 10/25 MARKS SESSION,YEARAND"): locate "MARKS" x-range proportionally.
            w = max(1, box[2] - box[0])
            n = max(1, len(text))
            x0 = box[0] + w * (match.start() / n)
            x1 = box[0] + w * (match.end() / n)
            spans.append([x0, box[1], x1, box[3]])
    return spans


def marks(page):
    headers = _mark_header_spans(page)
    has_components = any(re.search(r"\b(?:theory|practical|internal)\b", text, re.I) for _, text, _ in page)
    for box, text, score in page:
        cleaned = re.sub(r"\([^)]*\)\s*$", "", text).strip()
        cleaned = re.sub(r"\b\d{5,}\s*(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\s*\d{4}\b", "", cleaned, flags=re.I).strip()

        if TOTAL.search(cleaned):
            tot = re.search(r"\btotal(?:\s*marks)?\s*[:.\-]?\s*(\d{1,4})(?:\s+([a-z ]+))?\s*$", cleaned, re.I)
            if tot:
                val = int(tot[1])
                words = (tot[2] or "").strip()
                conflict = bool(words and DIGIT.search(words.lower()) and digit_words(words) != val)
                yield "total", val, score, box, conflict
                continue

        inline = re.fullmatch(r"([a-z _]+?)\s*[:\-]?\s*((?:\d{1,3}\s+)*\d{1,3})(?:\s+([a-z ]+))?", cleaned, re.I)
        if inline:
            label, num_str, words = inline.groups()
            key = subject(label)
            nums = [int(n) for n in num_str.split() if int(n) <= (1000 if key == "total" else 100)]
            if key and nums and (key == "total" or not has_components or any(box[0] <= h[0] <= box[2] for h in headers)):
                val = nums[-1]
                conflict = bool(words and DIGIT.search(words.lower()) and digit_words(words) != val)
                yield key, val, score, box, conflict
                continue

        key = subject(text)
        if not key:
            continue
        # The baseline of a subject can sit below its numeric cells on a slanted scan.
        row = sorted((item for item in page if item[0][0] >= box[2] and
                      abs(sum(item[0][1::2]) - sum(box[1::2])) <= 1.8 * max(box[3] - box[1], item[0][3] - item[0][1])),
                     key=lambda item: item[0][0])
        cap = 1000 if key == "total" else 100
        cells = [d for d in row if re.fullmatch(r"\d{1,4}", d[1]) and int(d[1]) <= cap]
        if key != "total" and has_components and not headers:
            continue
        if key != "total" and headers:
            cells = [d for d in cells if any(h[3] <= box[1] and
                     h[0] - 2 * (h[3] - h[1]) <= (d[0][0] + d[0][2]) / 2 <= h[2] + 2 * (h[3] - h[1]) for h in headers)]
        if not cells:
            continue
        cell = cells[-1]
        value = int(cell[1])
        words = [d for d in row if d[0][0] >= cell[0][2] and DIGIT.search(d[1].lower())]
        conflict = bool(words and digit_words(" ".join(d[1] for d in words)) != value)
        support = [(box, text, score), cell, *words]
        yield key, value, min(d[2] for d in support), bounds(support), conflict


def adjacent_name(page, box, above):
    # Accept just the next aligned line in the name area, never the whole address.
    candidates = []
    height = max(1, box[3] - box[1])
    for other, text, confidence in page:
        if confidence < 70:
            continue
        gap = box[1] - other[3] if above else other[1] - box[3]
        margin = 0 if above else (box[2] - box[0]) * 0.55
        cleaned = clean_name(text)
        if (-0.4 * height <= gap <= 1.8 * height and other[0] < box[2] and box[0] - margin < other[2]
                and cleaned and re.fullmatch(r"[A-Za-z][A-Za-z .'-]{1,79}", cleaned)
                and cleaned.lower() not in ("male", "female", "government of india")):
            candidates.append((other, cleaned, confidence))
    if above and candidates:
        nearest = max(item[0][3] for item in candidates)
        candidates = [item for item in candidates if nearest - item[0][3] <= height * 0.6]
    if len(candidates) == 1 and candidates[0][1]:
        return candidates[0]


def identity(kind, page):
    for box, text, score in page:
        name = NAME.fullmatch(text)
        if name and not re.search(r"name\s*of\s*(?:the\s*)?(?:candidate|school|father|mother)", text, re.I):
            cleaned = clean_name(name[1])
            if cleaned:
                yield "name", cleaned, score, box
        elif kind.startswith("marks") and re.search(r"name\s*of\s*(?:the\s*)?candidate", text, re.I):
            candidate = adjacent_name(page, box, above=False)
            if candidate:
                yield "name", candidate[1], min(score, candidate[2]), candidate[0]
        elif kind == "aadhaar":
            dob = re.search(r"\b(?:dob|date\s*of\s*birth)\s*[:\-]?\s*(\d{2})[/-](\d{2})[/-](\d{4})\b", text, re.I)
            if dob:
                yield "dob", "-".join(reversed(dob.groups())), score, box
                candidate = adjacent_name(page, box, above=True)
                if candidate and not NAME.fullmatch(candidate[1]):
                    yield "name", candidate[1], min(score, candidate[2]), candidate[0]
            # A spaced 16-digit virtual ID also contains two apparent 12-digit sequences.
            text = re.sub(r"(?<!\d)(?:\d{4}[ -]?){3}\d{4}(?!\d)", " ", text)
            for number in re.finditer(r"(?<!\d)[Xx\d]{4}[ -]?[Xx\d]{4}[ -]?(\d{4})(?!\d)", text):
                yield "last4", number[1], score, box
        elif kind == "community_certificate":
            cert_name = CERTIFY_NAME.search(text)
            if cert_name:
                cleaned = clean_name(cert_name[1])
                if cleaned:
                    yield "name", cleaned, score, box
            category = re.search(
                r"recognized\s*as\s*(?:a\s*)?(most\s*backward\s*class|backward\s*class|scheduled\s*caste|scheduled\s*tribe|denotified\s*communit(?:y|ies)|bc\s*\(?m\)?|mbc|bc|sc|st|oc)",
                text,
                re.I,
            )
            if category:
                code = COMMUNITY_CODES.get(re.sub(r"[^a-z]+", "", category[1].lower()), category[1].strip())
                yield "community", code, score, box
            else:
                community = re.fullmatch(r"(?:community|caste)\s*[:\-]\s*([^\d]+)", text, re.I)
                if not community:
                    community = re.search(r"\bbelongs\s*to\s*([A-Za-z .'-]{1,60}?)\s*communit", text, re.I)
                if community:
                    yield "community", community[1].strip(), score, box
        elif kind == "income_certificate":
            cert_name = CERTIFY_NAME.search(text)
            if cert_name:
                cleaned = clean_name(cert_name[1])
                if cleaned:
                    yield "name", cleaned, score, box
            income = re.search(
                r"annual\s*(?:family\s*)?income[^0-9]{0,40}(?:rs\.?|inr|₹)?\s*([\d,]{3,12})",
                text,
                re.I,
            )
            if income:
                yield "income", income[1].replace(",", ""), score, box


_VISION_CONFIDENCE = {"high": 95.0, "medium": 82.0, "low": 55.0}


def _vision_layout(expected_kind, doc_type, data):
    raw = str(doc_type or "").strip()
    low = raw.lower()
    if low in LAYOUTS:
        return low
    matches = layout_names(raw)
    if len(matches) == 1:
        return next(iter(matches))
    if expected_kind == "aadhaar" and ("id" in low or (not raw and (data.get("id_number") or data.get("date_of_birth")))):
        return "aadhaar"
    if expected_kind == "marks10" and ("10" in low or "sslc" in low or (not raw and isinstance(data.get("subjects"), dict) and data["subjects"])):
        return "marks10"
    if expected_kind == "marks12" and ("12" in low or "hsc" in low or (not raw and isinstance(data.get("subjects"), dict) and data["subjects"])):
        return "marks12"
    if expected_kind == "community_certificate" and ("communit" in low or (not raw and data.get("community_category"))):
        return "community_certificate"
    if expected_kind == "income_certificate" and ("income" in low or (not raw and data.get("annual_income") is not None)):
        return "income_certificate"
    return "unknown"


def _parse_int_mark(value, limit):
    if value is None or isinstance(value, bool):
        return None
    digits = re.sub(r"[^0-9]", "", str(value))
    if not digits:
        return None
    number = int(digits)
    return number if 0 <= number <= limit else None


_LOW_CONF_KEY_MAP = {
    "full_name": "name",
    "date_of_birth": "dob",
    "id_number": "last4",
    "community_category": "community",
    "caste_name": "community",
    "annual_income": "income",
    "total": "total",
}


def _vision_score(data):
    raw_num = data.get("confidence_score")
    if not isinstance(raw_num, bool) and raw_num is not None:
        try:
            val = float(raw_num)
            if 0 <= val <= 100:
                return val
        except (TypeError, ValueError):
            pass
    return _VISION_CONFIDENCE.get(str(data.get("confidence") or "").strip().lower(), 82.0)


def parse_vision_fields(expected_kind, item):
    """Map one Cloudflare Vision JSON result into (layout, confidence, fields, field_scores)."""
    if not isinstance(item, dict) or item.get("status") != "success" or not isinstance(item.get("data"), dict):
        return "unknown", None, {}, {}
    data = item["data"]
    score = _vision_score(data)
    layout = _vision_layout(expected_kind, data.get("document_type"), data)
    fields = {}

    name_raw = data.get("full_name")
    if name_raw:
        cleaned = clean_name(str(name_raw))
        if cleaned:
            fields["name"] = cleaned

    if layout == "aadhaar":
        dob_raw = str(data.get("date_of_birth") or "").strip()
        m = re.search(r"\b(\d{2})[/-](\d{2})[/-](\d{4})\b", dob_raw)
        if m:
            fields["dob"] = f"{m[3]}-{m[2]}-{m[1]}"
        else:
            m_iso = re.search(r"\b(\d{4})[/-](\d{2})[/-](\d{2})\b", dob_raw)
            if m_iso:
                fields["dob"] = f"{m_iso[1]}-{m_iso[2]}-{m_iso[3]}"
        id_raw = re.sub(r"[^0-9Xx]", "", str(data.get("id_number") or ""))
        if len(id_raw) in (4, 8, 12) and id_raw[-4:].isdigit():
            fields["last4"] = id_raw[-4:]

    elif layout == "community_certificate":
        cat_raw = str(data.get("community_category") or data.get("caste_name") or "").strip()
        if cat_raw:
            fields["community"] = COMMUNITY_CODES.get(re.sub(r"[^a-z]+", "", cat_raw.lower()), cat_raw)

    elif layout == "income_certificate":
        inc_raw = data.get("annual_income")
        if inc_raw is not None:
            digits = re.sub(r"[^0-9]", "", str(inc_raw).split(".")[0])
            if digits:
                fields["income"] = digits

    elif layout in ("marks10", "marks12"):
        total = _parse_int_mark(data.get("total"), 1200)
        if total is not None:
            fields["total"] = total
        subjects = data.get("subjects")
        if isinstance(subjects, dict):
            for raw_subj, raw_mark in subjects.items():
                canon = SUBJECTS.get(re.sub(r"[^a-z]+", "", str(raw_subj).lower()))
                mark = _parse_int_mark(raw_mark, 100)
                if canon and mark is not None:
                    fields[canon] = mark

    low_keys = set()
    low_raw = data.get("low_conf_fields")
    if isinstance(low_raw, list):
        for raw_key in low_raw:
            s = str(raw_key).strip()
            mapped = _LOW_CONF_KEY_MAP.get(s) or SUBJECTS.get(re.sub(r"[^a-z]+", "", s.lower()))
            low_keys.add(mapped or s)
    per_field = {}
    fc_raw = data.get("field_confidence")
    if isinstance(fc_raw, dict):
        for raw_key, raw_score in fc_raw.items():
            if isinstance(raw_score, bool) or raw_score is None:
                continue
            try:
                fval = float(raw_score)
            except (TypeError, ValueError):
                continue
            if 0 <= fval <= 100:
                s = str(raw_key).strip()
                mapped = _LOW_CONF_KEY_MAP.get(s) or SUBJECTS.get(re.sub(r"[^a-z]+", "", s.lower()))
                per_field[mapped or s] = fval
    field_scores = {}
    for k in fields:
        fscore = per_field.get(k, score)
        field_scores[k] = min(fscore, 75.0) if k in low_keys else fscore
    return layout, score, fields, field_scores


def parse_vision_result(expected_kind, item):
    """Map one Cloudflare Vision JSON result into (layout, confidence, fields)."""
    return parse_vision_fields(expected_kind, item)[:3]

