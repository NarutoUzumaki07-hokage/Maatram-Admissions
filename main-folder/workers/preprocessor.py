"""
Maatram OCR Validation Engine — Block 3: Python Preprocessor Worker.

Consumes local document paths (PDFs, screenshots, images) from stdin JSON,
renders PDF pages via PyMuPDF, applies OpenCV/Pillow preprocessing
(orientation/skew correction, grayscale, denoise, adaptive threshold, border
crop, standard-width scaling), checks readability (blur + resolution), and
saves cleaned PNGs separately without modifying original files.
"""

from __future__ import annotations

import json
import os
import re
import sys
import time
from pathlib import Path
from typing import Any

import cv2
import fitz  # PyMuPDF
import numpy as np
from PIL import Image, ImageOps

DEFAULT_TARGET_WIDTH = int(os.environ.get("PREPROCESSOR_TARGET_WIDTH", "1600"))
DEFAULT_MIN_BLUR_VAR = float(os.environ.get("PREPROCESSOR_MIN_BLUR_VAR", "45.0"))
DEFAULT_MIN_WIDTH = int(os.environ.get("PREPROCESSOR_MIN_WIDTH", "400"))
DEFAULT_MIN_HEIGHT = int(os.environ.get("PREPROCESSOR_MIN_HEIGHT", "300"))
DEFAULT_PDF_DPI = int(os.environ.get("PREPROCESSOR_PDF_DPI", "200"))


def sanitize_token(value: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9._-]", "_", value or "")[:80]
    return cleaned or "doc"


