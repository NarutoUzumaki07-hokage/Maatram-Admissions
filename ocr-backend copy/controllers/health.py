import os
import secrets

import psycopg2
from fastapi.responses import JSONResponse

from services.health import snapshot


def problem(status, code):
    return JSONResponse({"code": code, "message": code.replace("_", " ")}, status_code=status)


def health(authorization: str):
    if not authorization.startswith("Bearer "):
        return problem(401, "authentication_required")
    token = os.getenv("HEALTH_TOKEN")
    if not token or not secrets.compare_digest(authorization[7:].encode(), token.encode()):
        return problem(403, "access_denied")
    try:
        return snapshot()
    except psycopg2.Error:
        return problem(503, "database_unavailable")
