"""
Maatram OCR Validation Engine — Block 2: Python Playwright Chrome Drive Worker.

Reads a JSON job payload from stdin, launches Google Chrome with a persistent
user profile, downloads Google Drive documents through the browser, validates
file existence/format/MIME/size, and writes a JSON result payload to stdout.
"""

from __future__ import annotations

import json
import mimetypes
import os
import re
import sys
import time
from pathlib import Path
from typing import Any

from playwright.sync_api import TimeoutError as PlaywrightTimeoutError
from playwright.sync_api import sync_playwright

ALLOWED_MIME_TYPES = {
    "application/pdf",
    "image/jpeg",
    "image/jpg",
    "image/png",
    "image/webp",
}
MAX_DOCUMENT_BYTES = 15 * 1024 * 1024

MISSING_PATTERNS = (
    "page not found",
    "sorry, the file you have requested does not exist",
    "file is in owner's trash",
    "the file you requested has been deleted",
    "error 404",
)
PERMISSION_PATTERNS = (
    "you need access",
    "request access",
    "you don't have permission",
    "permission denied",
)
EXPIRED_PATTERNS = (
    "link has expired",
    "no longer available",
    "file is unavailable",
)
TRANSIENT_PATTERNS = (
    "quota exceeded",
    "too many users have viewed or downloaded",
    "try again later",
    "temporarily unavailable",
)


class WorkerDocError(Exception):
    def __init__(self, message: str, status_code: int = 500, retryable: bool = False):
        super().__init__(message)
        self.status_code = status_code
        self.retryable = retryable


def sanitize_filename(name: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9._-]", "_", name or "")[:80]
    return cleaned or "document"


def detect_mime_type(file_path: Path, filename: str) -> str:
    """Validate file magic bytes first so saved HTML error pages are rejected."""
    with file_path.open("rb") as fh:
        header = fh.read(32)

    if header.startswith(b"%PDF-"):
        return "application/pdf"
    if header.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if header.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if len(header) >= 12 and header[:4] == b"RIFF" and header[8:12] == b"WEBP":
        return "image/webp"

    head_lower = header.lstrip().lower()
    if head_lower.startswith((b"<!doctype", b"<html", b"<head", b"<script")):
        return "text/html"

    guessed, _ = mimetypes.guess_type(filename)
    return (guessed or "application/octet-stream").lower()


def validate_downloaded_file(file_path: Path, filename: str) -> tuple[str, int]:
    if not file_path.exists() or not file_path.is_file():
        raise WorkerDocError("Downloaded file does not exist on disk", status_code=500, retryable=True)

    size_bytes = file_path.stat().st_size
    if size_bytes <= 0 or size_bytes > MAX_DOCUMENT_BYTES:
        raise WorkerDocError(
            f"Invalid file size ({size_bytes} bytes; max {MAX_DOCUMENT_BYTES} bytes)",
            status_code=413,
            retryable=False,
        )

    mime_type = detect_mime_type(file_path, filename)
    if mime_type not in ALLOWED_MIME_TYPES:
        raise WorkerDocError(
            f"Unsupported MIME type '{mime_type}'",
            status_code=415,
            retryable=False,
        )

    return mime_type, size_bytes


def wait_for_google_signin(page: Any, headless: bool, timeout_sec: int) -> None:
    if "accounts.google.com" not in page.url:
        return
    if headless:
        raise WorkerDocError(
            "Google sign-in required. Click 'Sign in with Chrome' to authenticate the persistent profile.",
            status_code=403,
            retryable=False,
        )

    print("[worker] Waiting for manual Google sign-in in Chrome...", file=sys.stderr, flush=True)
    deadline = time.monotonic() + timeout_sec
    while time.monotonic() < deadline:
        if "drive.google.com" in page.url and "accounts.google.com" not in page.url:
            return
        page.wait_for_timeout(1000)

    raise WorkerDocError(
        "Timed out waiting for manual Google sign-in in Chrome.",
        status_code=403,
        retryable=False,
    )


