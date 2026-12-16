def lock_follow_users(conn, user_ids):
    cursor = None
    existing = set()

    try:
        cursor = conn.cursor()

        sql = """
            SELECT user_id
            FROM users
            WHERE user_id = %s
            FOR UPDATE;
        """

        # 서로 팔로우하는 요청에서도 사용자 잠금 순서를 통일한다.
        for user_id in sorted(set(user_ids)):
            cursor.execute(sql, (user_id,))

            if cursor.fetchone() is not None:
                existing.add(user_id)

        return existing

    finally:
        if cursor is not None:
            cursor.close()

def repository_is_following(conn, follower_id, following_id):
    cursor = None

    try:
        cursor = conn.cursor()

        sql = """
            SELECT following_id
            FROM user_follows
            WHERE follower_id = %s
              AND following_id = %s;
        """

        cursor.execute(sql, (
            follower_id,
            following_id,
        ))

        return cursor.fetchone() is not None

    finally:
        if cursor is not None:
            cursor.close()

def repository_insert_follow(conn, follower_id, following_id):
    cursor = None

    try:
        cursor = conn.cursor()

        sql = """
            INSERT INTO user_follows (
                follower_id,
                following_id
            )
            VALUES (%s, %s);
        """

        cursor.execute(sql, (
            follower_id,
            following_id,
        ))

    finally:
        if cursor is not None:
            cursor.close()

def repository_delete_follow(conn, follower_id, following_id):
    cursor = None

    try:
        cursor = conn.cursor()

        sql = """
            DELETE FROM user_follows
            WHERE follower_id = %s
              AND following_id = %s;
        """

        cursor.execute(sql, (
            follower_id,
            following_id,
        ))

    finally:
        if cursor is not None:
            cursor.close()

def repository_get_following_list(conn, follower_id, page):
    cursor = None
    page_size = 5
    offset = (page - 1) * page_size

    try:
        cursor = conn.cursor()

        sql = """
            SELECT
                (
                    SELECT COUNT(*)
                    FROM user_follows AS counted
                    WHERE counted.follower_id = actor.user_id
                ) AS total,
                selected.following_id AS user_id,
                selected.user_name,
                selected.created_at AS followed_at
            FROM users AS actor
            LEFT JOIN (
                SELECT
                    f.follower_id,
                    f.following_id,
                    target.user_name,
                    f.created_at
                FROM user_follows AS f
                INNER JOIN users AS target
                    ON target.user_id = f.following_id
                WHERE f.follower_id = %s
                ORDER BY
                    f.created_at DESC,
                    f.following_id DESC
                LIMIT %s OFFSET %s
            ) AS selected
                ON selected.follower_id = actor.user_id
            WHERE actor.user_id = %s
            ORDER BY
                selected.created_at DESC,
                selected.following_id DESC;
        """

        cursor.execute(sql, (
            follower_id,
            page_size,
            offset,
            follower_id,
        ))

        return cursor.fetchall()

    finally:
        if cursor is not None:
            cursor.close()