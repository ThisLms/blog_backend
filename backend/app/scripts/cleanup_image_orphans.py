import argparse
import re
import time

from app.repositories.image_repository import (
    transaction,
    lock_storage,
    get_registered_image_ids,
)
from app.services.image_service import STORAGE_DIR


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()

    cutoff = time.time() - 24 * 60 * 60

    with transaction() as conn:
        lock_storage(conn)
        registered = get_registered_image_ids(conn)

        candidates = []

        if STORAGE_DIR.is_dir():
            for path in STORAGE_DIR.glob("*.webp"):
                if (
                    re.fullmatch(
                        r"[0-9a-f]{32}\.webp",
                        path.name,
                    )
                    and not path.is_symlink()
                    and path.is_file()
                    and path.stem not in registered
                    and path.stat().st_mtime < cutoff
                ):
                    candidates.append(path)

            temporary_dir = STORAGE_DIR / ".tmp"

            for path in temporary_dir.glob("*.tmp"):
                if (
                    not path.is_symlink()
                    and path.is_file()
                    and path.stat().st_mtime < cutoff
                ):
                    candidates.append(path)

        for path in candidates:
            print(
                "DELETE" if args.apply else "DRY-RUN",
                path.name,
            )

            if args.apply:
                path.unlink()


if __name__ == "__main__":
    main()