"""
Loads CSV/Excel files into the Bronze layer without losing or altering data.

- Every cell is stored as the text found in the file: "007" stays "007", a 16-digit ID stays
  intact, and "12.50" keeps its zero. Types are decided later, on the way to Silver.
- Rows with more cells than the header are kept in silver._quarantine_rows with their line number.
- The new table is filled first and swapped in at the end of one transaction, so a failed load
  leaves the previous table untouched.
- CSV files are streamed, so memory use does not grow with the file size.
"""

import csv
import io
import json
import re
from typing import Callable, Iterable, Iterator

MALFORMED = "MALFORMED_ROW"
_INTERNAL = {"_ingested_at", "_source_id"}
_MAX_IDENTIFIER_BYTES = 63

csv.field_size_limit(64 * 1024 * 1024)


def column_names(header: list[str]) -> list[str]:
    """Physical column names: safe characters, never empty, never repeated."""
    names: list[str] = []
    used = set(_INTERNAL)
    for index, raw in enumerate(header):
        base = re.sub(r"[^A-Za-z0-9_\u00C0-\u024F.-]", "_", raw.strip()) or f"kolom_{index + 1}"
        base = base.encode()[:_MAX_IDENTIFIER_BYTES].decode(errors="ignore")
        name, n = base, 1
        while name in used:
            suffix = f"_{n}"
            name = base.encode()[: _MAX_IDENTIFIER_BYTES - len(suffix)].decode(errors="ignore") + suffix
            n += 1
        used.add(name)
        names.append(name)
    return names


class RowSource:
    """A header plus an iterator of (line number, cells)."""

    def __init__(self, header: list[str], rows: Iterator[tuple[int, list]]):
        self.header = header
        self.rows = rows


def open_csv(path, sep: str, encoding: str) -> RowSource:
    handle = open(path, "r", encoding=encoding, newline="")
    # PostgreSQL text cannot hold NUL characters.
    reader = csv.reader((line.replace("\0", "") for line in handle), delimiter=sep)
    header: list[str] = []
    for header in reader:
        if any(cell.strip() for cell in header):
            break
    if header:
        header[0] = header[0].lstrip("\ufeff")

    def rows():
        with handle:
            for cells in reader:
                if cells:  # a blank line is not a row
                    yield reader.line_num, cells

    return RowSource(header, rows())


def open_excel(path, sheet_name: str | None) -> RowSource:
    import pandas as pd

    df = pd.read_excel(path, sheet_name=sheet_name or 0, dtype=str, keep_default_na=False, na_values=[""])
    df = df.astype(object).where(df.notna(), None)
    header = ["" if str(c).startswith("Unnamed: ") else str(c) for c in df.columns]
    rows = ((i + 2, list(r)) for i, r in enumerate(df.itertuples(index=False, name=None)))
    return RowSource(header, (item for item in rows if any(cell is not None for cell in item[1])))


def _copy_text(cell) -> str:
    if cell is None or cell == "":
        return "\\N"
    return (
        str(cell).replace("\0", "").replace("\\", "\\\\").replace("\t", "\\t").replace("\n", "\\n").replace("\r", "\\r")
    )


class _CopyStream(io.TextIOBase):
    """File-like view over generated lines, for psycopg2's copy_expert."""

    def __init__(self, lines: Iterable[str]):
        self._lines = iter(lines)
        self._rest = ""

    def readable(self):
        return True

    def read(self, size=-1):
        parts, have = [self._rest], len(self._rest)
        while size < 0 or have < size:
            line = next(self._lines, None)
            if line is None:
                break
            parts.append(line)
            have += len(line)
        data = "".join(parts)
        if size < 0:
            self._rest = ""
            return data
        self._rest = data[size:]
        return data[:size]


def _ensure_quarantine(cur):
    cur.execute("CREATE SCHEMA IF NOT EXISTS silver")
    cur.execute(
        """CREATE TABLE IF NOT EXISTS silver._quarantine_rows (
             id SERIAL PRIMARY KEY, pipeline_id INTEGER, source_table TEXT,
             quarantine_reason TEXT, raw_payload JSONB, created_at TIMESTAMPTZ DEFAULT NOW())"""
    )


