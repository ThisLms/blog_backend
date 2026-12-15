import logging
from contextlib import contextmanager

from app.db.connection import get_connect

logger = logging.getLogger(__name__)

# 트렌젝션 관리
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

# 게시글 등록 트렌젝션 #########

# 1. 댓글 저장
def save_post(conn, data, user_id):
    cursor = None

    try:
        cursor = conn.cursor()

        sql = """
            INSERT INTO post (
                user_id,
                title,
                content,
                is_notice
            )
            VALUES (%s, %s, %s, %s);
        """

        cursor.execute(sql, (
            user_id,
            data.title,
            data.content,
            int(data.is_notice),
        ))

        return cursor.lastrowid

    except Exception:
        logger.exception("投稿ができませんでした。")
        raise

    finally:
        if cursor is not None:
            cursor.close()

# 2. 태그 저장

## 2_1 태그 검색
def search_tag(conn,tag):
    cursor = None

    try:
        cursor = conn.cursor()

        sql = """
            SELECT
                tag_id,
                tag_name
            FROM
                tags
            WHERE
                tag_name = %s;
        """

        cursor.execute(sql,(tag,))

        return cursor.fetchone()
    except Exception:
        logger.exception("タグ検索ができませんでした。")
        raise
    finally:
        if cursor is not None:
            cursor.close()

## 태그가 존재하지 않는 경우에는 태그 추가
def save_tag(conn,tag):
    cursor = None

    try:
        cursor = conn.cursor()

        sql = """
            INSERT INTO tags (
                tag_name
                ) 
            VALUE 
                (
                %s
                )
            ON DUPLICATE KEY UPDATE tag_id = LAST_INSERT_ID(tag_id);
        """

        cursor.execute(sql,(tag,))

        # 등록 후 태그 아이디 반환
        return cursor.lastrowid
    except Exception:
        logger.exception("タグ登録ができませんでした。")
        raise
    finally:
        if cursor is not None:
            cursor.close()

# 게시글과 태그를 연결
def connect_post_tag(conn,post_id,tag):
    cursor = None
    
    try:
        cursor = conn.cursor()

        sql = """
            INSERT INTO post_tags 
                (
                post_id,
                tag_id
                )
            VALUES
                (
                %s,
                %s
                );
        """

        cursor.execute(sql,(
            post_id
            ,tag
        ))
    except Exception:
        logger.exception("登録ができませんでした。")
        raise
    finally:
        if cursor is not None:
            cursor.close()
#############################

def get_post_author(conn, user_id):
    cursor = None

    try:
        cursor = conn.cursor()

        sql = """
            SELECT
                u.user_id,
                a.authority_name
            FROM users AS u
            INNER JOIN authority AS a
                ON a.authority_id = u.authority_id
            WHERE u.user_id = %s
            FOR UPDATE;
        """

        cursor.execute(sql, (user_id,))
        return cursor.fetchone()

    except Exception:
        logger.exception("投稿者の権限確認に失敗しました。")
        raise

    finally:
        if cursor is not None:
            cursor.close()

def get_post_list(
    page=1,
    page_size=5,
    tag=None,
    is_notice=0,
    user_id=None,
    search_type="keyword",
    q=None,
    sort="latest",
):
    sort_orders = {
        "latest": "p.created_at DESC, p.post_id DESC",
        "oldest": "p.created_at ASC, p.post_id ASC",
        "views": (
            "COALESCE(p.views, 0) DESC, "
            "p.created_at DESC, "
            "p.post_id DESC"
        ),
    }

    if sort not in sort_orders:
        raise ValueError("未対応の並び順です。")

    order_by = sort_orders[sort]

    conn = None
    cursor = None

    offset = (page - 1) * page_size
    conditions = "1 = 1"
    parameters = []

    if is_notice is not None:
        conditions += " AND p.is_notice = %s"
        parameters.append(is_notice)

    if user_id is not None:
        conditions += " AND p.user_id = %s"
        parameters.append(user_id)

    if tag is not None:
        conditions += """
            AND EXISTS (
                SELECT 1
                FROM post_tags AS filter_pt
                INNER JOIN tags AS filter_t
                    ON filter_t.tag_id = filter_pt.tag_id
                WHERE filter_pt.post_id = p.post_id
                  AND filter_t.tag_name = %s
            )
        """
        parameters.append(tag)

    if q is not None:
        # LIKE의 특수문자도 검색어 자체로 취급
        escaped_q = (
            q.replace("!", "!!")
             .replace("%", "!%")
             .replace("_", "!_")
        )
        pattern = f"%{escaped_q}%"

        if search_type == "title":
            conditions += """
                AND p.title LIKE %s ESCAPE '!'
            """
            parameters.append(pattern)

        elif search_type == "author":
            conditions += """
                AND EXISTS (
                    SELECT 1
                    FROM users AS search_u
                    WHERE search_u.user_id = p.user_id
                      AND search_u.user_name LIKE %s ESCAPE '!'
                )
            """
            parameters.append(pattern)

        elif search_type == "keyword":
            conditions += """
                AND (
                    p.title LIKE %s ESCAPE '!'
                    OR p.content LIKE %s ESCAPE '!'
                    OR EXISTS (
                        SELECT 1
                        FROM post_tags AS search_pt
                        INNER JOIN tags AS search_t
                            ON search_t.tag_id = search_pt.tag_id
                        WHERE search_pt.post_id = p.post_id
                          AND search_t.tag_name LIKE %s ESCAPE '!'
                    )
                )
            """
            parameters.extend((pattern, pattern, pattern))

        else:
            raise ValueError("未対応の検索種別です。")

    try:
        conn = get_connect()
        cursor = conn.cursor()

        isolation_sql = """
            SET TRANSACTION ISOLATION LEVEL REPEATABLE READ;
        """
        cursor.execute(isolation_sql)
        conn.begin()

        count_sql = f"""
            SELECT COUNT(*) AS total
            FROM post AS p
            WHERE {conditions};
        """

        cursor.execute(count_sql, tuple(parameters))
        total = cursor.fetchone()["total"]

        list_sql = f"""
            SELECT
                p.user_id,
                p.post_id,
                u.user_name,
                p.title,
                COALESCE(p.views, 0) AS views,
                p.is_notice,
                DATE(p.created_at) AS created_at,
                t.tag_id,
                t.tag_name
            FROM (
                SELECT
                    p.post_id,
                    p.user_id,
                    p.title,
                    p.views,
                    p.is_notice,
                    p.created_at
                FROM post AS p
                WHERE {conditions}
                ORDER BY {order_by}
                LIMIT %s OFFSET %s
            ) AS p
            INNER JOIN users AS u
                ON u.user_id = p.user_id
            LEFT JOIN post_tags AS pt
                ON pt.post_id = p.post_id
            LEFT JOIN tags AS t
                ON t.tag_id = pt.tag_id
            ORDER BY
                {order_by},
                t.tag_id;
        """

        cursor.execute(
            list_sql,
            (*parameters, page_size, offset),
        )
        rows = cursor.fetchall()

        conn.commit()

        return {
            "rows": rows,
            "total": total,
        }

    except Exception:
        if conn is not None:
            conn.rollback()

        logger.exception("投稿一覧の取り出しに失敗しました。")
        raise

    finally:
        if cursor is not None:
            cursor.close()

        if conn is not None:
            conn.close()

