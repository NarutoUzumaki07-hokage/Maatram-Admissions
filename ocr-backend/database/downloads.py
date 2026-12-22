from database.jobs import aggregate, record
from database.queries import load
from progress import log

SQL = load("fetcher")


def claim(db, host):
    with db, db.cursor() as cur:
        cur.execute(SQL["next_job"])
        job = cur.fetchone()
        if not job:
            return None
        jid, app, doc, file_id, previous = job
        attempt = previous + 1
        cur.execute(SQL["claim"], (attempt, jid))
        cur.execute(SQL["release_old"], (jid,))
        cur.execute(SQL["track"], (jid, attempt, host))

    return jid, app, doc, file_id, attempt


def finish(db, job, status, revision, error):
    jid, app, doc, file_id, attempt = job
    with db, db.cursor() as cur:
        cur.execute(SQL["lock_application"], (app,))
        if not cur.fetchone():
            return True
        cur.execute(SQL["lock_job"],
                    (jid, app, attempt))
        if not cur.fetchone():
            return True
        retry = status == "pending" and attempt < 4
        failed = error is not None and not retry
        cur.execute(SQL["finish"],
            ("failed" if failed else "queued", "fetch" if error else "ocr", error,
             (30, 120, 300)[attempt-1] if retry else 0, failed, jid))
        cur.execute(SQL["update_document"], (status, revision, doc, app, file_id))
        if cur.rowcount != 1:
            raise RuntimeError("Document reference changed during fetch")
        if error:
            cur.execute(SQL["release"], (jid, attempt))
        if failed:
            cur.execute(SQL["issue"], (app, jid, f"documents.{doc}", error))
        state = aggregate(cur, app)
        action = "fetch_failed" if failed else "retry_scheduled" if retry else "downloaded"
        record(cur, app, "fetcher", action, dict(job_id=jid, attempt=attempt, revision=revision), error)
    log.info("FETCH %s app=%d job=%d result=%s ocr_state=%s", action, app, jid, error or "queued_for_ocr", state)
    return True


def cleanable(cur, host):
    cur.execute(SQL["cleanable"], (host,))
    return cur.fetchall()


def mark_deleted(cur, jid, attempt):
    cur.execute(SQL["deleted"], (jid, attempt))
