import os

import google.auth
from google.auth.transport.requests import AuthorizedSession

from services.fetcher import cleanup, fetch_one
from services.importer import import_sheet


def google_session(task):
    scope = {"import": "spreadsheets.readonly", "fetch": "drive.readonly", "export": "spreadsheets"}[task]
    credentials, _ = google.auth.default(scopes=["https://www.googleapis.com/auth/" + scope])
    return AuthorizedSession(credentials)


def task_once(task, db, session=None, engine=None):
    if task == "import":
        return import_sheet(db, session, os.environ["SPREADSHEET_ID"], os.environ["SHEET_NAME"])
    if task == "fetch":
        return fetch_one(db, session)
    if task == "cleanup":
        return cleanup(db)
    if task == "ocr":
        from services.ocr import process_one
        return process_one(db, engine)
    if task == "export":
        from services.exporter import export_one
        return export_one(db, session, os.environ["SPREADSHEET_ID"],
                          os.environ["EXPORT_SPREADSHEET_ID"], os.getenv("EXPORT_TAB", "Backup"))
    raise ValueError(task)
