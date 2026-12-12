import logging
import math

from app.db.connection import get_connect

logger = logging.getLogger(__name__)


def reserve_inquiry_send(user_id):
    conn = None
    cursor = None

    try:
        conn = get_connect()
        conn.begin()

        cursor = conn.cursor()

        # 同じ会員の送信処理と退会処理を直列化する
        sql = """
            SELECT
                user_id
            FROM
                users
            WHERE
                user_id = %s
            FOR UPDATE;
        """

        cursor.execute(sql, (user_id,))
        user = cursor.fetchone()

        if user is None:
            conn.commit()

            return {
                "flag": False,
                "error_code": "USER_NOT_FOUND",
            }

        sql = """
            INSERT INTO inquiry_send_limits (
                user_id,
                next_allowed_at
            )
            VALUES (
                %s,
                UTC_TIMESTAMP(6)
            )
            ON DUPLICATE KEY UPDATE
                user_id = %s;
        """

        cursor.execute(sql, (user_id, user_id))

        sql = """
            SELECT
                next_allowed_at,
                UTC_TIMESTAMP(6) AS checked_at
            FROM
                inquiry_send_limits
            WHERE
                user_id = %s
            FOR UPDATE;
        """

        cursor.execute(sql, (user_id,))
        limit_info = cursor.fetchone()

        remaining = (
            limit_info["next_allowed_at"] - limit_info["checked_at"]
        ).total_seconds()

        if remaining > 0:
            conn.commit()

            return {
                "flag": False,
                "error_code": "RATE_LIMITED",
                "retry_after": max(1, math.ceil(remaining)),
            }

        sql = """
            UPDATE
                inquiry_send_limits
            SET
                next_allowed_at =
                    DATE_ADD(UTC_TIMESTAMP(6), INTERVAL 60 SECOND)
            WHERE
                user_id = %s;
        """

        cursor.execute(sql, (user_id,))
        conn.commit()

        return {"flag": True}

    except Exception:
        if conn is not None:
            conn.rollback()

        logger.exception("問い合わせの送信制限を確認できませんでした。")
        raise

    finally:
        if cursor is not None:
            cursor.close()

        if conn is not None:
            conn.close()