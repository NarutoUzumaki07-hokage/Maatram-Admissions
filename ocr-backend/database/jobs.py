import os
from contextlib import contextmanager
from threading import Event, Thread

import psycopg2
from psycopg2.extras import Json

from database.queries import load

SQL = load("jobs")


def connect():
    url = os.getenv("DATABASE_URL", "").strip()
    if not url:
        raise ValueError("Set DATABASE_URL in ocr-backend/.env or the environment")
    return psycopg2.connect(url, connect_timeout=20)


def record(cur, app, actor, action, details, error=None):
    cur.execute(SQL["bump_version"], (app,))
    version = cur.fetchone()[0]
    cur.execute(SQL["enqueue_export"], (app, version))
    cur.execute(SQL["record_event"], (app, actor, action, Json(details), error))


def aggregate(cur, app):
    # Call with the parent locked. Never clear an earlier flag when another job finishes.
    cur.execute(SQL["aggregate"], (app, app, app, app))
    return cur.fetchone()[0]


@contextmanager
def renew(db, job, step, attempt):
    # The main thread does no SQL until this thread has joined.
    stop = Event()

    def tick():
        # Bound renewals so a hung decoder eventually loses its lease.
        for _ in range(20):
            if stop.wait(60):
                break
            try:
                with db, db.cursor() as cur:
                    cur.execute(SQL["renew"], (job, step, attempt))
                    if not cur.rowcount:
                        break
            except psycopg2.Error:
                break

    thread = Thread(target=tick, daemon=True)
    thread.start()
    try:
        yield
    finally:
        stop.set()
        thread.join()
