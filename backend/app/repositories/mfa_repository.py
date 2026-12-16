def get_auth_user(conn, *, user_id=None, login_id=None, lock=False):
    cursor = None
    try:
        cursor = conn.cursor()
        condition = "u.user_id = %s" if user_id is not None else "u.login_id = %s"
        sql = """
            SELECT u.user_id, u.hashed_password, u.user_name,
                u.auth_version, a.authority_name
            FROM users AS u
            INNER JOIN authority AS a ON a.authority_id = u.authority_id
            WHERE """ + condition + (" FOR UPDATE" if lock else "")
        cursor.execute(sql, (user_id if user_id is not None else login_id,))
        return cursor.fetchone()
    finally:
        if cursor is not None:
            cursor.close()

def get_auth_context(conn, user_id, family_id):
    cursor = None
    try:
        cursor = conn.cursor()
        sql = """
            SELECT u.user_id, u.auth_version,
                (m.secret_encrypted IS NOT NULL) AS mfa_enabled,
                EXISTS (
                    SELECT 1 FROM refresh_tokens AS r
                    WHERE r.user_id = u.user_id AND r.family_id = %s
                      AND r.used_at IS NULL AND r.revoked_at IS NULL
                      AND r.expires_at > UTC_TIMESTAMP(6)
                      AND r.auth_version = u.auth_version
                      AND r.mfa_verified = (m.secret_encrypted IS NOT NULL)
                ) AS session_active
            FROM users AS u
            LEFT JOIN user_mfa AS m ON m.user_id = u.user_id
            WHERE u.user_id = %s;
        """
        cursor.execute(sql, (family_id, user_id))
        return cursor.fetchone()
    finally:
        if cursor is not None:
            cursor.close()

def get_mfa_state(conn, user_id, lock=False):
    cursor = None
    try:
        cursor = conn.cursor()
        sql = "SELECT * FROM user_mfa WHERE user_id = %s"
        if lock:
            sql += " FOR UPDATE"
        cursor.execute(sql, (user_id,))
        return cursor.fetchone()
    finally:
        if cursor is not None:
            cursor.close()

def create_mfa_state(conn, user_id):
    # The service already holds the users row lock and checked for absence.
    cursor = None
    try:
        cursor = conn.cursor()
        sql = "INSERT INTO user_mfa (user_id) VALUES (%s);"
        cursor.execute(sql, (user_id,))
    finally:
        if cursor is not None:
            cursor.close()

def record_failure(conn, user_id, window_at, count):
    cursor = None
    try:
        cursor = conn.cursor()
        sql = """
            UPDATE user_mfa SET failure_window_at = %s, failure_count = %s
            WHERE user_id = %s;
        """
        cursor.execute(sql, (window_at, count, user_id))
    finally:
        if cursor is not None:
            cursor.close()

def reset_failures(conn, user_id):
    cursor = None
    try:
        cursor = conn.cursor()
        sql = """
            UPDATE user_mfa SET failure_window_at = NULL, failure_count = 0
            WHERE user_id = %s;
        """
        cursor.execute(sql, (user_id,))
    finally:
        if cursor is not None:
            cursor.close()

def set_mfa_secret(conn, user_id, encrypted, step):
    cursor = None
    try:
        cursor = conn.cursor()
        sql = """
            UPDATE user_mfa SET secret_encrypted = %s, last_step = %s,
                failure_window_at = NULL, failure_count = 0
            WHERE user_id = %s;
        """
        cursor.execute(sql, (encrypted, step, user_id))
    finally:
        if cursor is not None:
            cursor.close()

def update_last_step(conn, user_id, step):
    cursor = None
    try:
        cursor = conn.cursor()
        sql = "UPDATE user_mfa SET last_step = %s WHERE user_id = %s;"
        cursor.execute(sql, (step, user_id))
    finally:
        if cursor is not None:
            cursor.close()

def find_challenge_user(conn, token_hash):
    cursor = None
    try:
        cursor = conn.cursor()
        sql = "SELECT user_id FROM mfa_challenges WHERE token_hash = %s;"
        cursor.execute(sql, (token_hash,))
        return cursor.fetchone()
    finally:
        if cursor is not None:
            cursor.close()

def get_challenge(conn, user_id, token_hash):
    cursor = None
    try:
        cursor = conn.cursor()
        sql = """
            SELECT * FROM mfa_challenges
            WHERE user_id = %s AND token_hash = %s FOR UPDATE;
        """
        cursor.execute(sql, (user_id, token_hash))
        return cursor.fetchone()
    finally:
        if cursor is not None:
            cursor.close()

