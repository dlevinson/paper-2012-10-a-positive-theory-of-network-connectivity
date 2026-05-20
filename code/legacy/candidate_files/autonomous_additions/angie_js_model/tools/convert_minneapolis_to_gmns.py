#!/usr/bin/env python3
"""Convert ANGIE Minneapolis DBF network tables to GMNS node/link CSV files."""

from __future__ import annotations

import argparse
import csv
import math
import struct
from pathlib import Path
from typing import Dict, Iterable, List, Tuple


REPO_ROOT = Path(__file__).resolve().parents[1]
CODE_ROOT = REPO_ROOT.parents[2]


def _read_dbf_rows(path: Path) -> List[Dict[str, str]]:
    raw = path.read_bytes()
    if len(raw) < 32:
        raise ValueError(f"DBF file too small: {path}")

    record_count = struct.unpack("<I", raw[4:8])[0]
    header_length = struct.unpack("<H", raw[8:10])[0]
    record_length = struct.unpack("<H", raw[10:12])[0]

    fields: List[Tuple[str, str, int, int]] = []
    pos = 32
    while pos < len(raw) and raw[pos] != 0x0D:
        name = raw[pos : pos + 11].split(b"\x00", 1)[0].decode("ascii", "ignore").strip()
        field_type = chr(raw[pos + 11])
        length = raw[pos + 16]
        decimals = raw[pos + 17]
        fields.append((name, field_type, length, decimals))
        pos += 32

    rows: List[Dict[str, str]] = []
    rec_pos = header_length
    for _ in range(record_count):
        rec = raw[rec_pos : rec_pos + record_length]
        rec_pos += record_length
        if not rec or rec[0:1] == b"*":
            continue

        row: Dict[str, str] = {}
        cursor = 1
        for name, _typ, length, _dec in fields:
            cell = rec[cursor : cursor + length]
            cursor += length
            row[name] = cell.decode("latin1", "ignore").strip()
        rows.append(row)

    return rows


def _as_float(value: str | None) -> float | None:
    if value is None:
        return None
    text = str(value).strip()
    if not text:
        return None
    try:
        out = float(text)
    except ValueError:
        return None
    if not math.isfinite(out):
        return None
    return out


def _as_int(value: str | None) -> int | None:
    f = _as_float(value)
    if f is None:
        return None
    return int(round(f))


def _distance(a: Tuple[float, float], b: Tuple[float, float]) -> float:
    dx = a[0] - b[0]
    dy = a[1] - b[1]
    return math.sqrt(dx * dx + dy * dy)


def _read_restricted_block_ids(path: Path) -> set[int]:
    if not path.exists():
        return set()
    rows = _read_dbf_rows(path)
    out: set[int] = set()
    for row in rows:
        block_id = _as_int(row.get("BLOCKID"))
        if block_id is not None:
            out.add(block_id)
    return out


