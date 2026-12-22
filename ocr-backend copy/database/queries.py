"""Load named SQL statements from trusted project files at startup."""
from pathlib import Path


def load(name):
    source = (Path(__file__).parent / "sql" / f"{name}.sql").read_text(encoding="utf8")
    statements = {}
    for section in source.split("-- name: ")[1:]:
        key, sql = section.split("\n", 1)
        if key in statements or not sql.strip():
            raise ValueError(f"Invalid query {name}.{key}")
        statements[key] = sql.strip()
    return statements
