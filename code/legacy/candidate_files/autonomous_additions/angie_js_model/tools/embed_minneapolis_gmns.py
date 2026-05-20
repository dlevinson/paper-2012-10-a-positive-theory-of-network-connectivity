#!/usr/bin/env python3
"""Embed Minneapolis GMNS CSV assets into a browser-local JS bundle."""

from __future__ import annotations

import json
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
GMNS_DIR = ROOT / "assets" / "gmns"
OUT_JS = ROOT / "web" / "minneapolis-gmns-data.js"


def read_text(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def main() -> None:
    payload = {
        "skyway_node": read_text(GMNS_DIR / "minneapolis-skyway-node.csv"),
        "skyway_link": read_text(GMNS_DIR / "minneapolis-skyway-link.csv"),
        "complete_node": read_text(GMNS_DIR / "minneapolis-complete-node.csv"),
        "complete_link": read_text(GMNS_DIR / "minneapolis-complete-link.csv"),
    }

    body = json.dumps(payload, ensure_ascii=True, indent=2)
    text = '"use strict";\n\nwindow.ANGIE_MINNEAPOLIS_GMNS = ' + body + ";\n"
    OUT_JS.write_text(text, encoding="utf-8")
    print(f"Wrote {OUT_JS}")


if __name__ == "__main__":
    main()
