"""
Maatram OCR Validation Engine — Block 4: OCR Reader Worker (RapidOCR / PaddleOCR ONNX).

Receives readable preprocessed page images from Block 3 via stdin JSON,
extracts raw text, bounding boxes, and per-detection confidence scores without
interpreting or modifying the recognized text, and saves immutable raw OCR JSON
files for Block 5 (Parser & Validator).
"""

from __future__ import annotations

import json
import os
import re
import sys
import time
from pathlib import Path
from typing import Any

from PIL import Image
from rapidocr_onnxruntime import RapidOCR

DEFAULT_LOW_CONF_THRESHOLD = float(os.environ.get("OCR_LOW_CONF_THRESHOLD", "80.0"))


def sanitize_token(value: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9._-]", "_", value or "")[:80]
    return cleaned or "doc"


def normalize_bbox(poly: list[list[float]]) -> list[int]:
    xs = [float(pt[0]) for pt in poly]
    ys = [float(pt[1]) for pt in poly]
    return [int(round(min(xs))), int(round(min(ys))), int(round(max(xs))), int(round(max(ys)))]


def run_ocr_on_page(
    ocr: RapidOCR,
    page: dict[str, Any],
    output_root: Path,
    low_conf_threshold: float,
) -> dict[str, Any]:
    started = time.monotonic()
    doc_id = page["doc_id"]
    applicant_id = page.get("applicant_id") or "unassigned"
    page_number = int(page["page_number"])
    source_ref = page["source_file_reference"]
    image_path = Path(page["image_path"])

    if not image_path.exists() or not image_path.is_file():
        return {
            "ok": False,
            "error": f"Preprocessed image not found: {image_path}",
            "duration_ms": int((time.monotonic() - started) * 1000),
        }

    try:
        with Image.open(image_path) as im:
            img_w, img_h = im.size

        result, _ = ocr(str(image_path))
        detections: list[dict[str, Any]] = []
        conf_sum = 0.0
        low_conf_count = 0

        for entry in result or []:
            poly, text, score = entry[0], str(entry[1]), float(entry[2])
            conf_pct = round(score * 100.0, 2)
            conf_sum += conf_pct
            if conf_pct < low_conf_threshold:
                low_conf_count += 1
            detections.append(
                {
                    "text": text,
                    "confidence": conf_pct,
                    "bbox": normalize_bbox(poly),
                    "low_confidence": conf_pct < low_conf_threshold,
                }
            )

        avg_conf = round(conf_sum / len(detections), 2) if detections else 0.0
        full_text = "\n".join(d["text"] for d in detections)

        raw_payload = {
            "applicant_id": page.get("applicant_id"),
            "source_file_reference": source_ref,
            "page_number": page_number,
            "engine": "rapidocr-paddleocr",
            "image_width": img_w,
            "image_height": img_h,
            "low_conf_threshold": low_conf_threshold,
            "average_confidence": avg_conf,
            "detection_count": len(detections),
            "low_confidence_count": low_conf_count,
            "full_text": full_text,
            "detections": detections,
        }

        app_dir = output_root / sanitize_token(applicant_id)
        app_dir.mkdir(parents=True, exist_ok=True)
        out_path = app_dir / f"{sanitize_token(doc_id)}_p{page_number}.json"
        out_path.write_text(json.dumps(raw_payload, indent=2, ensure_ascii=False), encoding="utf-8")

        return {
            "ok": True,
            "raw_json_path": str(out_path),
            "image_width": img_w,
            "image_height": img_h,
            "average_confidence": avg_conf,
            "detection_count": len(detections),
            "low_confidence_count": low_conf_count,
            "full_text": full_text,
            "duration_ms": int((time.monotonic() - started) * 1000),
        }
    except Exception as exc:
        return {
            "ok": False,
            "error": str(exc) or "OCR execution failed",
            "duration_ms": int((time.monotonic() - started) * 1000),
        }


def main() -> int:
    raw = sys.stdin.read().strip()
    if not raw:
        print(json.dumps({"ok": False, "error": "Empty OCR payload on stdin"}))
        return 1

    payload = json.loads(raw)
    output_root = Path(payload.get("output_dir", "ocr_results")).resolve()
    low_conf_threshold = float(payload.get("low_conf_threshold", DEFAULT_LOW_CONF_THRESHOLD))
    ocr = RapidOCR()

    results: dict[str, Any] = {}
    for page in payload.get("pages", []):
        key = f"{page['doc_id']}::p{page['page_number']}"
        results[key] = run_ocr_on_page(ocr, page, output_root, low_conf_threshold)

    print(json.dumps({"ok": True, "results": results}))
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as exc:
        print(json.dumps({"ok": False, "error": str(exc)}))
        sys.exit(1)
