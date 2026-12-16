from fastapi import (
    APIRouter,
    Header,
    HTTPException,
    Path,
    Query,
    Response,
)

from app.services.auth_service import service_verify
from app.services.follow_service import (
    service_follow,
    service_get_following_list,
)

router = APIRouter()

def get_follow_user_id(authorization):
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

    return result["user_id"]

def check_follow_result(result):
    if result["flag"]:
        return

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

    errors = {
        "TARGET_NOT_FOUND": (
            404,
            "ユーザーが見つかりません。",
        ),
        "SELF_FOLLOW": (
            400,
            "自分自身をフォローすることはできません。",
        ),
    }

    status_code, message = errors.get(
        error_code,
        (500, "フォローの処理に失敗しました。"),
    )

    raise HTTPException(
        status_code=status_code,
        detail=message,
        headers={"Cache-Control": "no-store"},
    )

@router.get("")
def router_get_following_list(
    response: Response,
    page: int = Query(default=1, ge=1, le=1_000_000),
    authorization: str | None = Header(default=None),
):
    user_id = get_follow_user_id(authorization)

    result = service_get_following_list(user_id, page)
    check_follow_result(result)

    response.headers["Cache-Control"] = "no-store"

    return {
        "users": result["users"],
        "total": result["total"],
        "page": result["page"],
        "page_size": result["page_size"],
    }

@router.get("/{following_id}")
def router_get_follow(
    response: Response,
    following_id: int = Path(ge=1, le=2_147_483_647),
    authorization: str | None = Header(default=None),
):
    user_id = get_follow_user_id(authorization)

    result = service_follow(user_id, following_id)
    check_follow_result(result)

    response.headers["Cache-Control"] = "no-store"

    return {
        "following": result["following"],
        "can_follow": result["can_follow"],
    }

@router.put("/{following_id}", status_code=204)
def router_create_follow(
    following_id: int = Path(ge=1, le=2_147_483_647),
    authorization: str | None = Header(default=None),
):
    user_id = get_follow_user_id(authorization)

    result = service_follow(
        user_id,
        following_id,
        following=True,
    )
    check_follow_result(result)

    return Response(
        status_code=204,
        headers={"Cache-Control": "no-store"},
    )

@router.delete("/{following_id}", status_code=204)
def router_delete_follow(
    following_id: int = Path(ge=1, le=2_147_483_647),
    authorization: str | None = Header(default=None),
):
    user_id = get_follow_user_id(authorization)

    result = service_follow(
        user_id,
        following_id,
        following=False,
    )
    check_follow_result(result)

    return Response(
        status_code=204,
        headers={"Cache-Control": "no-store"},
    )