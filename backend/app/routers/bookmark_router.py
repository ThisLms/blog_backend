from fastapi import (
    APIRouter,
    Header,
    HTTPException,
    Path,
    Query,
    Response,
)

from app.services.auth_service import service_verify
from app.services.bookmark_service import (
    service_bookmark,
    service_get_bookmarks,
)

router = APIRouter()


def get_bookmark_user_id(authorization):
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


def check_bookmark_result(result):
    if result["flag"]:
        return

    if result["error_code"] == "USER_NOT_FOUND":
        raise HTTPException(
            status_code=401,
            detail="invalid",
            headers={
                "WWW-Authenticate": "Bearer",
                "Cache-Control": "no-store",
            },
        )

    if result["error_code"] == "POST_NOT_FOUND":
        raise HTTPException(
            status_code=404,
            detail="投稿が見つかりませんでした。",
            headers={"Cache-Control": "no-store"},
        )

    raise HTTPException(
        status_code=500,
        detail="ブックマークの処理に失敗しました。",
        headers={"Cache-Control": "no-store"},
    )


@router.get("")
def router_get_bookmarks(
    response: Response,
    page: int = Query(default=1, ge=1, le=1_000_000),
    authorization: str | None = Header(default=None),
):
    user_id = get_bookmark_user_id(authorization)
    result = service_get_bookmarks(user_id, page)
    check_bookmark_result(result)

    response.headers["Cache-Control"] = "no-store"

    return {
        "posts": result["posts"],
        "total": result["total"],
    }


@router.get("/{post_id}")
def router_get_bookmark(
    response: Response,
    post_id: int = Path(gt=0),
    authorization: str | None = Header(default=None),
):
    user_id = get_bookmark_user_id(authorization)
    result = service_bookmark(user_id, post_id)
    check_bookmark_result(result)

    response.headers["Cache-Control"] = "no-store"

    return {
        "saved": result["saved"],
    }


@router.put("/{post_id}", status_code=204)
def router_save_bookmark(
    post_id: int = Path(gt=0),
    authorization: str | None = Header(default=None),
):
    user_id = get_bookmark_user_id(authorization)
    result = service_bookmark(user_id, post_id, saved=True)
    check_bookmark_result(result)

    return Response(
        status_code=204,
        headers={"Cache-Control": "no-store"},
    )


@router.delete("/{post_id}", status_code=204)
def router_remove_bookmark(
    post_id: int = Path(gt=0),
    authorization: str | None = Header(default=None),
):
    user_id = get_bookmark_user_id(authorization)
    result = service_bookmark(user_id, post_id, saved=False)
    check_bookmark_result(result)

    return Response(
        status_code=204,
        headers={"Cache-Control": "no-store"},
    )