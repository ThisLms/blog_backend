from app.routers.auth_router import clear_refresh_cookie_for_user
from fastapi import APIRouter,HTTPException,Header,Response,Query,Path,Cookie

from app.schemas.signup import SignupRequest
from app.schemas.user_edit import UserEditRequest
from app.schemas.user_password import UserPasswordRequest
from app.schemas.user_withdraw import UserWithdrawRequest
from app.services.auth_service import service_verify
from app.services.post_service import service_get_list
from app.services.user_service import (
    service_signup
    ,service_get_profile
    ,service_update_profile
    ,service_get_withdrawal
    ,service_withdraw
    ,service_change_password
    ,service_get_public_profile
    )

router = APIRouter()

def get_withdrawal_authentication(authorization):
    result = service_verify(authorization)

    if not result["flag"]:
        raise HTTPException(
            status_code=401,
            detail=result["status"],
            headers={
                "WWW-Authenticate": "Bearer",
                "Cache-Control": "no-store",
            },
        )

    return result

def check_withdrawal_result(result):
    if result["flag"]:
        return

    error_code = result["error_code"]

    if error_code in {"USER_NOT_FOUND", "SESSION_INVALID"}:
        raise HTTPException(
            status_code=401,
            detail="invalid",
            headers={
                "WWW-Authenticate": "Bearer",
                "Cache-Control": "no-store",
            },
        )

    errors = {
        "CONFIRM_REQUIRED": (
            422,
            "削除への同意を確認してください。",
        ),
        "PASSWORD_MISMATCH": (
            403,
            "現在のパスワードが一致しません。",
        ),
        "ADMIN_WITHDRAW_FORBIDDEN": (
            403,
            "管理者は退会できません。運営を引き継ぎ、"
            "一般会員に変更してから手続きしてください。",
        ),
        "WITHDRAW_FORBIDDEN": (
            403,
            "このアカウントでは退会手続きを行えません。",
        ),
        "NOTICE_EXISTS": (
            409,
            "自分のお知らせが残っています。"
            "管理者に引き継ぎまたは削除を依頼してください。",
        ),
        "POST_COUNT_CHANGED": (
            409,
            "投稿件数が変わりました。"
            "ページを再読み込みして削除対象を確認してください。",
        ),
    }

    status_code, message = errors.get(
        error_code,
        (500, "退会処理に失敗しました。"),
    )

    raise HTTPException(
        status_code=status_code,
        detail=message,
        headers={"Cache-Control": "no-store"},
    )

@router.get("/me")
def router_get_profile(
    response: Response,
    authorization: str | None = Header(default=None),
):
    auth_result = service_verify(authorization)

    if not auth_result["flag"]:
        raise HTTPException(
            status_code=401,
            detail=auth_result["status"],
            headers={
                "WWW-Authenticate": "Bearer",
                "Cache-Control": "no-store",
            },
        )

    profile = service_get_profile(auth_result["user_id"])

    if profile is None:
        raise HTTPException(
            status_code=401,
            detail="invalid",
            headers={
                "WWW-Authenticate": "Bearer",
                "Cache-Control": "no-store",
            },
        )

    response.headers["Cache-Control"] = "no-store"
    return profile

@router.get("/me/posts")
def router_get_my_posts(
    response: Response,
    page: int = Query(default=1, ge=1, le=1_000_000),
    authorization: str | None = Header(default=None),
):
    auth_result = service_verify(authorization)

    if not auth_result["flag"]:
        raise HTTPException(
            status_code=401,
            detail=auth_result["status"],
            headers={
                "WWW-Authenticate": "Bearer",
                "Cache-Control": "no-store",
            },
        )

    # 삭제된 계정의 남은 액세스 토큰도 거절
    if service_get_profile(auth_result["user_id"]) is None:
        raise HTTPException(
            status_code=401,
            detail="invalid",
            headers={"Cache-Control": "no-store"},
        )

    result = service_get_list(
        page=page,
        page_size=5,
        is_notice=None,
        user_id=auth_result["user_id"],
    )

    response.headers["Cache-Control"] = "no-store"

    return {
        "posts": result["result"],
        "total": result["total"],
    }

