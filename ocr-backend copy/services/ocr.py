"""Claim one local download, assess it and publish evidence atomically."""
from time import monotonic

from database import evidence as repository
from database.jobs import record, renew
from services import fetcher
from services.parser import LAYOUTS
from services.recognition import read_document
from services.validation import assess
from progress import log


def process_one(db, engine):
    job = repository.claim(db, fetcher.HOST)
    if not job:
        return False
    jid, app, _, kind, revision, folder_id, attempt = job
    path = fetcher.ROOT / str(app) / str(jid) / str(folder_id) / "original"
    expected_kind = kind if kind in LAYOUTS else "unknown"
    log.info("OCR starting app=%d job=%d expected=%s attempt=%d", app, jid, expected_kind, attempt)
    started = monotonic()
    error = None
    pages, hints, timings = [], [], {}
    try:
        with renew(db, jid, "ocr", attempt):
            if path.resolve() != path:
                raise ValueError("Invalid file location")
            if attempt > 4:
                raise TimeoutError
            pages, hints, timings = read_document(path, engine)
    except Exception as exc:
        # Native decoders and OCR runtimes raise different exceptions. Never log document contents.
        error = type(exc).__name__

    db_start = monotonic()
    with db, db.cursor() as cur:
        if not repository.lock_current(cur, job):
            return True
        details = dict(job_id=jid, attempt=attempt, revision=revision, policy="v2",
                       duration_ms=round(1000 * (db_start - started)))
        if error and attempt < 4:
            repository.retry(cur, jid, attempt, error)
            record(cur, app, "ocr", "retry_scheduled", details, error)
            log.warning("OCR retry app=%d job=%d error=%s", app, jid, error)
            return True

        expected = repository.expectations(cur, app, kind)
        validation_start = monotonic()
        if error:
            evidence, checks, score = [], [("document", "ocr_failed", None, None, None, None, None)], None
        else:
            evidence, checks, score = assess(kind, expected, pages, hints)
        validation_time = monotonic() - validation_start
        timings["validation"] = round(validation_time*1000)
        if kind == "marks12":
            repository.confirm_marks(cur, app, expected["total"], checks)
        state = repository.store(cur, job, evidence, checks, score, error)
        details.update(confidence=score, pages=len(pages), issues=sum(c[1] != "match" for c in checks),
                       stage_ms=timings)
        record(cur, app, "ocr", "ocr_failed" if error else "assessed", details, error)
    finished = monotonic()
    timings["database"] = round((finished - db_start - validation_time)*1000)
    layouts = ",".join(sorted({page[0] for page in evidence})) or "unreadable"
    flags = ",".join(sorted({c[1] for c in checks if c[1] != "match"})) or "none"
    log.info("OCR %s app=%d job=%d expected=%s detected=%s confidence=%s flags=%s ocr_state=%s duration_ms=%d stage_ms=%s",
             "failed" if error else "assessed", app, jid, expected_kind, layouts,
             f"{score:.1f}" if score is not None else "unknown", flags, state, round((finished-started)*1000), timings)
    return True
