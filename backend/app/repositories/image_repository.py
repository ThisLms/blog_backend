import logging
from contextlib import contextmanager

from app.db.connection import get_connect

logger = logging.getLogger(__name__)

@contextmanager
def transaction():
    conn = get_connect()

    try:
        conn.begin()
        yield conn
        conn.commit()

    except Exception:
        conn.rollback()
        logger.exception("画像の保存に失敗しました。")
        raise

    finally:
        conn.close()

def fetch_one(conn, sql, parameters=()):
    cursor = None

    try:
        cursor = conn.cursor()
        cursor.execute(sql, parameters)
        return cursor.fetchone()

    finally:
        if cursor is not None:
            cursor.close()

def lock_storage(conn):
    sql = """
        SELECT id
        FROM image_storage_guard
        WHERE id = 1
        FOR UPDATE;
    """

    if fetch_one(conn, sql) is None:
        raise RuntimeError("画像保存領域の設定がありません。")


def lock_image_user(conn, user_id):
    sql = """
        SELECT user_id
        FROM users
        WHERE user_id = %s
        FOR UPDATE;
    """

    return fetch_one(conn, sql, (user_id,)) is not None

def get_existing_image(conn, user_id, request_id):
    sql = """
        SELECT
            image_id,
            source_hash,
            file_size,
            width,
            height
        FROM uploaded_images
        WHERE user_id = %s
          AND request_id = %s;
    """

    return fetch_one(
        conn,
        sql,
        (user_id, request_id),
    )

def get_image_usage(conn, user_id):
    sql = """
        SELECT
            COALESCE(SUM(file_size), 0) AS total_bytes,

            COALESCE(
                SUM(
                    CASE WHEN user_id = %s
                    THEN file_size ELSE 0 END
                ),
                0
            ) AS user_bytes,

            COALESCE(
                SUM(
                    CASE
                        WHEN user_id = %s
                         AND created_at >=
                             UTC_TIMESTAMP(6) - INTERVAL 1 DAY
                        THEN 1 ELSE 0
                    END
                ),
                0
            ) AS daily_count

        FROM uploaded_images;
    """

    return fetch_one(
        conn,
        sql,
        (user_id, user_id),
    )

def insert_image(conn, image):
    cursor = None

    try:
        cursor = conn.cursor()

        sql = """
            INSERT INTO uploaded_images (
                image_id,
                user_id,
                request_id,
                source_hash,
                file_size,
                width,
                height,
                created_at
            )
            VALUES (
                %s,
                %s,
                %s,
                %s,
                %s,
                %s,
                %s,
                UTC_TIMESTAMP(6)
            );
        """

        cursor.execute(sql, (
            image["image_id"],
            image["user_id"],
            image["request_id"],
            image["source_hash"],
            image["file_size"],
            image["width"],
            image["height"],
        ))

    finally:
        if cursor is not None:
            cursor.close()

def get_registered_image_ids(conn):
    cursor = None

    try:
        cursor = conn.cursor()

        sql = """
            SELECT image_id
            FROM uploaded_images;
        """

        cursor.execute(sql)

        return {
            row["image_id"]
            for row in cursor.fetchall()
        }

    finally:
        if cursor is not None:
            cursor.close()