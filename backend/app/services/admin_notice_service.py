from types import SimpleNamespace

from pymysql.err import OperationalError

from app.repositories.admin_repository import (
    transaction,
    lock_authorities,
    lock_role_users,
)
from app.repositories.admin_notice_repository import (
    update_notice_status,
    update_notice_owner,
)
from app.repositories.post_repository import (
    save_post,
    get_post_for_change,
    get_post_tag_names,
    update_post_content,
    save_tag,
    connect_post_tag,
    delete_post_tag_links,
    delete_post_record,
)
from app.repositories.admin_activity_repository import insert_admin_activity

def validate_notice_content(data):
    if not data.title.strip() or not data.content.strip():
        return False

    # MySQL TEXTの最大サイズに合わせる
    if len(data.content.encode("utf-8")) > 65_535:
        return False

    return all(len(tag.strip()) <= 10 for tag in data.tags)


def save_notice_tags(conn, post_id, tags):
    tag_ids = set()

    for value in tags:
        tag = value.strip()

        if tag:
            # 既存タグでもLAST_INSERT_IDでIDを取得できる
            tag_ids.add(save_tag(conn, tag))

    delete_post_tag_links(conn, post_id)

    for tag_id in tag_ids:
        connect_post_tag(conn, post_id, tag_id)


def service_admin_notice_action(
    actor_id,
    action,
    post_id=None,
    data=None,
):
    allowed_actions = {
        "create",
        "editor",
        "update",
        "delete",
        "status",
        "owner",
    }

    if action not in allowed_actions:
        raise ValueError("未対応の管理操作です。")

    if action in {"create", "update"}:
        if not validate_notice_content(data):
            return {
                "flag": False,
                "error_code": "INVALID_NOTICE",
            }

    try:
        with transaction() as conn:
            authorities = lock_authorities(conn)

            roles = {
                row["authority_name"]: row["authority_id"]
                for row in authorities
            }

            if set(roles) != {"ADMIN", "USER"}:
                raise RuntimeError("権限の設定が正しくありません。")

            target_user_id = (
                data.user_id if action == "owner" else actor_id
            )

            users = lock_role_users(
                conn,
                actor_id,
                target_user_id,
            )
            users = {
                row["user_id"]: row
                for row in users
            }

            actor = users.get(actor_id)

            if actor is None:
                return {
                    "flag": False,
                    "error_code": "ACTOR_NOT_FOUND",
                }

            if actor["authority_id"] != roles["ADMIN"]:
                return {
                    "flag": False,
                    "error_code": "ADMIN_REQUIRED",
                }

            if action == "create":
                notice = SimpleNamespace(
                    title=data.title.strip(),
                    content=data.content,
                    is_notice=True,
                )

                created_post_id = save_post(conn, notice, actor_id)
                save_notice_tags(conn, created_post_id, data.tags)

                insert_admin_activity(
                    conn,
                    actor_id,
                    "NOTICE_CREATED",
                    "post",
                    created_post_id,
                )

                result = {
                    "flag": True,
                    "post_id": created_post_id,
                }

            else:
                post = get_post_for_change(conn, post_id)

                if post is None:
                    return {
                        "flag": False,
                        "error_code": "POST_NOT_FOUND",
                    }

                if action == "status":
                    if post["is_notice"] != data.expected_is_notice:
                        return {
                            "flag": False,
                            "error_code": "NOTICE_STATE_CHANGED",
                        }

                    if post["is_notice"] != int(data.is_notice):
                        update_notice_status(
                            conn,
                            post_id,
                            data.is_notice,
                        )

                        insert_admin_activity(
                            conn,
                            actor_id,
                            "NOTICE_STATUS_CHANGED",
                            "post",
                            post_id,
                            {
                                "before": post["is_notice"],
                                "after": int(data.is_notice),
                            },
                        )

                else:
                    # 内容編集・削除・引き継ぎは現在の公示だけを対象にする
                    if post["is_notice"] != 1:
                        return {
                            "flag": False,
                            "error_code": "NOT_A_NOTICE",
                        }

                    if action == "editor":
                        result = {
                            "flag": True,
                            "post": {
                                "post_id": post["post_id"],
                                "title": post["title"],
                                "content": post["content"],
                                "tags": get_post_tag_names(
                                    conn,
                                    post_id,
                                ),
                            },
                        }

                    elif action == "update":
                        update_post_content(
                            conn,
                            post_id,
                            data.title.strip(),
                            data.content,
                        )
                        save_notice_tags(conn, post_id, data.tags)

                        insert_admin_activity(
                            conn,
                            actor_id,
                            "NOTICE_UPDATED",
                            "post",
                            post_id,
                            {
                                "fields": ["title", "content", "tags"],
                            },
                        )

                    elif action == "delete":
                        delete_post_record(conn, post_id)

                        insert_admin_activity(
                            conn,
                            actor_id,
                            "NOTICE_DELETED",
                            "post",
                            post_id,
                            {
                                "owner_user_id": post["user_id"],
                            },
                        )

                    elif action == "owner":
                        target = users.get(data.user_id)

                        if target is None:
                            return {
                                "flag": False,
                                "error_code": "USER_NOT_FOUND",
                            }

                        if target["authority_id"] != roles["ADMIN"]:
                            return {
                                "flag": False,
                                "error_code": "OWNER_NOT_ADMIN",
                            }

                        if post["user_id"] != data.expected_user_id:
                            return {
                                "flag": False,
                                "error_code": "NOTICE_OWNER_CHANGED",
                            }

                        if post["user_id"] != data.user_id:
                            update_notice_owner(
                                conn,
                                post_id,
                                data.user_id,
                            )

                            insert_admin_activity(
                                conn,
                                actor_id,
                                "NOTICE_OWNER_CHANGED",
                                "post",
                                post_id,
                                {
                                    "before_user_id": post["user_id"],
                                    "after_user_id": data.user_id,
                                },
                            )

                if action != "editor":
                    result = {
                        "flag": True,
                        "post_id": post_id,
                    }

    except OperationalError as exc:
        if exc.args and exc.args[0] in (1205, 1213):
            return {
                "flag": False,
                "error_code": "RETRY_REQUIRED",
            }

        raise

    return result