import logging
from contextlib import contextmanager

from app.db.connection import get_connect

logger = logging.getLogger(__name__)

def repository_signup(user_info,conn = None):
    owns_connection = conn is None
    cursor = None

    try:
        if owns_connection:
            conn = get_connect()

        cursor = conn.cursor()

        sql = """
            INSERT INTO users 
                (login_id
                ,hashed_password
                ,user_name
                ,email
                ,gender
                ,introduction
                ,birthday)
            VALUES
                (%s
                ,%s
                ,%s
                ,%s
                ,%s
                ,%s
                ,%s);
        """

        cursor.execute(sql,(
            user_info["login_id"]
            ,user_info["hashed_password"]
            ,user_info["user_name"]
            ,user_info["email"]
            ,user_info["gender"]
            ,user_info["introduction"]
            ,user_info["birthday"]))

        if owns_connection:
            conn.commit()

        return True
    except Exception as e:
        if owns_connection and conn is not None:
            conn.rollback()

        logger.exception(e)
        raise
    finally:
        if cursor is not None:
            cursor.close()

        if owns_connection and conn is not None:
            conn.close()

# MyPage
def repository_get_profile(user_id, conn=None):
    owns_connection = conn is None
    cursor = None

    try:
        if owns_connection:
            conn = get_connect()

        cursor = conn.cursor()

        sql = """
            SELECT
                u.login_id,
                u.user_name,
                u.email,
                u.gender,
                u.introduction,
                u.birthday,
                u.join_date,
                a.authority_name
            FROM users AS u
            INNER JOIN authority AS a
                ON a.authority_id = u.authority_id
            WHERE u.user_id = %s;
        """

        cursor.execute(sql, (user_id,))
        return cursor.fetchone()

    except Exception:
        logger.exception("会員情報の取得に失敗しました。")
        raise

    finally:
        if cursor is not None:
            cursor.close()

        if owns_connection and conn is not None:
            conn.close()

def repository_update_profile(user_id, user_info):
    conn = None
    cursor = None

    try:
        conn = get_connect()
        conn.begin()
        cursor = conn.cursor()

        # 存在確認と更新を同じトランザクションで行う
        select_sql = """
            SELECT user_id
            FROM users
            WHERE user_id = %s
            FOR UPDATE;
        """

        cursor.execute(select_sql, (user_id,))

        if cursor.fetchone() is None:
            conn.commit()
            return None

        update_sql = """
            UPDATE users
            SET
                user_name = %s,
                email = %s,
                gender = %s,
                birthday = %s,
                introduction = %s
            WHERE user_id = %s;
        """

        cursor.execute(update_sql, (
            user_info["user_name"],
            user_info["email"],
            user_info["gender"],
            user_info["birthday"],
            user_info["introduction"],
            user_id,
        ))

        profile = repository_get_profile(user_id, conn=conn)

        if profile is None:
            raise RuntimeError("更新した会員情報を取得できませんでした。")

        conn.commit()
        return profile

    except Exception:
        if conn is not None:
            conn.rollback()

        logger.exception("会員情報の更新に失敗しました。")
        raise

    finally:
        if cursor is not None:
            cursor.close()

        if conn is not None:
            conn.close()

@contextmanager
def transaction():
    conn = get_connect()

    try:
        conn.begin()
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def get_withdrawal_user(conn, user_id):
    cursor = None

    try:
        cursor = conn.cursor()

        sql = """
            SELECT
                u.user_id,
                u.login_id,
                u.user_name,
                u.hashed_password,
                a.authority_name
            FROM users AS u
            INNER JOIN authority AS a
                ON a.authority_id = u.authority_id
            WHERE u.user_id = %s
            FOR UPDATE;
        """

        cursor.execute(sql, (user_id,))
        return cursor.fetchone()

    finally:
        if cursor is not None:
            cursor.close()


def get_withdrawal_posts(conn, user_id):
    cursor = None

    try:
        cursor = conn.cursor()

        sql = """
            SELECT
                post_id,
                is_notice
            FROM post
            WHERE user_id = %s
            ORDER BY post_id
            FOR UPDATE;
        """

        cursor.execute(sql, (user_id,))
        return cursor.fetchall()

    finally:
        if cursor is not None:
            cursor.close()


def delete_user_posts(conn, user_id):
    cursor = None

    try:
        cursor = conn.cursor()

        sql = """
            DELETE FROM post
            WHERE user_id = %s;
        """

        cursor.execute(sql, (user_id,))

    finally:
        if cursor is not None:
            cursor.close()


def delete_user_account(conn, user_id):
    cursor = None

    try:
        cursor = conn.cursor()

        sql = """
            DELETE FROM users
            WHERE user_id = %s;
        """

        cursor.execute(sql, (user_id,))

        if cursor.rowcount != 1:
            raise RuntimeError("削除対象の会員を確認できませんでした。")

    finally:
        if cursor is not None:
            cursor.close()

def get_password_change_user(conn, user_id):
    cursor = None

    try:
        cursor = conn.cursor()

        sql = """
            SELECT
                user_id,
                hashed_password
            FROM users
            WHERE user_id = %s
            FOR UPDATE;
        """

        cursor.execute(sql, (user_id,))
        return cursor.fetchone()

    except Exception:
        logger.exception("パスワード変更対象の取得に失敗しました。")
        raise

    finally:
        if cursor is not None:
            cursor.close()


def update_user_password(conn, user_id, hashed_password):
    cursor = None

    try:
        cursor = conn.cursor()

        sql = """
            UPDATE users
            SET hashed_password = %s
            WHERE user_id = %s;
        """

        cursor.execute(sql, (hashed_password, user_id))

        if cursor.rowcount != 1:
            raise RuntimeError(
                "パスワード変更対象を確認できませんでした。"
            )

    except Exception:
        logger.exception("パスワードの更新に失敗しました。")
        raise

    finally:
        if cursor is not None:
            cursor.close()