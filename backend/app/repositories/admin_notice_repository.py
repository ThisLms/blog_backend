def update_notice_status(conn, post_id, is_notice):
    cursor = None

    try:
        cursor = conn.cursor()

        sql = """
            UPDATE post
            SET
                is_notice = %s,
                updated_at = CURRENT_TIMESTAMP
            WHERE post_id = %s;
        """

        cursor.execute(sql, (int(is_notice), post_id))

    finally:
        if cursor is not None:
            cursor.close()


def update_notice_owner(conn, post_id, user_id):
    cursor = None

    try:
        cursor = conn.cursor()

        sql = """
            UPDATE post
            SET
                user_id = %s,
                updated_at = CURRENT_TIMESTAMP
            WHERE post_id = %s;
        """

        cursor.execute(sql, (user_id, post_id))

    finally:
        if cursor is not None:
            cursor.close()