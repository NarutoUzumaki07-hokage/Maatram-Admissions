"""Render one page at a time. Coordinates refer to the upright, scaled page."""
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


def prepare(gray):
    h, w = gray.shape
    if min(h, w) < 300 or max(h, w) < 400 or max(h, w) > min(h, w) * 4:
        return None
    scale = min(1, 2000 / max(h, w))
    if scale < 1:
        gray = cv2.resize(gray, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
    if cv2.Laplacian(gray, cv2.CV_64F).var() < 45:
        return None
    mask = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY_INV | cv2.THRESH_OTSU)[1]
    points = cv2.findNonZero(mask)
    angle = cv2.minAreaRect(points)[-1] if points is not None else 0
    angle = (angle + 45) % 90 - 45
    h, w = gray.shape
    if 0.4 < abs(angle) <= 15:
        matrix = cv2.getRotationMatrix2D((w / 2, h / 2), angle, 1)
        gray = cv2.warpAffine(gray, matrix, (w, h), borderValue=255)
        inverse = cv2.invertAffineTransform(matrix)
        mask = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY_INV | cv2.THRESH_OTSU)[1]
    else:
        inverse = None
    # Only filter scans with widespread impulse noise. Thin digits/hooks (e.g. J) are easy to erase.
    median = cv2.medianBlur(gray, 3)
    if cv2.countNonZero(cv2.compare(cv2.absdiff(gray, median), 65, cv2.CMP_GT)) > gray.size * 0.05:
        gray = median
    # Keep anti-aliased grayscale for RapidOCR; Otsu mask is used only to crop margins.
    x, y, width, height = cv2.boundingRect(mask)
    if width >= 0.4 * w and height >= 0.4 * h and width * height < 0.70 * w * h:
        left, top = max(0, x - 16), max(0, y - 16)
        gray = gray[top:y + height + 16, left:x + width + 16]
    else:
        left, top = 0, 0
    return cv2.cvtColor(gray, cv2.COLOR_GRAY2BGR), inverse, (left, top)
