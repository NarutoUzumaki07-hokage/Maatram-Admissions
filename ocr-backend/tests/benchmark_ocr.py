"""Read-only OCR throughput check. Run as python -m tests.benchmark_ocr <files...>."""
import argparse
from concurrent.futures import ProcessPoolExecutor
import os
from pathlib import Path
from statistics import mean
from time import monotonic, process_time

from services.parser import layout_names
from services.recognition import make_engine, read_document


def init(threads):
    global engine
    engine = make_engine(threads)


def measure(path):
    start, cpu = monotonic(), process_time()
    pages, hints, timings = read_document(path, engine)
    labels = [sorted(layout_names(" ".join(text for _, text, _ in page))) for page in pages]
    from services.validation import assess
    if len(labels) == 1 and len(labels[0]) == 1:
        kind = labels[0][0]
        evidence, checks, _ = assess(kind, {"maximum": 600 if kind=="marks12" else 500}, pages, hints)
        labels[0].extend(sorted(evidence[0][3]))
        labels[0].extend(sorted({c[1] for c in checks}))
    try:
        import psutil
        mem = psutil.Process().memory_info()
        resident = getattr(mem, "peak_wset", mem.rss) // 2**20
    except ImportError:
        resident = 0
    return os.getpid(), monotonic()-start, process_time()-cpu, resident, labels, timings


def benchmark(paths, workers, threads):
    start = monotonic()
    with ProcessPoolExecutor(workers, initializer=init, initargs=(threads,)) as pool:
        rows = list(pool.map(measure, paths))
        wall = monotonic()-start
    peak = {}
    for pid, _, _, memory, _, _ in rows:
        peak[pid] = max(peak.get(pid, 0), memory)
    cpu = sum(row[2] for row in rows)
    print(f"workers={workers} threads={threads} elapsed={wall:.2f}s "
          f"mean_document={mean(row[1] for row in rows):.2f}s "
          f"cpu_seconds={cpu:.2f} sum_worker_peak_MiB={sum(peak.values()) or 'n/a'} "
          f"pages_per_min={60*sum(len(row[4]) for row in rows)/wall:.2f}", flush=True)
    for i, (_, seconds, _, _, labels, timings) in enumerate(rows, 1):
        print(f"  input={i} seconds={seconds:.2f} labels={labels} ms={timings}", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("files", type=Path, nargs="+")
    args = parser.parse_args()
    for count, threads in [(2, 1), (3, 1), (1, 1), (1, 2), (2, 2), (4, 1)]:
        benchmark(args.files, count, threads)
