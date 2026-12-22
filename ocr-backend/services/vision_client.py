"""HTTP client for the Cloudflare Workers AI Vision OCR microservice."""
import os

import requests


class QuotaExceededError(RuntimeError):
    """Raised when the Cloudflare Workers AI free daily Neuron cap is reached."""


def is_configured():
    return bool(os.getenv("CLOUDFLARE_OCR_WORKER_URL", "").strip())


def extract_pages(applicant_id, page_data_urls, doc_kind=None, session=None):
    base_url = os.getenv("CLOUDFLARE_OCR_WORKER_URL", "").strip().rstrip("/")
    if not base_url:
        raise ValueError("CLOUDFLARE_OCR_WORKER_URL is not configured")

    headers = {"Content-Type": "application/json"}
    secret = os.getenv("CLOUDFLARE_API_SECRET", "").strip()
    if secret:
        headers["X-API-Key"] = secret

    client = session or requests
    results = []
    # Respect Worker limit of max 5 images per POST /api/extract call.
    for start in range(0, len(page_data_urls), 5):
        chunk = page_data_urls[start:start + 5]
        payload = {
            "applicant_id": str(applicant_id),
            "documents": [
                {
                    "doc_id": f"{applicant_id}_p{start + idx + 1}",
                    **({"doc_kind": doc_kind} if doc_kind else {}),
                    "image_data_url": data_url,
                }
                for idx, data_url in enumerate(chunk)
            ],
        }
        response = client.post(f"{base_url}/api/extract", headers=headers, json=payload, timeout=45)
        if response.status_code == 429:
            raise QuotaExceededError("DAILY_FREE_QUOTA_EXCEEDED")
        response.raise_for_status()
        body = response.json()
        items = body.get("results")
        if not isinstance(items, list) or len(items) != len(chunk):
            raise ValueError("Unexpected Cloudflare OCR Worker response shape")
        results.extend(items)
    return results
