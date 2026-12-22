"""Claim one local download, assess it and publish evidence atomically."""
import os
from time import monotonic

from database import evidence as repository
from database.jobs import record, renew
from services import fetcher, preprocessor, vision_client
from services.parser import LAYOUTS
from services.recognition import make_engine, read_document
from services.validation import assess, assess_hybrid, assess_vision, needs_ocr_fallback
from progress import log

_FALLBACK_ENGINE = None


def _env_bool(name, default=True):
    raw = os.getenv(name)
    return default if raw is None else raw.strip().lower() not in ("0", "false", "no")


def _get_ocr_engine(engine):
    global _FALLBACK_ENGINE
    if engine is not None:
        return engine
    if _FALLBACK_ENGINE is None:
        _FALLBACK_ENGINE = make_engine()
    return _FALLBACK_ENGINE


def _read_vision(path, app, kind):
    timings = {"render": 0.0, "preprocess": 0.0, "vision_api": 0.0}
    data_urls, valid_indexes, hints = [], [], []
    start = monotonic()
    for index, (rgb, embedded) in enumerate(preprocessor.images_rgb(path)):
        timings["render"] += monotonic() - start
        hints.append(embedded)
        prep_start = monotonic()
        encoded = preprocessor.prepare_vision_data_url(rgb)
        timings["preprocess"] += monotonic() - prep_start
        if encoded:
            valid_indexes.append(index)
            data_urls.append(encoded)
        start = monotonic()
    results = [{"doc_id": f"{app}_p{i + 1}", "status": "error", "error": "unreadable_page"} for i in range(len(hints))]
    if data_urls:
        api_start = monotonic()
        extracted = vision_client.extract_pages(app, data_urls, doc_kind=kind if kind in LAYOUTS else None)
        timings["vision_api"] += monotonic() - api_start
        for index, item in zip(valid_indexes, extracted, strict=True):
            results[index] = item
    return results, hints, {stage: round(value * 1000) for stage, value in timings.items()}


def process_one(db, engine):
    job = repository.claim(db, fetcher.HOST)
    if not job:
        return False
    jid, app, _, kind, revision, folder_id, attempt = job
    path = fetcher.ROOT / str(app) / str(jid) / str(folder_id) / "original"
    expected_kind = kind if kind in LAYOUTS else "unknown"
    use_vision = vision_client.is_configured()
    fallback_enabled = _env_bool("VISION_FALLBACK_ENABLED", True)
    threshold = float(os.getenv("VISION_FALLBACK_THRESHOLD", "80"))
    engine_used = "vision" if use_vision else "rapidocr"
    log.info("OCR starting app=%d job=%d expected=%s attempt=%d engine=%s",
             app, jid, expected_kind, attempt, engine_used)
    started = monotonic()
    error, quota_hit = None, False
    pages, vision_results, hints, timings = [], [], [], {}
    preview_expected = {}
    if use_vision and fallback_enabled:
        with db.cursor() as cur:
            preview_expected = repository.expectations(cur, app, kind)
    try:
        with renew(db, jid, "ocr", attempt):
            if path.resolve() != path:
                raise ValueError("Invalid file location")
            if attempt > 4:
                raise TimeoutError
            if use_vision:
                try:
                    vision_results, hints, timings = _read_vision(path, app, kind)
                    if fallback_enabled:
                        _, v_checks, v_score = assess_vision(kind, preview_expected, vision_results, hints)
                        if needs_ocr_fallback(v_checks, v_score, threshold):
                            pages, ocr_hints, ocr_timings = read_document(path, _get_ocr_engine(engine))
                            hints = ocr_hints or hints
                            timings["rapidocr_fallback"] = sum(ocr_timings.values())
                            engine_used = "vision+rapidocr"
                            log.info("OCR fallback app=%d job=%d vision_score=%s", app, jid, v_score)
                except vision_client.QuotaExceededError:
                    if fallback_enabled and _env_bool("VISION_FALLBACK_ON_QUOTA", True):
                        pages, hints, timings = read_document(path, _get_ocr_engine(engine))
                        engine_used = "rapidocr_quota_fallback"
                    else:
                        raise
            else:
                pages, hints, timings = read_document(path, engine)
    except vision_client.QuotaExceededError:
        quota_hit = True
        error = "QuotaExceededError"
    except Exception as exc:
        # Native decoders and OCR runtimes raise different exceptions. Never log document contents.
        error = type(exc).__name__

    db_start = monotonic()
    with db, db.cursor() as cur:
        if not repository.lock_current(cur, job):
            return True
        details = dict(job_id=jid, attempt=attempt, revision=revision, policy="v2", engine=engine_used,
                       duration_ms=round(1000 * (db_start - started)))
        if error and attempt < 4:
            repository.retry(cur, jid, attempt, error, delay=3600 if quota_hit else None)
            record(cur, app, "ocr", "quota_retry" if quota_hit else "retry_scheduled", details, error)
            log.warning("OCR retry app=%d job=%d error=%s", app, jid, error)
            return True

        expected = repository.expectations(cur, app, kind)
        validation_start = monotonic()
        if error:
            evidence, checks, score = [], [("document", "ocr_failed", None, None, None, None, None)], None
        elif engine_used == "rapidocr_quota_fallback":
            evidence, checks, score = assess(kind, expected, pages, hints)
        elif engine_used == "vision+rapidocr":
            evidence, checks, score = assess_hybrid(kind, expected, vision_results, pages, hints, threshold)
        elif use_vision:
            evidence, checks, score = assess_vision(kind, expected, vision_results, hints)
        else:
            evidence, checks, score = assess(kind, expected, pages, hints)
        validation_time = monotonic() - validation_start
        timings["validation"] = round(validation_time*1000)
        if kind == "marks12":
            repository.confirm_marks(cur, app, expected["total"], checks)
        state = repository.store(cur, job, evidence, checks, score, error)
        page_count = len(pages) if engine_used == "rapidocr_quota_fallback" else (len(vision_results) if use_vision else len(pages))
        details.update(confidence=score, pages=page_count, issues=sum(c[1] != "match" for c in checks),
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