def _write_csv(path: Path, header: Iterable[str], rows: Iterable[Iterable[object]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", newline="", encoding="utf-8") as fp:
        writer = csv.writer(fp)
        writer.writerow(list(header))
        for row in rows:
            writer.writerow(list(row))


def convert(javaapplet_dir: Path, out_dir: Path, network: str) -> Tuple[Path, Path]:
    node_dbf = javaapplet_dir / "centroids_new2_SpatialJoin7.dbf"
    if network == "skyways":
        link_dbf = javaapplet_dir / "downtown_skyways2.dbf"
        prefix = "minneapolis-skyway"
    else:
        link_dbf = javaapplet_dir / "complete_downtown_network.dbf"
        prefix = "minneapolis-complete"
    block_dbf = javaapplet_dir / "potentialblocks.dbf"

    if not node_dbf.exists():
        raise FileNotFoundError(f"Missing node DBF: {node_dbf}")
    if not link_dbf.exists():
        raise FileNotFoundError(f"Missing link DBF: {link_dbf}")

    node_rows = _read_dbf_rows(node_dbf)
    link_rows = _read_dbf_rows(link_dbf)
    restricted_blocks = _read_restricted_block_ids(block_dbf)

    # Keep legacy explicit space_2002 while adding yearly history through 2001.
    space_years = list(range(1962, 2002))

    node_records: List[Tuple[object, ...]] = []
    coords_by_id: Dict[int, Tuple[float, float]] = {}

    for idx, row in enumerate(node_rows, start=1):
        # NetLogo uses building (ORIGIN - 1), so node_id aligns to 1-based DBF row index.
        node_id = idx
        x = _as_float(row.get("x"))
        y = _as_float(row.get("y"))
        if x is None or y is None:
            x = _as_float(row.get("LONGITUDE"))
            y = _as_float(row.get("LATITUDE"))
        if x is None or y is None:
            raise ValueError(f"Missing coordinate for node row {idx} in {node_dbf.name}")

        block_id = _as_int(row.get("BLOCKID")) or 0
        employee = _as_float(row.get("EMP05"))
        if employee is None:
            employee = _as_float(row.get("Employee"))
        space_by_year = []
        for year in space_years:
            col = f"space{year}"
            value = _as_float(row.get(col))
            space_by_year.append("" if value is None else f"{value:.6f}")

        space_2002 = _as_float(row.get("space2002"))
        is_restricted = 1 if block_id in restricted_blocks else 0

        coords_by_id[node_id] = (x, y)
        node_records.append(
            (
                node_id,
                f"{x:.6f}",
                f"{y:.6f}",
                "building",
                block_id,
                "" if employee is None else f"{employee:.6f}",
                "" if space_2002 is None else f"{space_2002:.6f}",
                is_restricted,
                *space_by_year,
            )
        )

    seen_undirected: set[Tuple[int, int]] = set()
    link_records: List[Tuple[object, ...]] = []
    link_id = 1

    for row in link_rows:
        origin = _as_int(row.get("ORIGIN"))
        dest = _as_int(row.get("DESTIN"))
        if origin is None or dest is None:
            continue
        if origin <= 0 or dest <= 0 or origin == dest:
            continue
        if origin not in coords_by_id or dest not in coords_by_id:
            continue

        key = (origin, dest) if origin < dest else (dest, origin)
        if key in seen_undirected:
            continue
        seen_undirected.add(key)

        length = _as_float(row.get("length"))
        if length is None or length <= 0:
            length = _distance(coords_by_id[origin], coords_by_id[dest])
        year = _as_int(row.get("YEAR")) or ""
        legacy_link_id = _as_int(row.get("LINKID")) or ""

        # Export both directions for GMNS-directed compatibility.
        for from_id, to_id in ((origin, dest), (dest, origin)):
            link_records.append(
                (
                    link_id,
                    from_id,
                    to_id,
                    f"{length:.6f}",
                    1,
                    9999,
                    1,
                    "skyway",
                    1,
                    year,
                    legacy_link_id,
                )
            )
            link_id += 1

    node_out = out_dir / f"{prefix}-node.csv"
    link_out = out_dir / f"{prefix}-link.csv"

    _write_csv(
        node_out,
        [
            "node_id",
            "x_coord",
            "y_coord",
            "node_type",
            "block_id",
            "employee",
            "space_2002",
            "is_restricted",
            *[f"space_{year}" for year in space_years],
        ],
        node_records,
    )
    _write_csv(
        link_out,
        [
            "link_id",
            "from_node_id",
            "to_node_id",
            "length",
            "lanes",
            "capacity",
            "free_speed",
            "facility_type",
            "directed",
            "build_year",
            "legacy_link_id",
        ],
        link_records,
    )

    return node_out, link_out


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--javaapplet-dir",
        default=CODE_ROOT / "JavaApplet",
        help="Directory containing ANGIE Minneapolis DBF files",
    )
    parser.add_argument(
        "--out-dir",
        default=REPO_ROOT / "assets" / "gmns",
        help="Output directory for GMNS CSV files",
    )
    parser.add_argument(
        "--network",
        choices=["skyways", "complete"],
        default="skyways",
        help="Choose actual skyway links or complete candidate downtown network",
    )
    args = parser.parse_args()

    node_out, link_out = convert(Path(args.javaapplet_dir), Path(args.out_dir), args.network)
    print(f"Wrote {node_out}")
    print(f"Wrote {link_out}")


if __name__ == "__main__":
    main()