def check_drive_page_errors(page: Any) -> None:
    try:
        body_text = (page.inner_text("body") or "")[:3000].lower()
        title_text = (page.title() or "").lower()
    except Exception:
        return

    combined = f"{title_text}\n{body_text}"
    if any(p in combined for p in MISSING_PATTERNS):
        raise WorkerDocError("File not found or deleted on Google Drive", status_code=404, retryable=False)
    if any(p in combined for p in PERMISSION_PATTERNS):
        raise WorkerDocError("Permission denied: private Google Drive link", status_code=403, retryable=False)
    if any(p in combined for p in EXPIRED_PATTERNS):
        raise WorkerDocError("Google Drive link has expired or is unavailable", status_code=404, retryable=False)
    if any(p in combined for p in TRANSIENT_PATTERNS):
        raise WorkerDocError("Google Drive temporary download quota/availability error", status_code=503, retryable=True)


def trigger_drive_download(
    page: Any,
    file_id: str,
    dest_dir: Path,
    applicant_id: str,
    category: str,
    fallback_name: str | None,
    headless: bool,
    auth_timeout_sec: int,
) -> tuple[Path, str]:
    download = None
    uc_url = f"https://drive.google.com/uc?export=download&id={file_id}"

    # Fast path: direct download URL skips heavy Drive viewer UI
    try:
        with page.expect_download(timeout=8000) as dl_info:
            page.goto(uc_url, wait_until="domcontentloaded", timeout=20000)
        download = dl_info.value
    except PlaywrightTimeoutError:
        if "accounts.google.com" in page.url:
            wait_for_google_signin(page, headless, auth_timeout_sec)
            with page.expect_download(timeout=10000) as dl_info:
                page.goto(uc_url, wait_until="domcontentloaded", timeout=20000)
            download = dl_info.value
        else:
            check_drive_page_errors(page)
            confirm = page.locator(
                "#uc-download-link, form#download-form button[type='submit'], input[type='submit']"
            ).first
            if confirm.is_visible(timeout=1500):
                with page.expect_download(timeout=20000) as dl_info:
                    confirm.click()
                download = dl_info.value

    # Fallback: Drive viewer Download button
    if download is None:
        view_url = f"https://drive.google.com/file/d/{file_id}/view"
        page.goto(view_url, wait_until="domcontentloaded", timeout=20000)
        page.wait_for_timeout(800)
        if "accounts.google.com" in page.url:
            wait_for_google_signin(page, headless, auth_timeout_sec)
            page.goto(view_url, wait_until="domcontentloaded", timeout=20000)
            page.wait_for_timeout(800)
        check_drive_page_errors(page)
        for selector in (
            '[aria-label="Download"]',
            '[data-tooltip="Download"]',
            'button[aria-label*="Download"]',
        ):
            locator = page.locator(selector).first
            try:
                if locator.is_visible(timeout=1200):
                    with page.expect_download(timeout=20000) as dl_info:
                        locator.click()
                    download = dl_info.value
                    break
            except Exception:
                download = None

    if download is None:
        raise WorkerDocError("Could not trigger browser download from Google Drive", status_code=500, retryable=True)

    suggested = sanitize_filename(download.suggested_filename or fallback_name or f"{file_id}")
    target_dir = dest_dir / sanitize_filename(applicant_id) / sanitize_filename(category)
    target_dir.mkdir(parents=True, exist_ok=True)
    dest_path = target_dir / suggested
    download.save_as(str(dest_path))
    return dest_path, suggested


