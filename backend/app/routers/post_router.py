from fastapi import APIRouter,HTTPException,Header,Path,Query,Response

from app.schemas.post import PostRequest
from app.services.post_service import service_post_register,service_get_list,service_get_post_detail
from app.services.auth_service import service_verify

router = APIRouter()

# indexメニューに表示する投稿一覧を取得
@router.get("")
def router_get_list(
    page: int = Query(default=1, ge=1, le=1_000_000),
    page_size: int = Query(default=5, ge=5, le=5),
    tag: str | None = Query(default=None, max_length=50),
):
    result = service_get_list(page, page_size, tag)

    return {
        "posts": result["result"],
        "total": result["total"],
        "message": (
            "該当する投稿がありません。"
            if result["not_exist_flag"] else ""
        ),
    }

@router.get("/notices")
def router_get_notices():
    result = service_get_list(
        page=1,
        page_size=5,
        is_notice=1,
    )

    return {
        "posts": result["result"],
        "total": result["total"],
        "message": (
            "現在、お知らせはありません。"
            if result["not_exist_flag"] else ""
        ),
    }

# post詳細
@router.get("/{post_id}")
def router_get_post_detail(
    response: Response,
    post_id: int = Path(gt=0),
):
    result = service_get_post_detail(post_id)

    if result is None:
        raise HTTPException(
            status_code=404,
            detail="投稿が見つかりませんでした。",
            headers={"Cache-Control": "no-store"},
        )

    response.headers["Cache-Control"] = "no-store"

    return result

@router.post("", status_code=201)
def router_post_register(
    data: PostRequest,
    authorization: str | None = Header(default=None),
):
    auth_result = service_verify(authorization)

    if not auth_result["flag"]:
        raise HTTPException(
            status_code=401,
            detail=auth_result["status"],
            headers={"WWW-Authenticate": "Bearer"},
        )

    result = service_post_register(
        data,
        auth_result["user_id"],
    )

    if not result["flag"]:
        if result["error_code"] == "E015":
            raise HTTPException(
                status_code=422,
                detail="入力値の形式またはデータ型が不正です。",
            )

        if result["error_code"] == "NOTICE_FORBIDDEN":
            raise HTTPException(
                status_code=403,
                detail="お知らせを投稿する権限がありません。",
            )

        if result["error_code"] == "USER_NOT_FOUND":
            raise HTTPException(
                status_code=401,
                detail="invalid",
                headers={"WWW-Authenticate": "Bearer"},
            )

        raise HTTPException(
            status_code=500,
            detail="投稿に失敗しました。",
        )

    return result