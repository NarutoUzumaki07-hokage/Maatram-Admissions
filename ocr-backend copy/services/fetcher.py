import hashlib
import os
import re
import socket
import warnings
from pathlib import Path

import pymupdf
import requests
from PIL import Image

from database.jobs import renew
from database import downloads
from progress import log

ROOT = Path(__file__).resolve().parents[1] / "var" / "ocr"
HOST = socket.gethostname()
LIMIT = 15 * 1024 * 1024


def validate(path):
    with path.open("rb") as f:
        pdf = f.read(5) == b"%PDF-"
    if pdf:
        with pymupdf.open(stream=path.read_bytes(), filetype="pdf") as doc:
            if doc.needs_pass or not 1 <= len(doc) <= 30:
                raise ValueError
    else:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(path, formats=["PNG", "JPEG", "WEBP"]) as image:
                image.verify()


def download(session, file_id, folder):
    if not file_id or not re.fullmatch(r"[A-Za-z0-9_-]{10,200}", file_id):
        raise ValueError
    url = "https://www.googleapis.com/drive/v3/files/" + file_id
    meta = session.get(url, params={"fields": "size,md5Checksum,headRevisionId",
                                    "supportsAllDrives": "true"}, timeout=20)
    meta.raise_for_status()
    data = meta.json()
    if not 0 < int(data.get("size", 0)) <= LIMIT or not data.get("headRevisionId"):
        raise ValueError
    tmp = folder / "download.part"
    checksum = hashlib.md5(usedforsecurity=False)
    with session.get(url, params={"alt": "media", "supportsAllDrives": "true"},
                     stream=True, timeout=45) as response:
        response.raise_for_status()
        with tmp.open("xb") as out:
            for chunk in response.iter_content(65536):
                if out.tell() + len(chunk) > LIMIT:
                    raise ValueError
                out.write(chunk)
                checksum.update(chunk)
    if tmp.stat().st_size != int(data["size"]) or checksum.hexdigest() != data.get("md5Checksum"):
        raise requests.RequestException("Drive revision changed or download incomplete")
    validate(tmp)
    tmp.rename(folder / "original")
    return data["headRevisionId"]


def fetch_one(db, session):
    job = downloads.claim(db, HOST)
    if not job:
        return False
    jid, app, _, file_id, attempt = job
    log.info("FETCH starting app=%d job=%d attempt=%d", app, jid, attempt)
    folder = ROOT / str(app) / str(jid) / str(attempt)
    status, revision, error = "available", None, None
    try:
        if folder.resolve() != folder:
            raise RuntimeError("Unexpected workspace link")
        folder.mkdir(parents=True, exist_ok=False, mode=0o700)
        with renew(db, jid, "fetch", attempt):
            if attempt > 4:
                raise requests.RequestException("Attempts exhausted")
            revision = download(session, file_id, folder)
    except requests.HTTPError as exc:
        code = exc.response.status_code
        status = {403: "denied", 404: "missing"}.get(code, "pending")
        if code == 403 and any(reason in exc.response.text for reason in
                               ("rateLimitExceeded", "userRateLimitExceeded", "downloadQuotaExceeded")):
            status = "pending"
        error = f"drive_{code}"
    except requests.RequestException:
        status, error = "pending", "transfer_failed"
    except (ValueError, pymupdf.FileDataError, Image.DecompressionBombError,
            Image.DecompressionBombWarning, SyntaxError, OSError) as exc:
        if isinstance(exc, OSError) and exc.errno:
            status, error = "pending", "storage_failed"
        else:
            status, error = "invalid", "invalid_file"

    return downloads.finish(db, job, status, revision, error)


def cleanup(db):
    if os.getenv("CLEANUP_ENABLED") != "1":
        return
    with db, db.cursor() as cur:
        for app, jid, attempt in downloads.cleanable(cur, HOST):
            folder = ROOT / str(app) / str(jid) / str(attempt)
            if folder.resolve() != folder:
                raise RuntimeError("Unexpected workspace link")
            try:
                for name in ("download.part", "original"):
                    (folder / name).unlink(missing_ok=True)
            except OSError:
                continue
            downloads.mark_deleted(cur, jid, attempt)