def load(
    conn,
    open_source: Callable[[], RowSource],
    table: str,
    source_id: int,
    append: bool = False,
    replace_column: str | None = None,
    replace_value: str | None = None,
) -> dict:
    """
    Writes the rows to bronze."<table>" in one transaction and returns
    {"rows", "rejected", "total", "columns"}.

    append=True adds to the existing table. replace_column/replace_value first delete the rows
    holding that value, so a sync that re-reads its last cursor value does not store them twice.
    """
    source = open_source()
    if not source.header:
        return {"rows": 0, "rejected": 0, "total": 0, "columns": []}
    names = column_names(source.header)
    width = len(names)
    accepted = 0
    rejected_count = 0

    cur = conn.cursor()
    cur.execute("CREATE SCHEMA IF NOT EXISTS bronze")
    _ensure_quarantine(cur)
    cur.execute("SELECT pg_advisory_xact_lock(hashtext(%s))", (f"bronze.{table}",))
    cur.execute("SELECT to_regclass(%s) IS NOT NULL", (f'bronze."{table}"',))
    append = append and cur.fetchone()[0]

    if append:
        target = f'bronze."{table}"'
        for name in names:
            cur.execute(f'ALTER TABLE {target} ADD COLUMN IF NOT EXISTS "{name}" TEXT')
        if replace_column and replace_value is not None:
            # The caller knows the column by its name in the file.
            stored = names[source.header.index(replace_column)]
            cur.execute(f'DELETE FROM {target} WHERE "{stored}" = %s', (replace_value,))
    else:
        target = f'bronze."_load_{abs(hash((table, source_id))) % 10**10}"'
        cur.execute(f"DROP TABLE IF EXISTS {target}")
        defs = ", ".join(f'"{n}" TEXT' for n in names)
        cur.execute(
            f'CREATE TABLE {target} ({defs}, "_ingested_at" TIMESTAMPTZ DEFAULT NOW(), '
            f'"_source_id" INTEGER DEFAULT {int(source_id)})'
        )
        cur.execute(
            "DELETE FROM silver._quarantine_rows WHERE source_table = %s AND quarantine_reason LIKE %s",
            (table, f"{MALFORMED}%"),
        )

    # COPY holds the connection, so rejected rows are spooled and written afterwards.
    import tempfile

    spool = tempfile.TemporaryFile("w+", encoding="utf-8")

    def lines():
        nonlocal accepted, rejected_count
        for line_no, cells in source.rows:
            if len(cells) > width and not any(str(c or "").strip() for c in cells[width:]):
                cells = cells[:width]  # only trailing separators
            elif len(cells) < width:
                cells = cells + [None] * (width - len(cells))  # omitted trailing cells are empty
            if len(cells) != width:
                rejected_count += 1
                spool.write(json.dumps([line_no, len(cells), cells], ensure_ascii=False) + "\n")
                continue
            accepted += 1
            yield "\t".join(map(_copy_text, cells)) + "\n"

    cols = ", ".join(f'"{n}"' for n in names)
    cur.copy_expert(f"COPY {target} ({cols}) FROM STDIN", _CopyStream(lines()))

    if rejected_count:
        spool.seek(0)

        def rejects():
            for raw in spool:
                line_no, found, cells = json.loads(raw)
                payload = {"_baris": line_no, **dict(zip(names, cells))}
                if found > width:
                    payload["_kelebihan"] = cells[width:]
                reason = f"{MALFORMED}: baris {line_no} berisi {found} kolom, seharusnya {width}"
                yield "\t".join(map(_copy_text, (table, reason, json.dumps(payload, ensure_ascii=False)))) + "\n"

        cur.copy_expert(
            "COPY silver._quarantine_rows (source_table, quarantine_reason, raw_payload) FROM STDIN",
            _CopyStream(rejects()),
        )
    spool.close()

    if not append:
        cur.execute(f'DROP TABLE IF EXISTS bronze."{table}"')
        cur.execute(f'ALTER TABLE {target} RENAME TO "{table}"')
    cur.execute(f'SELECT COUNT(*) FROM bronze."{table}"')
    total = cur.fetchone()[0]
    cur.close()
    conn.commit()
    return {
        "rows": accepted,
        "rejected": rejected_count,
        "total": total,
        "columns": [{"name": n, "type": "TEXT"} for n in names],
    }
