from app.repositories.mfa_repository import invalidate_authentication, get_auth_context
from datetime import date
from pymysql.err import IntegrityError

from app.core.check_form import check_form_email
from app.core.hashed_pw_verify import hash_password, verify_password
from app.repositories.user_repository import (
    repository_signup
    ,repository_get_profile
    ,repository_update_profile
    ,transaction
    ,get_withdrawal_user
    ,get_withdrawal_posts
    ,delete_user_posts
    ,delete_user_account
    ,get_password_change_user
    ,update_user_password
    ,repository_get_public_profile
    )

def service_signup(data):
    email = data.email.strip()

    if not email or not check_form_email(email):
        return {
            "error_code" : "E016" # E016入力形式が不正
            ,"flag" : False
        }

    if data.gender not in ("",1,2):
        return {
            "error_code" : "E016" # E016入力形式が不正
            ,"flag" : False
        }

    gender = int(data.gender) if data.gender else None

    try:
        birthday = date.fromisoformat(data.birthday) if data.birthday else None
    except ValueError:
        return {
            "error_code" : "E016" # E016入力形式が不正
            ,"flag" : False
        }
    
    user_info = {
        "login_id" : data.login_id,
        "hashed_password" : hash_password(data.password),
        "user_name" : data.user_name,
        "email" : email,
        "gender" : gender,
        "introduction" : data.introduction,
        "birthday" : birthday
    }

    try:
        repository_signup(user_info)
    except IntegrityError as exc:
        if exc.args[0] == 1062:
            return {
                "error_code" : "E014" # ID又はパスワードが重複される
                ,"flag" : False
            }
        raise

    return {
        "flag" : True
    }

# MyPage
def service_get_profile(user_id):
    return repository_get_profile(user_id)

def service_update_profile(data, user_id):
    user_name = data.user_name.strip()
    email = data.email.strip()

    if not user_name or not email or not check_form_email(email):
        return {
            "error_code": "E016",
            "flag": False,
        }

    try:
        birthday = (
            date.fromisoformat(data.birthday)
            if data.birthday
            else None
        )
    except ValueError:
        return {
            "error_code": "E016",
            "flag": False,
        }

    # MySQL DATEの範囲に合わせる
    if birthday is not None and birthday.year < 1000:
        return {
            "error_code": "E016",
            "flag": False,
        }

    user_info = {
        "user_name": user_name,
        "email": email,
        "gender": int(data.gender) if data.gender else None,
        "birthday": birthday,
        "introduction": data.introduction or None,
        "introduction_public": data.introduction_public
    }

    try:
        profile = repository_update_profile(user_id, user_info)
    except IntegrityError as exc:
        if exc.args and exc.args[0] == 1062:
            return {
                "error_code": "EMAIL_DUPLICATE",
                "flag": False,
            }

        raise

    if profile is None:
        return {
            "error_code": "USER_NOT_FOUND",
            "flag": False,
        }

    return {
        "profile": profile,
        "flag": True,
    }

def get_withdrawal_restriction(user, posts):
    if user["authority_name"] == "ADMIN":
        return (
            "ADMIN_WITHDRAW_FORBIDDEN",
            "管理者は退会できません。運営を引き継ぎ、"
            "一般会員に変更してから手続きしてください。",
        )

    if user["authority_name"] != "USER":
        return (
            "WITHDRAW_FORBIDDEN",
            "このアカウントでは退会手続きを行えません。",
        )

    if any(post["is_notice"] != 0 for post in posts):
        return (
            "NOTICE_EXISTS",
            "自分のお知らせが残っています。"
            "管理者に引き継ぎまたは削除を依頼してください。",
        )

    return None

def service_get_withdrawal(user_id):
    with transaction() as conn:
        user = get_withdrawal_user(conn, user_id)

        if user is None:
            return {
                "error_code": "USER_NOT_FOUND",
                "flag": False,
            }

        posts = get_withdrawal_posts(conn, user_id)
        restriction = get_withdrawal_restriction(user, posts)

        return {
            "flag": True,
            "result": {
                "login_id": user["login_id"],
                "user_name": user["user_name"],
                "post_count": len(posts),
                "can_withdraw": restriction is None,
                "reason": restriction[1] if restriction else "",
            },
        }

def service_withdraw(data, user_id, auth_context):
    if not data.confirmed:
        return {
            "error_code": "CONFIRM_REQUIRED",
            "flag": False,
        }

    with transaction() as conn:
        user = get_withdrawal_user(conn, user_id)

        if user is None:
            return {
                "error_code": "USER_NOT_FOUND",
                "flag": False,
            }

        current = get_auth_context(conn, user_id, auth_context["sid"])
        if (current is None or not current["session_active"]
                or current["auth_version"] != auth_context["auth_version"]
                or bool(current["mfa_enabled"]) != auth_context["mfa_verified"]):
            return {"flag": False, "error_code": "SESSION_INVALID"}

        if not verify_password(
            user["hashed_password"],
            data.password,
        ):
            return {
                "error_code": "PASSWORD_MISMATCH",
                "flag": False,
            }

        posts = get_withdrawal_posts(conn, user_id)
        restriction = get_withdrawal_restriction(user, posts)

        if restriction is not None:
            return {
                "error_code": restriction[0],
                "flag": False,
            }

        if len(posts) != data.expected_post_count:
            return {
                "error_code": "POST_COUNT_CHANGED",
                "flag": False,
            }

        # post_tagsはpost削除に伴い自動削除される
        delete_user_posts(conn, user_id)

        # refresh_tokensはusers削除に伴い自動削除される
        delete_user_account(conn, user_id)

    # コミットが成功してから成功を返す
    return {
        "flag": True,
    }

def service_change_password(data, user_id, auth_context):
    with transaction() as conn:
        user = get_password_change_user(conn, user_id)

        if user is None:
            return {
                "flag": False,
                "error_code": "USER_NOT_FOUND",
            }

        current = get_auth_context(conn, user_id, auth_context["sid"])
        if (current is None or not current["session_active"]
                or current["auth_version"] != auth_context["auth_version"]
                or bool(current["mfa_enabled"]) != auth_context["mfa_verified"]):
            return {"flag": False, "error_code": "SESSION_INVALID"}

        if not verify_password(
            user["hashed_password"],
            data.current_password,
        ):
            return {
                "flag": False,
                "error_code": "PASSWORD_MISMATCH",
            }

        if data.current_password == data.new_password:
            return {
                "flag": False,
                "error_code": "PASSWORD_UNCHANGED",
            }

        hashed_password = hash_password(data.new_password)

        update_user_password(
            conn,
            user_id,
            hashed_password,
        )
        invalidate_authentication(conn, user_id)

    # コミット成功後に成功を返す。
    return {
        "flag": True,
    }

def service_get_public_profile(user_id, page):
    rows = repository_get_public_profile(user_id, page)

    if not rows:
        return None

    profile = rows[0]
    posts = {}

    for row in rows:
        post_id = row["post_id"]

        if post_id is None:
            continue

        if post_id not in posts:
            posts[post_id] = {
                "post_id": post_id,
                "title": row["title"],
                "views": row["views"],
                "created_at": row["created_at"],
                "tags": [],
            }

        if row["tag_id"] is not None:
            posts[post_id]["tags"].append({
                "tag_id": row["tag_id"],
                "tag_name": row["tag_name"],
            })

    return {
        "profile": {
            "user_id": profile["user_id"],
            "user_name": profile["user_name"],
            "introduction": profile["introduction"],
        },
        "posts": list(posts.values()),
        "total": profile["total"],
        "page": page,
        "page_size": 5,
    }