def get_post_detail(post_id):
    with transaction() as conn:
        cursor = None

        try:
            cursor = conn.cursor()

            # 조회수 증가 시 게시글 수정 시각은 유지
            update_sql = """
                UPDATE post
                SET
                    views = COALESCE(views, 0) + 1,
                    updated_at = updated_at
                WHERE post_id = %s;
            """

            cursor.execute(update_sql, (post_id,))

            # 존재하지 않는 게시글
            if cursor.rowcount == 0:
                return []

            select_sql = """
                SELECT
                    p.post_id,
                    p.user_id,
                    u.user_name,
                    p.title,
                    p.content,
                    p.views,
                    p.is_notice,
                    p.created_at,
                    p.updated_at,
                    t.tag_id,
                    t.tag_name
                FROM post AS p
                INNER JOIN users AS u
                    ON u.user_id = p.user_id
                LEFT JOIN post_tags AS pt
                    ON pt.post_id = p.post_id
                LEFT JOIN tags AS t
                    ON t.tag_id = pt.tag_id
                WHERE p.post_id = %s
                ORDER BY t.tag_id;
            """

            cursor.execute(select_sql, (post_id,))
            rows = cursor.fetchall()

            if not rows:
                raise RuntimeError("投稿の詳細情報を取得できませんでした。")

            return rows

        except Exception:
            logger.exception("投稿詳細の取得に失敗しました。")
            raise

        finally:
            if cursor is not None:
                cursor.close()

def get_post_for_change(conn, post_id):
    cursor = None

    try:
        cursor = conn.cursor()

        sql = """
            SELECT
                post_id,
                user_id,
                title,
                content,
                is_notice
            FROM post
            WHERE post_id = %s
            FOR UPDATE;
        """

        cursor.execute(sql, (post_id,))
        return cursor.fetchone()

    finally:
        if cursor is not None:
            cursor.close()


def get_post_tag_names(conn, post_id):
    cursor = None

    try:
        cursor = conn.cursor()

        sql = """
            SELECT t.tag_name
            FROM post_tags AS pt
            INNER JOIN tags AS t
                ON t.tag_id = pt.tag_id
            WHERE pt.post_id = %s
            ORDER BY t.tag_id;
        """

        cursor.execute(sql,(post_id,))

        return [row["tag_name"] for row in cursor.fetchall()]

    finally:
        if cursor is not None:
            cursor.close()

def update_post_content(conn, post_id, title, content):
    cursor = None

    try:
        cursor = conn.cursor()

        sql = """
            UPDATE post
            SET
                title = %s,
                content = %s,
                updated_at = CURRENT_TIMESTAMP
            WHERE post_id = %s;
        """

        cursor.execute(sql,(title, content, post_id))

    finally:
        if cursor is not None:
            cursor.close()


def delete_post_tag_links(conn, post_id):
    cursor = None

    try:
        cursor = conn.cursor()

        sql = """
            DELETE FROM post_tags
            WHERE post_id = %s;
        """

        cursor.execute(sql, (post_id,))

    finally:
        if cursor is not None:
            cursor.close()


def delete_post_record(conn, post_id):
    cursor = None

    try:
        cursor = conn.cursor()

        # sql_comment = """
        #     DELETE FROM comment
        #     WHERE post_id = %s;
        # """

        sql_post_tags = """
            DELETE FROM post_tags
            WHERE post_id = %s;
        """

        sql_post = """
            DELETE FROM post
            WHERE post_id = %s;
        """

        # 現在のcommentテーブルはpost削除時のCASCADEがないため先に削除
        # cursor.execute(sql_comment, (post_id,))
        cursor.execute(sql_post_tags, (post_id,))
        cursor.execute(sql_post, (post_id,))
    except Exception:
        logger.exception("投稿の削除に失敗しました。")
        raise
    finally:
        if cursor is not None:
            cursor.close()