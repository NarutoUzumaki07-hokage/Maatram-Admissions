"""Render one page at a time. Coordinates refer to the upright, scaled page."""
import base64
import io

import cv2
import numpy as np
import pymupdf
from PIL import Image, ImageOps

from services.parser import layout_names


def images(path):
    with path.open("rb") as source:
        pdf = source.read(5) == b"%PDF-"
    if pdf:
        with pymupdf.open(stream=path.read_bytes(), filetype="pdf") as doc:
            for page in doc:
                scale = min(200 / 72, 2000 / max(page.rect.width, page.rect.height, 1))
                pix = page.get_pixmap(matrix=pymupdf.Matrix(scale, scale), colorspace=pymupdf.csGRAY)
                gray = np.frombuffer(pix.samples, np.uint8).reshape(pix.height, pix.width)
                # Embedded text can contradict the visible page. It cannot verify a field.
                yield gray, layout_names(page.get_text("text"))
    else:
        with Image.open(path) as image:
            if image.width * image.height > 40_000_000 or getattr(image, "n_frames", 1) != 1:
                raise ValueError("Unsupported image dimensions")
            yield np.asarray(ImageOps.exif_transpose(image).convert("L")), set()


def images_rgb(path):
    """Render upright RGB PIL Images up to 2000px so margin crop runs before Vision scaling."""
    with path.open("rb") as source:
        pdf = source.read(5) == b"%PDF-"
    if pdf:
        with pymupdf.open(stream=path.read_bytes(), filetype="pdf") as doc:
            for page in doc:
                scale = min(200 / 72, 2000 / max(page.rect.width, page.rect.height, 1))
                pix = page.get_pixmap(matrix=pymupdf.Matrix(scale, scale), colorspace=pymupdf.csRGB)
                rgb = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
                yield rgb, layout_names(page.get_text("text"))
    else:
        with Image.open(path) as image:
            if image.width * image.height > 40_000_000 or getattr(image, "n_frames", 1) != 1:
                raise ValueError("Unsupported image dimensions")
            rgb = ImageOps.exif_transpose(image).convert("RGB")
            yield rgb, set()


def _valid_bounds(h, w):
    return min(h, w) >= 300 and max(h, w) >= 400 and max(h, w) <= min(h, w) * 4


def _clean_geometry(gray, color=None, pad=16, check_blur=True):
    if check_blur and cv2.Laplacian(gray, cv2.CV_64F).var() < 45:
        return None
    border = np.concatenate((gray[0], gray[-1], gray[:, 0], gray[:, -1]))
    # Photographed pages on dark desks invert the foreground mask if Otsu binary-inv is used blindly.
    thresh_flag = cv2.THRESH_BINARY if color is not None and np.median(border) < 110 else cv2.THRESH_BINARY_INV
    mask = cv2.threshold(gray, 0, 255, thresh_flag | cv2.THRESH_OTSU)[1]
    points = cv2.findNonZero(mask)
    angle = cv2.minAreaRect(points)[-1] if points is not None else 0
    angle = (angle + 45) % 90 - 45
    h, w = gray.shape
    if 0.4 < abs(angle) <= 15:
        matrix = cv2.getRotationMatrix2D((w / 2, h / 2), angle, 1)
        gray = cv2.warpAffine(gray, matrix, (w, h), borderValue=255)
        inverse = cv2.invertAffineTransform(matrix)
        mask = cv2.threshold(gray, 0, 255, thresh_flag | cv2.THRESH_OTSU)[1]
        if color is not None:
            color = cv2.warpAffine(color, matrix, (w, h), borderValue=(255, 255, 255))
    else:
        inverse = None
    # Only filter scans with widespread impulse noise. Thin digits/hooks (e.g. J or /) are easy to erase.
    median = cv2.medianBlur(gray, 3)
    if cv2.countNonZero(cv2.compare(cv2.absdiff(gray, median), 65, cv2.CMP_GT)) > gray.size * 0.05:
        gray = median
        if color is not None:
            color = cv2.medianBlur(color, 3)
    x, y, width, height = cv2.boundingRect(mask)
    min_ratio = 0.2 if color is not None else 0.4
    if width >= min_ratio * w and height >= min_ratio * h and width * height < 0.70 * w * h:
        left, top = max(0, x - pad), max(0, y - pad)
        right, bottom = min(w, x + width + pad), min(h, y + height + pad)
        gray = gray[top:bottom, left:right]
        if color is not None:
            color = color[top:bottom, left:right]
    else:
        left, top = 0, 0
    return gray, color, inverse, (left, top)


def prepare_vision_data_url(rgb, max_edge=1280, max_bytes=1_900_000):
    """Crop margins, deskew, boost low-contrast scans, and encode an RGB JPEG data URL (< 2 MB)."""
    arr = np.asarray(rgb.convert("RGB")) if isinstance(rgb, Image.Image) else np.asarray(rgb)
    h, w = arr.shape[:2]
    if not _valid_bounds(h, w):
        return None
    scale = min(1.0, 2000 / max(h, w))
    if scale < 1.0:
        arr = cv2.resize(arr, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
    gray = cv2.cvtColor(arr, cv2.COLOR_RGB2GRAY)
    # Crop margins and deskew on un-enhanced gray so CLAHE tile contrast never pollutes background bounds.
    cleaned = _clean_geometry(gray, color=arr, pad=24, check_blur=False)
    gray, arr, _, _ = cleaned
    if gray.std() < 48 or int(gray.max()) - int(gray.min()) < 140:
        lab = cv2.cvtColor(arr, cv2.COLOR_RGB2LAB)
        l_ch, a_ch, b_ch = cv2.split(lab)
        lo, hi = np.percentile(l_ch, (2, 98))
        if 1 <= hi - lo < 180:
            l_ch = np.clip((l_ch.astype(np.float32) - lo) * (240.0 / (hi - lo)) + 10.0, 0, 255).astype(np.uint8)
        l_ch = cv2.createCLAHE(clipLimit=1.8, tileGridSize=(8, 8)).apply(l_ch)
        arr = cv2.cvtColor(cv2.merge((l_ch, a_ch, b_ch)), cv2.COLOR_LAB2RGB)
        gray = cv2.cvtColor(arr, cv2.COLOR_RGB2GRAY)
    if cv2.Laplacian(gray, cv2.CV_64F).var() < 45:
        return None
    out = Image.fromarray(arr)
    ow, oh = out.size
    v_scale = min(1.0, max_edge / max(oh, ow))
    if v_scale < 1.0:
        out = out.resize((max(1, round(ow * v_scale)), max(1, round(oh * v_scale))), Image.Resampling.LANCZOS)
    for quality in (85, 70):
        buf = io.BytesIO()
        out.save(buf, format="JPEG", quality=quality, optimize=True)
        raw = buf.getvalue()
        if len(raw) <= max_bytes or quality == 70:
            encoded = base64.b64encode(raw).decode("ascii")
            return f"data:image/jpeg;base64,{encoded}"
    return None


def prepare(gray):
    h, w = gray.shape
    if not _valid_bounds(h, w):
        return None
    scale = min(1, 2000 / max(h, w))
    if scale < 1:
        gray = cv2.resize(gray, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
    cleaned = _clean_geometry(gray, pad=16)
    if cleaned is None:
        return None
    gray, _, inverse, offset = cleaned
    # Keep anti-aliased grayscale for RapidOCR; Otsu mask is used only to crop margins.
    return cv2.cvtColor(gray, cv2.COLOR_GRAY2BGR), inverse, offset
