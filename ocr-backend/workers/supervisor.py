"""Run one private FastAPI instance and supervise independent background processes."""
import asyncio
import multiprocessing
import os
import time
from pathlib import Path
from contextlib import asynccontextmanager

import psycopg2
from dotenv import load_dotenv

from database.health import beat
from database.jobs import connect
from progress import log


def workers():
    names = ["import", "cleanup"]
    for role, default in (("fetch", 5), ("ocr", 3)):
        count = int(os.getenv(role.upper() + "_WORKERS", default))
        if not 1 <= count <= 16:
            raise ValueError("Worker count must be between 1 and 16")
        names.extend(f"{role}-{n}" for n in range(count))
    if os.getenv("EXPORT_SPREADSHEET_ID"):
        names.append("export")
    return names


def worker(name):
    from workers.tasks import google_session, task_once
    log.info("WORKER starting name=%s", name)
    role = name.split("-")[0]
    engine = session = db = None
    while True:
        try:
            if db is None or db.closed:
                db = connect()
            if role == "ocr" and engine is None:
                from services import vision_client
                if not vision_client.is_configured():
                    from services.recognition import make_engine
                    engine = make_engine()
            if role in ("import", "fetch", "export") and session is None:
                session = google_session(role)
            result = task_once(role, db, session, engine)
            beat(db, name, "rejected_rows" if role == "import" and result else None)
            if role in ("import", "cleanup"):
                time.sleep(30)
            elif not result:
                time.sleep(2)
        except Exception as exc:
            log.error("%s failed (%s)", name, type(exc).__name__)
            if db is not None and not db.closed:
                try:
                    db.rollback()
                    beat(db, name, type(exc).__name__)
                except psycopg2.Error:
                    db.close()
            time.sleep(10)


@asynccontextmanager
async def lifespan(app):
    load_dotenv(Path(__file__).resolve().parents[1] / ".env", interpolate=False)
    if len(os.getenv("HEALTH_TOKEN", "")) < 32:
        raise ValueError("Use at least 32 random characters for HEALTH_TOKEN")
    for key in ("DATABASE_URL", "SPREADSHEET_ID", "SHEET_NAME"):
        if not os.getenv(key):
            raise ValueError("Missing " + key)
    if os.getenv("EXPORT_SPREADSHEET_ID") == os.environ["SPREADSHEET_ID"]:
        raise ValueError("Use a separate backup sheet")
    names = workers()
    processes = {}
    ctx = multiprocessing.get_context("spawn")

    async def supervise():
        while True:
            for name in names:
                proc = processes.get(name)
                if proc and proc.is_alive():
                    continue
                proc = ctx.Process(name=name, target=worker, args=(name,), daemon=True)
                proc.start()
                processes[name] = proc
            await asyncio.sleep(5)

    monitor = asyncio.create_task(supervise())
    try:
        yield
    finally:
        monitor.cancel()
        await asyncio.gather(monitor, return_exceptions=True)
        for proc in processes.values():
            proc.terminate()
        for proc in processes.values():
            proc.join(3)
