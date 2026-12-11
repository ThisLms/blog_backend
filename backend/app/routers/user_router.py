from fastapi import APIRouter,HTTPException,Header,Response,Query


from app.schemas.signup import SignupRequest
from app.schemas.user_edit import UserEditRequest
from app.services.user_service import service_signup,service_get_profile,service_update_profile
from app.services.auth_service import service_verify
from app.services.post_service import service_get_list

router = APIRouter()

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