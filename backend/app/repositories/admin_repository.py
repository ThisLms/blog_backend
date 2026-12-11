from contextlib import contextmanager

from app.db.connection import get_connect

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
        raise

    finally:
        if cursor is not None:
            cursor.close()

        conn.close()

def get_admin_users(conn, page, q):
    cursor = None

    try:
        cursor = conn.cursor()

        conditions = "1 = 1"
        parameters = []

        if q:
            escaped_q = (
                q.replace("!", "!!")
                 .replace("%", "!%")
                 .replace("_", "!_")
            )
            pattern = f"%{escaped_q}%"

            conditions += """
                AND (
                    u.login_id LIKE %s ESCAPE '!'
                    OR u.user_name LIKE %s ESCAPE '!'
                )
            """
            parameters.extend((pattern, pattern))

        count_sql = f"""
            SELECT COUNT(*) AS total
            FROM users AS u
            WHERE {conditions};
        """

        cursor.execute(count_sql, tuple(parameters))
        total = cursor.fetchone()["total"]

        list_sql = f"""
            SELECT
                u.user_id,
                u.login_id,
                u.user_name,
                u.email,
                u.join_date,
                a.authority_name
            FROM users AS u
            INNER JOIN authority AS a
                ON a.authority_id = u.authority_id
            WHERE {conditions}
            ORDER BY u.join_date DESC, u.user_id DESC
            LIMIT %s OFFSET %s;
        """

        cursor.execute(
            list_sql,
            (*parameters, 5, (page - 1) * 5),
        )

        return {
            "users": cursor.fetchall(),
            "total": total,
        }

    finally:
        if cursor is not None:
            cursor.close()

def get_admin_user(conn, user_id):
    cursor = None

    try:
        cursor = conn.cursor()

        sql = """
            SELECT
                u.user_id,
                u.login_id,
                u.user_name,
                u.email,
                u.gender,
                u.birthday,
                u.introduction,
                u.join_date,
                a.authority_name,
                (
                    SELECT COUNT(*)
                    FROM post AS p
                    WHERE p.user_id = u.user_id
                ) AS post_count
            FROM users AS u
            INNER JOIN authority AS a
                ON a.authority_id = u.authority_id
            WHERE u.user_id = %s;
        """

        cursor.execute(sql, (user_id,))
        return cursor.fetchone()

    finally:
        if cursor is not None:
            cursor.close()

def lock_authorities(conn):
    cursor = None

    try:
        cursor = conn.cursor()

        sql = """
            SELECT
                authority_id,
                authority_name
            FROM authority
            WHERE authority_name IN ('ADMIN', 'USER')
            ORDER BY authority_id
            FOR UPDATE;
        """

        cursor.execute(sql)
        return cursor.fetchall()

    finally:
        if cursor is not None:
            cursor.close()

def lock_role_users(conn, actor_id, target_id):
    cursor = None

    try:
        cursor = conn.cursor()

        sql = """
            SELECT
                user_id,
                authority_id
            FROM users
            WHERE user_id IN (%s, %s)
            ORDER BY user_id
            FOR UPDATE;
        """

        cursor.execute(sql, (actor_id, target_id))
        return cursor.fetchall()

    finally:
        if cursor is not None:
            cursor.close()

def lock_admin_users(conn, admin_authority_id):
    cursor = None

    try:
        cursor = conn.cursor()

        sql = """
            SELECT user_id
            FROM users
            WHERE authority_id = %s
            ORDER BY user_id
            FOR UPDATE;
        """

        cursor.execute(sql, (admin_authority_id,))
        return cursor.fetchall()

    finally:
        if cursor is not None:
            cursor.close()

def update_user_authority(conn, user_id, authority_id):
    cursor = None

    try:
        cursor = conn.cursor()

        sql = """
            UPDATE users
            SET authority_id = %s
            WHERE user_id = %s;
        """

        cursor.execute(sql, (authority_id, user_id))

    finally:
        if cursor is not None:
            cursor.close()