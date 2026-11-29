import argparse
import os
import sqlite3
import tempfile
import time
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path


def snapshot(source, destination):
    uri = source.resolve().as_uri() + "?mode=ro"
    fd, name = tempfile.mkstemp(prefix=".spectrum-", suffix=".sqlite", dir=destination.parent)
    os.close(fd)
    temporary = Path(name)
    try:
        with closing(sqlite3.connect(uri, uri=True, timeout=15)) as live:
            with closing(sqlite3.connect(temporary)) as backup:
                live.backup(backup, pages=256, sleep=0.1)
                backup.execute("PRAGMA journal_mode=DELETE")
                if backup.execute("PRAGMA quick_check").fetchone() != ("ok",):
                    raise RuntimeError("SQLite integrity check failed")
                if backup.execute("PRAGMA foreign_key_check").fetchone() is not None:
                    raise RuntimeError("SQLite foreign key check failed")
        with temporary.open("rb") as file:
            os.fsync(file.fileno())
        temporary.replace(destination)
        directory = os.open(destination.parent, os.O_RDONLY | os.O_DIRECTORY)
        try:
            os.fsync(directory)
        finally:
            os.close(directory)
    finally:
        temporary.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", type=Path, default=Path("/var/lib/spectrum/radar.sqlite"))
    parser.add_argument("--directory", type=Path, default=Path("/var/lib/spectrum-backups"))
    args = parser.parse_args()
    timestamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    destination = args.directory / f"spectrum-{timestamp}.sqlite"
    snapshot(args.source, destination)
    print(f"Verified SQLite snapshot {destination.name} ({destination.stat().st_size} bytes)", flush=True)
    cutoff = time.time() - 14 * 86400
    for file in args.directory.glob("spectrum-????????T??????Z.sqlite"):
        if file != destination and file.stat().st_mtime < cutoff:
            file.unlink()


if __name__ == "__main__":
    main()