def delete_challenge(conn, user_id, kind):
    cursor = None
    try:
        cursor = conn.cursor()
        sql = "DELETE FROM mfa_challenges WHERE user_id = %s AND kind = %s;"
        cursor.execute(sql, (user_id, kind))
    finally:
        if cursor is not None:
            cursor.close()

def put_challenge(conn, user_id, kind, token_hash, version, encrypted, expires_at, family_id=None):
    delete_challenge(conn, user_id, kind)
    cursor = None
    try:
        cursor = conn.cursor()
        sql = """
            INSERT INTO mfa_challenges
                (user_id, kind, token_hash, auth_version, family_id,
                 pending_secret_encrypted, expires_at)
            VALUES (%s, %s, %s, %s, %s, %s, %s);
        """
        cursor.execute(sql, (user_id, kind, token_hash, version, family_id, encrypted, expires_at))
    finally:
        if cursor is not None:
            cursor.close()

def consume_recovery(conn, user_id, code_hash):
    cursor = None
    try:
        cursor = conn.cursor()
        sql = "DELETE FROM mfa_recovery_codes WHERE user_id = %s AND code_hash = %s;"
        cursor.execute(sql, (user_id, code_hash))
        return cursor.rowcount == 1
    finally:
        if cursor is not None:
            cursor.close()

def replace_recovery_codes(conn, user_id, hashes):
    cursor = None
    try:
        cursor = conn.cursor()
        delete_sql = "DELETE FROM mfa_recovery_codes WHERE user_id = %s;"
        cursor.execute(delete_sql, (user_id,))
        insert_sql = "INSERT INTO mfa_recovery_codes (user_id, code_hash) VALUES (%s, %s);"
        if hashes:
            cursor.executemany(insert_sql, [(user_id, value) for value in hashes])
    finally:
        if cursor is not None:
            cursor.close()

def count_recovery_codes(conn, user_id):
    cursor = None
    try:
        cursor = conn.cursor()
        sql = "SELECT COUNT(*) AS total FROM mfa_recovery_codes WHERE user_id = %s;"
        cursor.execute(sql, (user_id,))
        return cursor.fetchone()["total"]
    finally:
        if cursor is not None:
            cursor.close()

def delete_auth_sessions(conn, user_id):
    cursor = None
    try:
        cursor = conn.cursor()
        sql = "DELETE FROM refresh_tokens WHERE user_id = %s;"
        cursor.execute(sql, (user_id,))
    finally:
        if cursor is not None:
            cursor.close()

def invalidate_authentication(conn, user_id):
    # Caller must hold the users row lock. Keep the row even when MFA is disabled.
    cursor = None
    try:
        cursor = conn.cursor()
        update_sql = "UPDATE users SET auth_version = auth_version + 1 WHERE user_id = %s;"
        cursor.execute(update_sql, (user_id,))
        delete_sql = "DELETE FROM mfa_challenges WHERE user_id = %s;"
        cursor.execute(delete_sql, (user_id,))
    finally:
        if cursor is not None:
            cursor.close()
    delete_auth_sessions(conn, user_id)

def find_refresh_user(conn, token_hash):
    cursor = None
    try:
        cursor = conn.cursor()
        sql = "SELECT user_id FROM refresh_tokens WHERE token_hash = %s;"
        cursor.execute(sql, (token_hash,))
        return cursor.fetchone()
    finally:
        if cursor is not None:
            cursor.close()

def get_refresh_cookie_context(conn, token_hash):
    cursor = None
    try:
        cursor = conn.cursor()
        sql = "SELECT user_id, family_id FROM refresh_tokens WHERE token_hash = %s;"
        cursor.execute(sql, (token_hash,))
        return cursor.fetchone()
    finally:
        if cursor is not None:
            cursor.close()

def validate_auth_schema(conn):
    # Validate names without reading user secrets or changing the schema.
    cursor = None
    try:
        cursor = conn.cursor()
        sql = """
            SELECT u.auth_version, r.auth_version, r.mfa_verified,
                m.secret_encrypted, m.last_step, m.failure_count, m.failure_window_at,
                c.kind, c.token_hash, c.auth_version, c.family_id,
                c.pending_secret_encrypted, c.expires_at, b.code_hash
            FROM users AS u
            LEFT JOIN refresh_tokens AS r ON r.user_id = u.user_id
            LEFT JOIN user_mfa AS m ON m.user_id = u.user_id
            LEFT JOIN mfa_challenges AS c ON c.user_id = u.user_id
            LEFT JOIN mfa_recovery_codes AS b ON b.user_id = u.user_id
            LIMIT 0;
        """
        cursor.execute(sql)
    finally:
        if cursor is not None:
            cursor.close()