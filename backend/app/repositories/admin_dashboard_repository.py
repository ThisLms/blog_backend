def get_dashboard_counts(conn):
    cursor = None

    try:
        cursor = conn.cursor()

        users_sql = """
            SELECT
                COUNT(*) AS user_count,
                COUNT(
                    CASE
                        WHEN a.authority_name = 'ADMIN' THEN 1
                    END
                ) AS admin_count
            FROM users AS u
            INNER JOIN authority AS a
                ON a.authority_id = u.authority_id;
        """

        cursor.execute(users_sql)
        user_counts = cursor.fetchone()

        posts_sql = """
            SELECT
                COUNT(
                    CASE
                        WHEN is_notice = 0 THEN 1
                    END
                ) AS normal_post_count,
                COUNT(
                    CASE
                        WHEN is_notice = 1 THEN 1
                    END
                ) AS notice_count
            FROM post;
        """

        cursor.execute(posts_sql)
        post_counts = cursor.fetchone()

        return {
            "user_count": user_counts["user_count"],
            "admin_count": user_counts["admin_count"],
            "normal_post_count": post_counts["normal_post_count"],
            "notice_count": post_counts["notice_count"],
        }

    finally:
        if cursor is not None:
            cursor.close()


def get_dashboard_recent_users(conn):
    cursor = None

    try:
        cursor = conn.cursor()

        sql = """
            SELECT
                u.user_id,
                u.login_id,
                u.user_name,
                u.join_date,
                a.authority_name
            FROM users AS u
            INNER JOIN authority AS a
                ON a.authority_id = u.authority_id
            ORDER BY u.join_date DESC, u.user_id DESC
            LIMIT 5;
        """

        cursor.execute(sql)
        return cursor.fetchall()

    finally:
        if cursor is not None:
            cursor.close()


def get_dashboard_recent_posts(conn):
    cursor = None

    try:
        cursor = conn.cursor()

        sql = """
            SELECT
                p.post_id,
                p.user_id,
                u.user_name,
                p.title,
                p.is_notice,
                p.created_at
            FROM post AS p
            INNER JOIN users AS u
                ON u.user_id = p.user_id
            ORDER BY p.created_at DESC, p.post_id DESC
            LIMIT 5;
        """

        cursor.execute(sql)
        return cursor.fetchall()

    finally:
        if cursor is not None:
            cursor.close()