"""Bundle Spectrum with a snapshot of its public source data."""

import argparse
from contextlib import closing
from pathlib import Path
import sqlite3
import sys
import tarfile
from tempfile import TemporaryDirectory


SITE = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(SITE / "backend"))
from server import STATIC_FILES


PUBLIC_TABLES = ("events", "stars", "status", "archive_jobs")
VENDOR_SUFFIXES = {".js", ".css", ".woff2"}


def snapshot(source, destination):
    source_uri = source.resolve().as_uri() + "?mode=ro"
    with closing(sqlite3.connect(destination, uri=True)) as db, db:
        db.execute("ATTACH DATABASE ? AS local", (source_uri,))
        db.execute("BEGIN")
        for table in PUBLIC_TABLES:
            row = db.execute(
                "SELECT sql FROM local.sqlite_master WHERE type='table' AND name=?", (table,)
            ).fetchone()
            if row is None:
                raise ValueError(f"Missing public table: {table}")
            db.execute(row[0])
            db.execute(f"INSERT INTO main.{table} SELECT * FROM local.{table}")
        return {table: db.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0] for table in PUBLIC_TABLES}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    if not args.db.is_file():
        parser.error("provide an existing Spectrum database")
    if args.output.resolve() == args.db.resolve() or not args.output.name.endswith(".tar.gz"):
        parser.error("the output must be a separate .tar.gz file")
    args.output.parent.mkdir(parents=True, exist_ok=True)

    with TemporaryDirectory(dir=args.output.parent) as temporary:
        scratch = Path(temporary)
        seed = scratch / "public.sqlite"
        counts = snapshot(args.db, seed)
        seed.chmod(0o644)
        staging = scratch / args.output.name
        with tarfile.open(staging, "w:gz") as bundle:
            for name in sorted(STATIC_FILES):
                path = SITE / name
                if path.is_file():
                    bundle.add(path, arcname=name)
            for path in sorted((SITE / "backend").glob("*.py")):
                bundle.add(path, arcname=path.relative_to(SITE))
            for path in sorted((SITE / "vendor").rglob("*")):
                if path.is_file() and (path.suffix in VENDOR_SUFFIXES or path.name == "OFL.txt"):
                    bundle.add(path, arcname=path.relative_to(SITE))
            for name in ("spectrum.service", "Caddyfile", "README.md"):
                relative = Path("deploy/ecs") / name
                bundle.add(SITE / relative, arcname=relative)
            for path in sorted((SITE / "deploy/ecs/ops").iterdir()):
                if path.is_file() and path.suffix in {".py", ".service", ".timer"}:
                    bundle.add(path, arcname=path.relative_to(SITE))
            bundle.add(seed, arcname="public.sqlite")
        staging.chmod(0o600)
        staging.replace(args.output)

    print(f"{args.output} · {counts}")


if __name__ == "__main__":
    main()
