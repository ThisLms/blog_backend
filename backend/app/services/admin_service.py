from app.repositories.mfa_repository import invalidate_authentication
from pymysql.err import OperationalError

from app.repositories.user_repository import repository_get_profile
from app.repositories.admin_repository import (
    transaction,
    get_admin_users,
    get_admin_user,
    lock_authorities,
    lock_role_users,
    lock_admin_users,
    update_user_authority,
)

from app.repositories.admin_activity_repository import insert_admin_activity


def service_get_admin(user_id):
    profile = repository_get_profile(user_id)

    if profile is None:
        return {
            "error_code": "ACTOR_NOT_FOUND",
            "flag": False,
        }

    if profile["authority_name"] != "ADMIN":
        return {
            "error_code": "ADMIN_REQUIRED",
            "flag": False,
        }

    return {
        "flag": True,
        "admin": {
            "user_id": user_id,
            "user_name": profile["user_name"],
            "authority_name": profile["authority_name"],
        },
    }


def service_get_admin_users(page, q):
    q = q.strip() if q else None
    q = q or None

    with transaction() as conn:
        return get_admin_users(conn, page, q)


def service_get_admin_user(user_id, actor_id):
    with transaction() as conn:
        user = get_admin_user(conn, user_id)

    if user is None:
        return {
            "flag": False,
            "error_code": "USER_NOT_FOUND",
        }

    user["is_self"] = user_id == actor_id

    return {
        "flag": True,
        "user": user,
    }


def service_change_user_authority(data, actor_id, target_id):
    try:
        with transaction() as conn:
            authorities = lock_authorities(conn)

            roles = {
                row["authority_name"]: row["authority_id"]
                for row in authorities
            }

            if set(roles) != {"ADMIN", "USER"}:
                raise RuntimeError("権限の設定が正しくありません。")

            users = lock_role_users(conn, actor_id, target_id)
            users = {
                row["user_id"]: row
                for row in users
            }

            actor = users.get(actor_id)
            target = users.get(target_id)

            # API入口の検証後に権限が変更された場合も拒否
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

            if target is None:
                return {
                    "flag": False,
                    "error_code": "USER_NOT_FOUND",
                }

            if actor_id == target_id:
                return {
                    "flag": False,
                    "error_code": "SELF_CHANGE_FORBIDDEN",
                }

            if (
                target["authority_id"]
                != roles[data.expected_authority_name]
            ):
                return {
                    "flag": False,
                    "error_code": "AUTHORITY_CHANGED",
                }

            new_id = roles[data.authority_name]

            if target["authority_id"] != new_id:
                if target["authority_id"] == roles["ADMIN"]:
                    admins = lock_admin_users(conn, roles["ADMIN"])

                    if len(admins) <= 1:
                        return {
                            "flag": False,
                            "error_code": "LAST_ADMIN",
                        }

                update_user_authority(conn, target_id, new_id)
                invalidate_authentication(conn, target_id)

                insert_admin_activity(
                    conn,
                    actor_id,
                    "USER_AUTHORITY_CHANGED",
                    "user",
                    target_id,
                    {
                        "before": data.expected_authority_name,
                        "after": data.authority_name,
                    },
                )

    except OperationalError as exc:
        # デッドロック・ロック待ちタイムアウトはロールバック後に通知
        if exc.args and exc.args[0] in (1205, 1213):
            return {
                "flag": False,
                "error_code": "RETRY_REQUIRED",
            }

        raise

    return {
        "flag": True,
        "user_id": target_id,
        "authority_name": data.authority_name,
    }