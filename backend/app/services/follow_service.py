from app.repositories.user_repository import transaction

from app.repositories.follow_repository import (
    lock_follow_users,
    repository_is_following,
    repository_insert_follow,
    repository_delete_follow,
    repository_get_following_list,
)

def service_follow(user_id, following_id, following=None):
    with transaction() as conn:
        existing = lock_follow_users(
            conn,
            [user_id, following_id],
        )

        # 삭제된 계정의 남아 있는 액세스 토큰도 거절한다.
        if user_id not in existing:
            return {
                "flag": False,
                "error_code": "USER_NOT_FOUND",
            }

        if user_id == following_id:
            if following is None:
                return {
                    "flag": True,
                    "following": False,
                    "can_follow": False,
                }

            return {
                "flag": False,
                "error_code": "SELF_FOLLOW",
            }

        if following_id not in existing:
            # 이미 탈퇴한 사용자의 관계 해제는 완료된 상태로 취급한다.
            if following is False:
                return {
                    "flag": True,
                    "following": False,
                    "can_follow": False,
                }

            return {
                "flag": False,
                "error_code": "TARGET_NOT_FOUND",
            }

        current = repository_is_following(
            conn,
            user_id,
            following_id,
        )

        if following is True:
            if not current:
                repository_insert_follow(
                    conn,
                    user_id,
                    following_id,
                )

            current = True

        elif following is False:
            repository_delete_follow(
                conn,
                user_id,
                following_id,
            )

            current = False

    return {
        "flag": True,
        "following": current,
        "can_follow": True,
    }

def service_get_following_list(user_id, page):
    with transaction() as conn:
        existing = lock_follow_users(conn, [user_id])

        if user_id not in existing:
            return {
                "flag": False,
                "error_code": "USER_NOT_FOUND",
            }

        rows = repository_get_following_list(
            conn,
            user_id,
            page,
        )

    if not rows:
        raise RuntimeError(
            "フォロー一覧の会員情報を確認できませんでした。"
        )

    return {
        "flag": True,
        "users": [
            {
                "user_id": row["user_id"],
                "user_name": row["user_name"],
                "followed_at": row["followed_at"],
            }
            for row in rows
            if row["user_id"] is not None
        ],
        "total": rows[0]["total"],
        "page": page,
        "page_size": 5,
    }