def deskew_image(gray: np.ndarray) -> np.ndarray:
    """Correct small skew angles (-15 to +15 deg) without distorting upright scans."""
    inv = cv2.bitwise_not(gray)
    _, thresh = cv2.threshold(inv, 0, 255, cv2.THRESH_BINARY | cv2.THRESH_OTSU)
    coords = np.column_stack(np.where(thresh > 0))
    if len(coords) < 200:
        return gray

    angle = cv2.minAreaRect(coords)[-1]
    if angle < -45:
        angle = -(90 + angle)
    else:
        angle = -angle

    # Ignore tiny jitter or large 90-deg false positives
    if abs(angle) < 0.4 or abs(angle) > 15.0:
        return gray

    h, w = gray.shape[:2]
    center = (w // 2, h // 2)
    mat = cv2.getRotationMatrix2D(center, angle, 1.0)
    return cv2.warpAffine(gray, mat, (w, h), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)


def crop_borders(binary_or_gray: np.ndarray, pad: int = 16) -> np.ndarray:
    """Crop unnecessary outer white margins around document content."""
    inv = cv2.bitwise_not(binary_or_gray)
    coords = cv2.findNonZero(inv)
    if coords is None:
        return binary_or_gray
    x, y, w, h = cv2.boundingRect(coords)
    img_h, img_w = binary_or_gray.shape[:2]
    if w < img_w * 0.1 or h < img_h * 0.1:
        return binary_or_gray
    x0 = max(0, x - pad)
    y0 = max(0, y - pad)
    x1 = min(img_w, x + w + pad)
    y1 = min(img_h, y + h + pad)
    return binary_or_gray[y0:y1, x0:x1]


def scale_to_width(img: np.ndarray, target_width: int) -> np.ndarray:
    h, w = img.shape[:2]
    if w <= 0 or target_width <= 0 or w == target_width:
        return img
    ratio = target_width / float(w)
    new_h = max(1, int(round(h * ratio)))
    interp = cv2.INTER_AREA if ratio < 1.0 else cv2.INTER_CUBIC
    return cv2.resize(img, (target_width, new_h), interpolation=interp)


def preprocess_bgr_image(
    bgr: np.ndarray,
    target_width: int,
    min_blur_var: float,
    min_width: int,
    min_height: int,
) -> tuple[np.ndarray, dict[str, Any]]:
    orig_h, orig_w = bgr.shape[:2]

    # 1. Grayscale
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)

    # 2. Readability check on original grayscale before thresholding
    blur_var = float(cv2.Laplacian(gray, cv2.CV_64F).var())
    too_small = orig_w < min_width or orig_h < min_height
    too_blurry = blur_var < min_blur_var

    # 3. Skew correction
    deskewed = deskew_image(gray)

    # 4. Noise removal
    denoised = cv2.fastNlMeansDenoising(deskewed, None, h=10, templateWindowSize=7, searchWindowSize=21)

    # 5. Adaptive thresholding for uneven phone lighting
    thresh = cv2.adaptiveThreshold(
        denoised,
        255,
        cv2.ADAPTIVE_THRESH_GAUSSIAN_C,
        cv2.THRESH_BINARY,
        31,
        11,
    )

    # 6. Crop outer borders
    cropped = crop_borders(thresh)

    # 7. Scale to configurable standard width
    scaled = scale_to_width(cropped, target_width)
    out_h, out_w = scaled.shape[:2]

    # 8. Extract visual layout features (never uses filename) for Block 4/ML
    inv_scaled = cv2.bitwise_not(scaled)
    h_kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (max(20, out_w // 25), 1))
    v_kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (1, max(20, out_h // 25)))
    h_lines = cv2.morphologyEx(inv_scaled, cv2.MORPH_OPEN, h_kernel)
    v_lines = cv2.morphologyEx(inv_scaled, cv2.MORPH_OPEN, v_kernel)
    line_pixels = int(cv2.countNonZero(cv2.bitwise_or(h_lines, v_lines)))
    table_line_density = round(line_pixels / float(max(1, out_w * out_h)), 5)
    aspect_ratio = round(orig_w / float(max(1, orig_h)), 3)

    qr_detected = False
    try:
        has_qr, _ = cv2.QRCodeDetector().detect(gray)
        qr_detected = bool(has_qr)
    except Exception:
        qr_detected = False

    if aspect_ratio > 1.15:
        layout_hint = "id_card"
    elif table_line_density >= 0.008:
        layout_hint = "tabular_marksheet"
    else:
        layout_hint = "certificate_portrait"

    reasons: list[str] = []
    if too_small:
        reasons.append(f"Image resolution too small ({orig_w}x{orig_h}; min {min_width}x{min_height})")
    if too_blurry:
        reasons.append(f"Image too blurry (variance {blur_var:.1f} < {min_blur_var:.1f})")

    verdict = "UNREADABLE" if reasons else "READABLE"
    return scaled, {
        "original_width": orig_w,
        "original_height": orig_h,
        "output_width": out_w,
        "output_height": out_h,
        "blur_variance": round(blur_var, 2),
        "readability_status": verdict,
        "readability_reasons": reasons,
        "layout_features": {
            "aspect_ratio": aspect_ratio,
            "table_line_density": table_line_density,
            "qr_detected": qr_detected,
            "layout_hint": layout_hint,
        },
    }


def load_pages_as_bgr(source_path: Path, dpi: int) -> list[np.ndarray]:
    ext = source_path.suffix.lower()
    if ext == ".pdf":
        pages: list[np.ndarray] = []
        with fitz.open(str(source_path)) as pdf:
            for page in pdf:
                pix = page.get_pixmap(dpi=dpi, alpha=False)
                arr = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, pix.n)
                if pix.n == 3:
                    pages.append(cv2.cvtColor(arr, cv2.COLOR_RGB2BGR))
                else:
                    pages.append(cv2.cvtColor(arr, cv2.COLOR_GRAY2BGR))
        return pages

    # Image / screenshot: apply EXIF orientation via Pillow first
    with Image.open(source_path) as pil_img:
        oriented = ImageOps.exif_transpose(pil_img).convert("RGB")
        rgb = np.array(oriented)
        return [cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)]


def process_document(
    doc: dict[str, Any],
    output_root: Path,
    target_width: int,
    min_blur_var: float,
    min_width: int,
    min_height: int,
    pdf_dpi: int,
) -> dict[str, Any]:
    started = time.monotonic()
    doc_id = doc["doc_id"]
    applicant_id = doc.get("applicant_id") or "unassigned"
    source_path = Path(doc["source_path"])

    if not source_path.exists() or not source_path.is_file():
        return {
            "ok": False,
            "error": f"Source file not found: {source_path}",
            "pages": [],
            "page_count": 0,
            "readability_verdict": "UNREADABLE",
            "duration_ms": int((time.monotonic() - started) * 1000),
        }

    try:
        bgr_pages = load_pages_as_bgr(source_path, pdf_dpi)
        if not bgr_pages:
            return {
                "ok": False,
                "error": "Document contains 0 pages",
                "pages": [],
                "page_count": 0,
                "readability_verdict": "UNREADABLE",
                "duration_ms": int((time.monotonic() - started) * 1000),
            }

        app_dir = output_root / sanitize_token(applicant_id)
        app_dir.mkdir(parents=True, exist_ok=True)
        base_token = sanitize_token(doc_id)

        page_results: list[dict[str, Any]] = []
        any_unreadable = False

        for idx, bgr in enumerate(bgr_pages, start=1):
            cleaned, metrics = preprocess_bgr_image(
                bgr=bgr,
                target_width=target_width,
                min_blur_var=min_blur_var,
                min_width=min_width,
                min_height=min_height,
            )
            out_file = app_dir / f"{base_token}_p{idx}.png"
            cv2.imwrite(str(out_file), cleaned)
            if metrics["readability_status"] != "READABLE":
                any_unreadable = True

            page_results.append(
                {
                    "page_number": idx,
                    "cleaned_image_path": str(out_file),
                    **metrics,
                }
            )

        return {
            "ok": True,
            "pages": page_results,
            "page_count": len(page_results),
            "readability_verdict": "UNREADABLE" if any_unreadable else "READABLE",
            "duration_ms": int((time.monotonic() - started) * 1000),
        }
    except Exception as exc:
        return {
            "ok": False,
            "error": str(exc) or "Preprocessing failed",
            "pages": [],
            "page_count": 0,
            "readability_verdict": "UNREADABLE",
            "duration_ms": int((time.monotonic() - started) * 1000),
        }


def main() -> int:
    raw = sys.stdin.read().strip()
    if not raw:
        print(json.dumps({"ok": False, "error": "Empty preprocessor payload on stdin"}))
        return 1

    payload = json.loads(raw)
    output_root = Path(payload.get("output_dir", "preprocessed")).resolve()
    target_width = int(payload.get("target_width", DEFAULT_TARGET_WIDTH))
    min_blur_var = float(payload.get("min_blur_var", DEFAULT_MIN_BLUR_VAR))
    min_width = int(payload.get("min_width", DEFAULT_MIN_WIDTH))
    min_height = int(payload.get("min_height", DEFAULT_MIN_HEIGHT))
    pdf_dpi = int(payload.get("pdf_dpi", DEFAULT_PDF_DPI))

    results: dict[str, Any] = {}
    for doc in payload.get("documents", []):
        results[doc["doc_id"]] = process_document(
            doc=doc,
            output_root=output_root,
            target_width=target_width,
            min_blur_var=min_blur_var,
            min_width=min_width,
            min_height=min_height,
            pdf_dpi=pdf_dpi,
        )

    print(json.dumps({"ok": True, "results": results}))
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as exc:
        print(json.dumps({"ok": False, "error": str(exc)}))
        sys.exit(1)
