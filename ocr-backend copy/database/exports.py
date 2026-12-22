from contextlib import contextmanager

from database.queries import load

SQL = load("exporter")


@contextmanager
def pending_export(db):
    with db, db.cursor() as cur:
        cur.execute(SQL["pending"])
        pending = cur.fetchone()
        if pending:
            app = pending[0]
            cur.execute(SQL["lock"], (app,))
            locked = cur.fetchone()[0]
    if not pending or not locked:
        yield None
        return
    try:
        with db, db.cursor() as cur:
            cur.execute(SQL["snapshot"], (app,))
            data = cur.fetchone()
        version = data[1]
        try:
            yield data
        except Exception as exc:
            with db, db.cursor() as cur:
                cur.execute(SQL["retry"],
                            (type(exc).__name__, app, version))
            raise
        with db, db.cursor() as cur:
            cur.execute(SQL["acknowledge"], (app, version))
    finally:
        with db, db.cursor() as cur:
            cur.execute(SQL["unlock"], (app,))
