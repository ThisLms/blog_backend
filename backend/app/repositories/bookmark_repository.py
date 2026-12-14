import logging
from contextlib import contextmanager

from app.db.connection import get_connect

logger = logging.getLogger(__name__)


@contextmanager
def transaction():
    conn = get_connect()
    cursor = None

    try:
        cursor = conn.cursor()

        isolation_sql = """
            SET TRANSACTION ISOLATION LEVEL REPEATABLE READ;
        """

        cursor.execute(isolation_sql)
        cursor.close()
        cursor = None

        conn.begin()
        yield conn
        conn.commit()

    except Exception:
        conn.rollback()
        logger.exception("ブックマークの処理に失敗しました。")
        raise

    finally:
        if cursor is not None:
            cursor.close()

        conn.close()


def lock_bookmark_user(conn, user_id):
    cursor = None

    try:
        cursor = conn.cursor()

        sql = """
            SELECT user_id
            FROM users
            WHERE user_id = %s
            FOR UPDATE;
        """

        cursor.execute(sql, (user_id,))
        return cursor.fetchone() is not None

    finally:
        if cursor is not None:
            cursor.close()


def get_bookmark_post(conn, post_id):
    cursor = None

    try:
        cursor = conn.cursor()

        sql = """
            SELECT post_id
            FROM post
            WHERE post_id = %s
            FOR SHARE;
        """

        cursor.execute(sql, (post_id,))
        return cursor.fetchone() is not None

    finally:
        if cursor is not None:
            cursor.close()


def is_bookmarked(conn, user_id, post_id):
    cursor = None

    try:
        cursor = conn.cursor()

        sql = """
            SELECT post_id
            FROM post_bookmarks
            WHERE user_id = %s
              AND post_id = %s;
        """

        cursor.execute(sql, (user_id, post_id))
        return cursor.fetchone() is not None

    finally:
        if cursor is not None:
            cursor.close()


def insert_bookmark(conn, user_id, post_id):
    cursor = None

    try:
        cursor = conn.cursor()

        sql = """
            INSERT INTO post_bookmarks (
                user_id,
                post_id
            )
            VALUES (%s, %s);
        """

        cursor.execute(sql, (user_id, post_id))

    finally:
        if cursor is not None:
            cursor.close()


def delete_bookmark(conn, user_id, post_id):
    cursor = None

    try:
        cursor = conn.cursor()

        sql = """
            DELETE FROM post_bookmarks
            WHERE user_id = %s
              AND post_id = %s;
        """

        cursor.execute(sql, (user_id, post_id))

    finally:
        if cursor is not None:
            cursor.close()


def get_bookmark_list(conn, user_id, page):
    cursor = None
    page_size = 5
    offset = (page - 1) * page_size

    try:
        cursor = conn.cursor()

        count_sql = """
            SELECT COUNT(*) AS total
            FROM post_bookmarks
            WHERE user_id = %s;
        """

        cursor.execute(count_sql, (user_id,))
        total = cursor.fetchone()["total"]

        list_sql = """
            SELECT
                p.post_id,
                p.title,
                u.user_name,
                COALESCE(p.views, 0) AS views,
                p.is_notice,
                DATE(p.created_at) AS created_at,
                b.created_at AS saved_at,
                t.tag_id,
                t.tag_name
            FROM (
                SELECT
                    post_id,
                    created_at
                FROM post_bookmarks
                WHERE user_id = %s
                ORDER BY created_at DESC, post_id DESC
                LIMIT %s OFFSET %s
            ) AS b
            INNER JOIN post AS p
                ON p.post_id = b.post_id
            INNER JOIN users AS u
                ON u.user_id = p.user_id
            LEFT JOIN post_tags AS pt
                ON pt.post_id = p.post_id
            LEFT JOIN tags AS t
                ON t.tag_id = pt.tag_id
            ORDER BY
                b.created_at DESC,
                b.post_id DESC,
                t.tag_id;
        """

        cursor.execute(
            list_sql,
            (user_id, page_size, offset),
        )

        return {
            "total": total,
            "rows": cursor.fetchall(),
        }

    finally:
        if cursor is not None:
            cursor.close()