"""Run RapidOCR once per page with a warm engine per process."""
import math
from time import monotonic

import cv2
import numpy as np

from services.preprocessor import images, prepare


def make_engine(threads=1):
    from rapidocr_onnxruntime import RapidOCR
    cv2.setNumThreads(1)
    return RapidOCR(intra_op_num_threads=threads, inter_op_num_threads=1)


def read_page(gray, engine, timings):
    start = monotonic()
    prepared = prepare(gray)
    timings["preprocess"] += monotonic() - start
    if prepared is None:
        return []
    image, inverse, offset = prepared
    detections, times = engine(image)
    if times:
        for stage, seconds in zip(("detect", "orientation", "recognize"), times, strict=True):
            timings[stage] += seconds
    result = []
    offset = np.asarray(offset, dtype=np.float32)
    for polygon, text, score in detections or []:
        box = np.array(polygon, dtype=np.float32) + offset
        if inverse is not None:
            box = cv2.transform(box[None], inverse)[0]
        box = np.maximum(box, 0).round().astype(int)
        confidence = float(score) * 100
        if not math.isfinite(confidence) or not 0 <= confidence <= 100:
            continue
        result.append(([*box.min(axis=0).tolist(), *box.max(axis=0).tolist()], text.strip(), confidence))
    return result


def read_document(path, engine):
    timings = dict.fromkeys(("render", "preprocess", "detect", "orientation", "recognize"), 0.0)
    pages, hints = [], []
    start = monotonic()
    for gray, embedded in images(path):
        timings["render"] += monotonic() - start
        hints.append(embedded)
        pages.append(read_page(gray, engine, timings))
        start = monotonic()
    return pages, hints, {stage: round(value*1000) for stage, value in timings.items()}
