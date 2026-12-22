from database.queries import load

SQL = load("importer")


def insert_application(cur, args, has_id):
    key, digest = args[:2]
    cur.execute(SQL["application"], args)
    row = cur.fetchone()
    if not row:
        if has_id:
            cur.execute(SQL["existing_hash"], (key,))
            if cur.fetchone()[0] != digest:
                raise ValueError("Changed submission needs a reviewed correction")
        return None
    return row[0]


def add_grade(cur, academic, marks):
    app, grade = academic[:2]
    cur.execute(SQL["academic"], academic)
    cur.executemany(SQL["mark"], [(app, grade, slot, mark) for slot, mark in marks])


def add_document(cur, app, kind, slot, file_id, status):
    cur.execute(SQL["document"], (app, kind, slot, file_id, status))
    doc = cur.fetchone()[0]
    if file_id:
        cur.execute(SQL["job"], (app, doc))


def finish_import(cur, app, issues):
    for field, result in issues:
        cur.execute(SQL["issue"], (app, field, result))
    cur.execute(SQL["flag_missing"], (app, app))
    cur.execute(SQL["event"], (app,))
    cur.execute(SQL["export"], (app,))