def fetch_one_document(
    page: Any,
    doc: dict[str, Any],
    download_dir: Path,
    headless: bool,
    auth_timeout_sec: int,
    max_retries: int,
) -> dict[str, Any]:
    file_id = doc["file_id"]
    applicant_id = doc.get("applicant_id", "unknown")
    category = doc.get("category", "document")
    fallback_name = doc.get("original_filename")

    last_err: WorkerDocError | None = None
    for attempt in range(1, max_retries + 1):
        started = time.monotonic()
        dest_path: Path | None = None
        try:
            dest_path, filename = trigger_drive_download(
                page=page,
                file_id=file_id,
                dest_dir=download_dir,
                applicant_id=applicant_id,
                category=category,
                fallback_name=fallback_name,
                headless=headless,
                auth_timeout_sec=auth_timeout_sec,
            )
            mime_type, size_bytes = validate_downloaded_file(dest_path, filename)

            return {
                "ok": True,
                "local_path": str(dest_path),
                "filename": filename,
                "mime_type": mime_type,
                "size_bytes": size_bytes,
                "attempts": attempt,
                "duration_ms": int((time.monotonic() - started) * 1000),
            }
        except WorkerDocError as err:
            if dest_path and dest_path.exists():
                dest_path.unlink(missing_ok=True)
            last_err = err
            if not err.retryable or attempt >= max_retries:
                break
            time.sleep(0.4 * attempt)
        except PlaywrightTimeoutError as err:
            if dest_path and dest_path.exists():
                dest_path.unlink(missing_ok=True)
            last_err = WorkerDocError(f"Browser navigation/download timed out: {err}", status_code=504, retryable=True)
            if attempt >= max_retries:
                break
            time.sleep(0.4 * attempt)
        except Exception as err:
            if dest_path and dest_path.exists():
                dest_path.unlink(missing_ok=True)
            last_err = WorkerDocError(str(err) or "Unexpected Playwright error", status_code=500, retryable=True)
            if attempt >= max_retries:
                break
            time.sleep(0.4 * attempt)

    assert last_err is not None
    return {
        "ok": False,
        "status_code": last_err.status_code,
        "error_code": str(last_err.status_code),
        "error_message": str(last_err),
        "attempts": max_retries if last_err.retryable else 1,
        "duration_ms": 0,
    }


def main() -> int:
    raw = sys.stdin.read().strip()
    if not raw:
        print(json.dumps({"ok": False, "error": "Empty worker payload on stdin"}))
        return 1

    payload = json.loads(raw)
    mode = payload.get("mode", "fetch")
    profile_dir = Path(payload.get("profile_dir", ".chrome-profile")).resolve()
    download_dir = Path(payload.get("download_dir", ".fetcher-tmp")).resolve()
    headless = bool(payload.get("headless", False))
    max_retries = max(1, int(payload.get("max_retries", 3)))
    auth_timeout_sec = max(15, int(payload.get("auth_timeout_sec", 180)))

    profile_dir.mkdir(parents=True, exist_ok=True)
    download_dir.mkdir(parents=True, exist_ok=True)

    with sync_playwright() as p:
        context = p.chromium.launch_persistent_context(
            user_data_dir=str(profile_dir),
            channel="chrome",
            headless=headless if mode == "fetch" else False,
            accept_downloads=True,
            args=["--disable-blink-features=AutomationControlled"],
        )
        try:
            page = context.pages[0] if context.pages else context.new_page()

            if mode == "auth":
                page.goto("https://drive.google.com/drive/my-drive", wait_until="domcontentloaded", timeout=30000)
                page.wait_for_timeout(1200)
                wait_for_google_signin(page, headless=False, timeout_sec=auth_timeout_sec)
                print(json.dumps({"ok": True, "authenticated": True, "profile_dir": str(profile_dir)}))
                return 0

            documents = payload.get("documents", [])
            results: dict[str, Any] = {}
            for doc in documents:
                results[doc["document_id"]] = fetch_one_document(
                    page=page,
                    doc=doc,
                    download_dir=download_dir,
                    headless=headless,
                    auth_timeout_sec=auth_timeout_sec,
                    max_retries=max_retries,
                )

            print(json.dumps({"ok": True, "results": results}))
            return 0
        finally:
            context.close()


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as exc:
        print(json.dumps({"ok": False, "error": str(exc)}))
        sys.exit(1)
