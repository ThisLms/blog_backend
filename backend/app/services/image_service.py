import hashlib
import io
import os
import shutil
import tempfile
import uuid
from pathlib import Path
from urllib.parse import urlsplit

from PIL import Image, ImageOps, UnidentifiedImageError

from app.repositories.image_repository import (
    transaction,
    lock_storage,
    lock_image_user,
    get_existing_image,
    get_image_usage,
    insert_image,
)

MAX_FILE_BYTES = 5 * 1024 * 1024

STORAGE_DIR = Path(os.environ.get(
    "IMAGE_STORAGE_DIR",
    "/var/lib/moonlog/uploads",
))

PUBLIC_BASE = os.environ.get(
    "IMAGE_PUBLIC_BASE_URL",
    "https://api.moonlog.dev/media",
).rstrip("/")


class ImageUploadError(Exception):
    def __init__(self, status_code, detail):
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail


def normalize_image(data):
    try:
        # 拡張子やContent-Typeではなく、実際の画像内容を確認する。
        with Image.open(io.BytesIO(data)) as image:
            if image.format not in {"PNG", "JPEG", "WEBP"}:
                raise ImageUploadError(
                    415,
                    "PNG・JPEG・WebPに対応しています。",
                )

            width, height = image.size

            if (
                width < 1
                or height < 1
                or max(width, height) > 8000
                or width * height > 20_000_000
            ):
                raise ImageUploadError(
                    422,
                    "画像は各辺8,000px・2,000万画素以内にしてください。",
                )

            if getattr(image, "is_animated", False):
                raise ImageUploadError(
                    415,
                    "アニメーション画像には対応していません。",
                )

            image.verify()

        output = io.BytesIO()

        # verify後は開き直す。
        with Image.open(io.BytesIO(data)) as image:
            with ImageOps.exif_transpose(image) as oriented:
                mode = (
                    "RGBA"
                    if (
                        "A" in oriented.getbands()
                        or "transparency" in oriented.info
                    )
                    else "RGB"
                )

                with oriented.convert(mode) as converted:
                    converted.info.clear()

                    converted.save(
                        output,
                        format="WEBP",
                        quality=85,
                        method=4,
                        exif=b"",
                        icc_profile=b"",
                        xmp=b"",
                    )

                    width, height = converted.size

        encoded = output.getvalue()

        if len(encoded) > MAX_FILE_BYTES:
            raise ImageUploadError(
                413,
                "変換後の画像が5MiBを超えています。画像を縮小してください。",
            )

        return encoded, width, height

    except (
        UnidentifiedImageError,
        OSError,
        ValueError,
        Image.DecompressionBombError,
    ) as exc:
        raise ImageUploadError(
            422,
            "画像を読み込めませんでした。",
        ) from exc


def image_response(image):
    return {
        "image_id": image["image_id"],
        "url": f"{PUBLIC_BASE}/{image['image_id']}.webp",
        "width": image["width"],
        "height": image["height"],
        "file_size": image["file_size"],
    }


def service_upload_image(data, user_id, request_id):
    if not data or len(data) > MAX_FILE_BYTES:
        raise ImageUploadError(
            413,
            "画像は1バイト以上5MiB以下にしてください。",
        )

    public = urlsplit(PUBLIC_BASE)

    if (
        public.scheme != "https"
        or public.netloc != "api.moonlog.dev"
        or public.path != "/media"
        or public.query
        or public.fragment
    ):
        raise RuntimeError(
            "IMAGE_PUBLIC_BASE_URLの設定が正しくありません。",
        )

    source_hash = hashlib.sha256(data).hexdigest()
    encoded, width, height = normalize_image(data)

    STORAGE_DIR.mkdir(parents=True, exist_ok=True)

    temporary_dir = STORAGE_DIR / ".tmp"
    temporary_dir.mkdir(mode=0o700, exist_ok=True)

    temporary_path = None

    try:
        with transaction() as conn:
            lock_storage(conn)

            if not lock_image_user(conn, user_id):
                raise ImageUploadError(401, "invalid")

            existing = get_existing_image(
                conn,
                user_id,
                request_id,
            )

            if existing is not None:
                if existing["source_hash"] != source_hash:
                    raise ImageUploadError(
                        409,
                        "同じリクエストIDで異なる画像が送信されました。",
                    )

                existing_path = (
                    STORAGE_DIR
                    / f"{existing['image_id']}.webp"
                )

                if not existing_path.is_file():
                    raise RuntimeError(
                        "登録済み画像のファイルがありません。",
                    )

                result = image_response(existing)

            else:
                usage = get_image_usage(conn, user_id)

                if int(usage["daily_count"]) >= 20:
                    raise ImageUploadError(
                        429,
                        "画像は24時間に20枚までアップロードできます。",
                    )

                if (
                    int(usage["user_bytes"]) + len(encoded)
                    > 200 * 1024 * 1024
                ):
                    raise ImageUploadError(
                        413,
                        "画像の保存量がアカウント上限の200MiBを超えています。",
                    )

                if (
                    int(usage["total_bytes"]) + len(encoded)
                    > 10 * 1024**3
                ):
                    raise ImageUploadError(
                        507,
                        "画像の保存領域が上限に達しています。",
                    )

                if (
                    shutil.disk_usage(STORAGE_DIR).free
                    < len(encoded) + 1024**3
                ):
                    raise ImageUploadError(
                        507,
                        "画像を保存する空き容量がありません。",
                    )

                image = {
                    "image_id": uuid.uuid4().hex,
                    "user_id": user_id,
                    "request_id": request_id,
                    "source_hash": source_hash,
                    "file_size": len(encoded),
                    "width": width,
                    "height": height,
                }

                with tempfile.NamedTemporaryFile(
                    dir=temporary_dir,
                    suffix=".tmp",
                    delete=False,
                ) as temporary:
                    temporary_path = Path(temporary.name)

                    temporary.write(encoded)
                    temporary.flush()

                    os.fsync(temporary.fileno())
                    os.chmod(temporary_path, 0o644)

                destination = (
                    STORAGE_DIR
                    / f"{image['image_id']}.webp"
                )

                if destination.exists():
                    raise RuntimeError(
                        "画像ファイル名が重複しました。",
                    )

                os.replace(temporary_path, destination)
                temporary_path = None

                # Ubuntuではディレクトリへの変更も同期する。
                if os.name == "posix":
                    directory_fd = os.open(
                        STORAGE_DIR,
                        os.O_RDONLY | os.O_DIRECTORY,
                    )

                    try:
                        os.fsync(directory_fd)
                    finally:
                        os.close(directory_fd)

                insert_image(conn, image)
                result = image_response(image)

        # COMMITが成功してからURLを返す。
        return result

    finally:
        if temporary_path is not None:
            temporary_path.unlink(missing_ok=True)

        # 最終ファイルはここで削除しない。
        # COMMITの結果が不明な障害でも、
        # 登録済み画像を消さないため。