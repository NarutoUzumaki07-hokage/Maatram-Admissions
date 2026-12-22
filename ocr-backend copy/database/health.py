from contextlib import closing

from database.jobs import connect
from database.queries import load

SQL = load("health")


def check_database():
    with closing(connect()) as db:
        db.set_session(readonly=True)
        with db.cursor() as cur:
            cur.execute(SQL["schema_probe"])


def beat(db, name, error=None):
    with db, db.cursor() as cur:
        cur.execute(SQL["heartbeat"], (name, error))


def metrics(names):
    with closing(connect()) as db, db.cursor() as cur:
        cur.execute(SQL["counts"])
        queued, running, age, expired = cur.fetchone()
        cur.execute(SQL["overdue"])
        overdue = cur.fetchone()[0]
        cur.execute(SQL["workers"],
                    (names,))
        heartbeat, ok = cur.fetchone()
        cur.execute(SQL["lag"])
        lag = cur.fetchone()[0]
        return queued, running, age, expired, overdue, heartbeat, ok, lag
