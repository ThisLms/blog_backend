from pymysql.err import OperationalError

from app.repositories.admin_repository import (
    transaction,
    lock_authorities,
    lock_role_users,
)
from app.repositories.post_repository import (
    get_post_for_change,
    delete_post_record,
)
from app.services.post_service import service_get_list
from app.repositories.admin_activity_repository import insert_admin_activity


def service_get_admin_post_list(page, kind, search_type, q):
    q = q.strip() if q else None
    q = q or None

    result = service_get_list(
        page=page,
        page_size=5,
        is_notice=1 if kind == "notice" else 0,
        search_type=search_type,
        q=q,
    )

    return {
        "posts": result["result"],
        "total": result["total"],
    }


def service_delete_admin_normal_post(actor_id, post_id):
    try:
        with transaction() as conn:
            # 権限変更処理と同じ順序でロックする
            authorities = lock_authorities(conn)

            roles = {
                row["authority_name"]: row["authority_id"]
                for row in authorities
            }

            if set(roles) != {"ADMIN", "USER"}:
                raise RuntimeError("権限の設定が正しくありません。")

            users = lock_role_users(conn, actor_id, actor_id)

            actor = next(
                (
                    row
                    for row in users
                    if row["user_id"] == actor_id
                ),
                None,
            )

            if actor is None:
                return {
                    "flag": False,
                    "error_code": "ACTOR_NOT_FOUND",
                }

            # API入口の確認後に降格された場合も拒否する
            if actor["authority_id"] != roles["ADMIN"]:
                return {
                    "flag": False,
                    "error_code": "ADMIN_REQUIRED",
                }

            post = get_post_for_change(conn, post_id)

            if post is None:
                return {
                    "flag": False,
                    "error_code": "POST_NOT_FOUND",
                }

            # 一覧表示後にお知らせへ変更された場合は削除しない
            if post["is_notice"] != 0:
                return {
                    "flag": False,
                    "error_code": "POST_TYPE_CHANGED",
                }

            delete_post_record(conn, post_id)

            insert_admin_activity(
                conn,
                actor_id,
                "POST_DELETED",
                "post",
                post_id,
                {
                    "owner_user_id": post["user_id"],
                },
            )

    except OperationalError as exc:
        if exc.args and exc.args[0] in (1205, 1213):
            return {
                "flag": False,
                "error_code": "RETRY_REQUIRED",
            }

        raise

    return {
        "flag": True,
    }