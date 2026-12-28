#!/usr/bin/env python3
"""Safely integrate historical contacts from gcs_data/graph/nodes.json into the CRM DB."""

from __future__ import annotations

import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))

from sales_fastapi.database import SessionLocal, init_db  # noqa: E402
from sales_fastapi.historical_import import import_historical_nodes  # noqa: E402


def main() -> None:
    init_db()
    db = SessionLocal()
    try:
        summary = import_historical_nodes(db)
        print(json.dumps(summary, indent=2))
    finally:
        db.close()


if __name__ == "__main__":
    main()
