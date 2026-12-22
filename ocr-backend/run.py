import argparse
import os
import re
from contextlib import closing, nullcontext
from pathlib import Path

import psycopg2
import requests
from dotenv import load_dotenv

from database.health import check_database
from database.jobs import connect
from services.importer import read_sheet
from workers.tasks import google_session, task_once


def check_sheets(path):
    # Google's public Sheets quickstart sample. Never import it into the admissions database.
    match = re.search(r"""(?m)^VITE_GOOGLE_API_KEY[ \t]*=[ \t]*["']?(AIza[\w-]{35})["']?\s*$""",
                      path.read_text(encoding="utf-8-sig"))
    if not match:
        raise SystemExit("Expected VITE_GOOGLE_API_KEY in the supplied file")
    with requests.Session() as session:
        session.headers["X-Goog-Api-Key"] = match[1]
        session.max_redirects = 0
        try:
            rows = read_sheet(session, "1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms", "Class Data", "A1")
        except requests.HTTPError as exc:
            print("Sheets HTTP", exc.response.status_code)
            for code in re.findall(r'"reason"\s*:\s*"([A-Z_]+)"', exc.response.text):
                print(code)
            return 1
        except requests.RequestException as exc:
            print("Sheets request failed", type(exc).__name__)
            return 1
    print("Public Sheets read passed" if rows else "Empty sample")
    return int(not rows)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("task", choices=["import", "fetch", "cleanup", "check-sheets", "check-db", "serve", "ocr", "export"])
    parser.add_argument("env_file", nargs="?", type=Path)
    args = parser.parse_args()
    task = args.task
    if task == "check-sheets":
        if not args.env_file:
            parser.error("check-sheets requires the path to the credential file")
        return check_sheets(args.env_file)
    if task == "serve":
        from main import serve
        serve()
        return 0
    load_dotenv(Path(__file__).with_name(".env"), interpolate=False)
    if not os.getenv("DATABASE_URL", "").strip():
        parser.error("Set DATABASE_URL in ocr-backend/.env or the environment")
    if task == "check-db":
        try:
            check_database()
        except (psycopg2.errors.UndefinedTable, psycopg2.errors.UndefinedColumn):
            print("Connected to PostgreSQL. Check the shared schema, worker migration and search path.")
            return 1
        except psycopg2.errors.InsufficientPrivilege:
            print("Connected to PostgreSQL. The database role lacks access to the worker schema.")
            return 1
        except (psycopg2.Error, ValueError):
            print("Database check failed. Check DATABASE_URL, network access and TLS settings.")
            return 1
        print("Connected to PostgreSQL. Worker schema probe passed.")
        return 0
    engine = None
    if task == "ocr":
        from services import vision_client
        if not vision_client.is_configured():
            from services.recognition import make_engine
            engine = make_engine()
    auth = google_session(task) if task in ("import", "fetch", "export") else nullcontext()
    with auth as session, closing(connect()) as db:
        if task == "import":
            return int(bool(task_once(task, db, session)))
        while task_once(task, db, session, engine):
            pass
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