@router.patch("/me")
def router_update_profile(
    data: UserEditRequest,
    response: Response,
    authorization: str | None = Header(default=None),
):
    auth_result = service_verify(authorization)

    if not auth_result["flag"]:
        raise HTTPException(
            status_code=401,
            detail=auth_result["status"],
            headers={
                "WWW-Authenticate": "Bearer",
                "Cache-Control": "no-store",
            },
        )

    result = service_update_profile(
        data,
        auth_result["user_id"],
    )

    if not result["flag"]:
        error_code = result["error_code"]

        if error_code == "USER_NOT_FOUND":
            raise HTTPException(
                status_code=401,
                detail="invalid",
                headers={
                    "WWW-Authenticate": "Bearer",
                    "Cache-Control": "no-store",
                },
            )

        if error_code == "EMAIL_DUPLICATE":
            raise HTTPException(
                status_code=409,
                detail="このメールアドレスは既に使用されています。",
                headers={"Cache-Control": "no-store"},
            )

        if error_code == "E016":
            raise HTTPException(
                status_code=422,
                detail="入力内容を確認してください。",
                headers={"Cache-Control": "no-store"},
            )

        raise HTTPException(
            status_code=500,
            detail="会員情報の更新に失敗しました。",
            headers={"Cache-Control": "no-store"},
        )

    response.headers["Cache-Control"] = "no-store"
    return result["profile"]

@router.patch("/me/password", status_code=204)
def router_change_password(
    data: UserPasswordRequest,
    authorization: str | None = Header(default=None),
    refresh_token: str | None = Cookie(default=None, max_length=128),
):
    auth_result = service_verify(authorization)

    if not auth_result["flag"]:
        raise HTTPException(
            status_code=401,
            detail=auth_result["status"],
            headers={
                "WWW-Authenticate": "Bearer",
                "Cache-Control": "no-store",
            },
        )

    result = service_change_password(
        data,
        auth_result["user_id"],
        auth_context=auth_result,
    )

    if not result["flag"]:
        error_code = result["error_code"]

        if error_code in {"USER_NOT_FOUND", "SESSION_INVALID"}:
            raise HTTPException(
                status_code=401,
                detail="invalid",
                headers={
                    "WWW-Authenticate": "Bearer",
                    "Cache-Control": "no-store",
                },
            )

        errors = {
            "PASSWORD_MISMATCH": (
                403,
                "現在のパスワードが一致しません。",
            ),
            "PASSWORD_UNCHANGED": (
                409,
                "現在とは異なるパスワードを入力してください。",
            ),
        }

        status_code, message = errors.get(
            error_code,
            (500, "パスワードの変更に失敗しました。"),
        )

        raise HTTPException(
            status_code=status_code,
            detail=message,
            headers={"Cache-Control": "no-store"},
        )

    response = Response(status_code=204, headers={"Cache-Control": "no-store"})
    clear_refresh_cookie_for_user(response, refresh_token, auth_result["user_id"])
    return response

@router.get("/me/withdrawal")
def router_get_withdrawal(
    response: Response,
    authorization: str | None = Header(default=None),
):
    auth = get_withdrawal_authentication(authorization)
    user_id = auth["user_id"]

    result = service_get_withdrawal(user_id)
    check_withdrawal_result(result)

    response.headers["Cache-Control"] = "no-store"
    return result["result"]

@router.delete("/me", status_code=204)
def router_withdraw(
    data: UserWithdrawRequest,
    authorization: str | None = Header(default=None),
    refresh_token: str | None = Cookie(default=None, max_length=128),
):
    auth = get_withdrawal_authentication(authorization)
    user_id = auth["user_id"]

    result = service_withdraw(data, user_id, auth_context=auth)
    check_withdrawal_result(result)

    response = Response(status_code=204)
    response.headers["Cache-Control"] = "no-store"

    clear_refresh_cookie_for_user(response, refresh_token, user_id)

    return response

@router.get("/{user_id}")
def router_get_public_profile(
    response: Response,
    user_id: int = Path(ge=1, le=2_147_483_647),
    page: int = Query(default=1, ge=1, le=1_000_000),
):
    result = service_get_public_profile(user_id, page)

    if result is None:
        raise HTTPException(
            status_code=404,
            detail="ユーザーが見つかりません。",
            headers={"Cache-Control": "no-store"},
        )

    response.headers["Cache-Control"] = "no-store"

    return result

@router.post("/")
def router_join_member(data: SignupRequest):
    result = service_signup(data)

    if result["flag"]:
        return {
            "message" : "会員登録に成功しました"
        }

    if result["error_code"] == "E016":
        raise HTTPException (
            status_code=422
            ,detail="正しい値を入力してください。"
        )

    if result["error_code"] == 'E014':
        raise HTTPException (
            status_code=409
            ,detail="ログインIDまたはメールアドレスは既に使用されています。",
        )

    raise HTTPException (
        status_code=500
        ,detail="会員登録に失敗しました。"
    )