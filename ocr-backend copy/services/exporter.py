"""Write the latest committed status to a dedicated, unsorted backup tab."""
from urllib.parse import quote

from services.importer import read_sheet
from database.exports import pending_export

COLUMNS = ["application_id", "version", "submitted_at", "stage", "ocr_state",
           "review_state", "eligibility", "confirmed_total", "on_hold", "archived", "open_issues"]


def export_one(db, session, source, sheet, tab):
    if not sheet or sheet == source:
        raise ValueError("Provide a separate backup spreadsheet")
    with pending_export(db) as data:
        if data is None:
            return False
        app, version = data[:2]
        values = ["" if v is None else str(v) for v in data]
        row = f"A{app+1}:K{app+1}"
        if read_sheet(session, sheet, tab, "A1:K1") != [COLUMNS]:
            raise ValueError("Unexpected backup header")
        existing = read_sheet(session, sheet, tab, row)
        if existing and (existing[0][0] != str(app) or int(existing[0][1]) > version):
            raise ValueError("Conflicting backup row")
        region = quote("'" + tab.replace("'", "''") + "'!" + row, safe="")
        url = f"https://sheets.googleapis.com/v4/spreadsheets/{quote(sheet, safe='')}/values/{region}"
        result = session.put(url, params={"valueInputOption": "RAW", "includeValuesInResponse": "true"},
                             json={"values": [values]}, timeout=30)
        result.raise_for_status()
        if result.json()["updatedData"]["values"] != [values]:
            raise ValueError("Backup verification failed")
    return True
