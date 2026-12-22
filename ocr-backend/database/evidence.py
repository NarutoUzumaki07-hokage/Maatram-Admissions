from psycopg2.extras import Json, execute_values

from database.jobs import aggregate
from database.queries import load

SQL = load("ocr")


def expectations(cur, app, kind):
    cur.execute(SQL["identity"], (app,))
    name, dob, last4, community, income = cur.fetchone()
    expected = {"name": name}
    if kind == "aadhaar":
        expected.update(dob=dob, last4=last4)
    elif kind == "community_certificate":
        expected.update(community=community)
    elif kind == "income_certificate":
        expected.update(income=int(income) if income is not None else None)
    elif kind in ("marks10", "marks12"):
        grade = int(kind[-2:])
        cur.execute(SQL["totals"], (app, grade))
        expected["total"], expected["maximum"] = cur.fetchone() or (None, None)
        cur.execute(SQL["subjects"], (app, grade))
        subjects = dict(cur.fetchall())
        slots = ["Tamil", "English", "Mathematics", "Science", "Social_Science"]
        if grade == 12:
            slots = ["Tamil", "English", "Mathematics", "Physics", "Chemistry", "Computer_Science"]
            if any(key.startswith("group_") for key in subjects):
                slots = ["Tamil", "English", "group_1", "group_2", "group_3", "group_4"]
        expected.update({slot: subjects.get(slot) for slot in slots})
    return expected


def claim(db, host):
    with db, db.cursor() as cur:
        cur.execute(SQL["next_job"], (host,))
        job = cur.fetchone()
        if not job:
            return None
        jid, app, doc, kind, revision, folder_id, previous = job
        attempt = previous + 1
        cur.execute(SQL["claim"], (attempt, jid))
    return jid, app, doc, kind, revision, folder_id, attempt


def lock_current(cur, job):
    jid, app, _, _, revision, folder_id, attempt = job
    cur.execute(SQL["lock_application"], (app,))
    if not cur.fetchone():
        return False
    cur.execute(SQL["lock_job"],
        (jid, app, attempt, folder_id, revision))
    if not cur.fetchone():
        return False
    return True


def store(cur, job, evidence, checks, score, error):
    jid, app, doc, kind, _, folder_id, _ = job
    pages = [(jid, index, layout, confidence, Json(detections), Json(fields))
             for index, (layout, confidence, detections, fields) in enumerate(evidence, 1)]
    rows = [(app, jid, page, f"{kind}.{key}", result, confidence, Json(box) if box else None,
             form, value, "none" if result == "match" else "high")
            for key, result, page, confidence, box, form, value in checks]
    execute_values(cur, SQL["page"], pages)
    execute_values(cur, SQL["check"], rows)
    if not error and score is None:
        cur.execute(SQL["unreadable"], (doc,))
    cur.execute(SQL["finish"],
                ("failed" if error else "done", error, jid))
    if not error:
        cur.execute(SQL["release"], (jid, folder_id))
    return aggregate(cur, app)


def retry(cur, jid, attempt, error, delay=None):
    seconds = (30, 120, 300)[attempt - 1] if delay is None else delay
    cur.execute(SQL["retry"], (error, seconds, jid))


def confirm_marks(cur, app, total, checks):
    cur.execute(SQL["count_sheets"], (app,))
    if cur.fetchone()[0] > 1:
        checks.append(("total", "multiple_marksheets", None, None, None, None, None))
    elif all(c[1] == "match" for c in checks):
        cur.execute(SQL["confirm"], (total, app, app))
