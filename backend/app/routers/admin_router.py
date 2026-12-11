from fastapi import (
    APIRouter,
    Header,
    HTTPException,
    Path,
    Query,
    Response,
)

from app.schemas.admin_user import AdminUserAuthorityRequest
from app.services.auth_service import service_verify
from app.services.admin_service import (
    service_get_admin,
    service_get_admin_users,
    service_get_admin_user,
    service_change_user_authority,
)


router = APIRouter()


def check_admin_result(result):
    if result["flag"]:
        return

    error_code = result["error_code"]

    if error_code == "ACTOR_NOT_FOUND":
        raise HTTPException(
            status_code=401,
            detail="invalid",
            headers={
                "Cache-Control": "no-store",
                "WWW-Authenticate": "Bearer",
            },
        )

    errors = {
        "ADMIN_REQUIRED": (
            403,
            "管理者のみ利用できます。",
        ),
        "USER_NOT_FOUND": (
            404,
            "会員が見つかりませんでした。",
        ),
        "SELF_CHANGE_FORBIDDEN": (
            409,
            "自分の権限は変更できません。",
        ),
        "AUTHORITY_CHANGED": (
            409,
            "権限が変更されています。会員情報を読み直してください。",
        ),
        "LAST_ADMIN": (
            409,
            "最後の管理者を一般会員に変更することはできません。",
        ),
        "RETRY_REQUIRED": (
            409,
            "ほかの処理と競合しました。情報を確認して再度操作してください。",
        ),
    }

    status_code, message = errors.get(
        error_code,
        (500, "会員管理の処理に失敗しました。"),
    )

    raise HTTPException(
        status_code=status_code,
        detail=message,
        headers={"Cache-Control": "no-store"},
    )


def get_authenticated_admin(authorization):
    auth_result = service_verify(authorization)

    if not auth_result["flag"]:
        raise HTTPException(
            status_code=401,
            detail=auth_result["status"],
            headers={
                "Cache-Control": "no-store",
                "WWW-Authenticate": "Bearer",
            },
        )

    result = service_get_admin(auth_result["user_id"])
    check_admin_result(result)

    return result["admin"]


@router.get("/me")
def router_get_admin(
    response: Response,
    authorization: str | None = Header(default=None),
):
    admin = get_authenticated_admin(authorization)

    response.headers["Cache-Control"] = "no-store"
    return admin


@router.get("/users")
def router_get_admin_users(
    response: Response,
    page: int = Query(default=1, ge=1, le=1_000_000),
    q: str | None = Query(default=None, max_length=50),
    authorization: str | None = Header(default=None),
):
    get_authenticated_admin(authorization)

    result = service_get_admin_users(page, q)

    response.headers["Cache-Control"] = "no-store"
    return result


@router.get("/users/{user_id}")
def router_get_admin_user(
    response: Response,
    user_id: int = Path(gt=0),
    authorization: str | None = Header(default=None),
):
    admin = get_authenticated_admin(authorization)

    result = service_get_admin_user(user_id, admin["user_id"])
    check_admin_result(result)

    response.headers["Cache-Control"] = "no-store"
    return result["user"]


@router.patch("/users/{user_id}/authority")
def router_change_user_authority(
    data: AdminUserAuthorityRequest,
    response: Response,
    user_id: int = Path(gt=0),
    authorization: str | None = Header(default=None),
):
    admin = get_authenticated_admin(authorization)

    result = service_change_user_authority(
        data,
        admin["user_id"],
        user_id,
    )
    check_admin_result(result)

    response.headers["Cache-Control"] = "no-store"

    return {
        "user_id": result["user_id"],
        "authority_name": result["authority_name"],
    }