from fastapi import APIRouter,HTTPException,Header,Path,Query,Response
from typing import Literal

from app.schemas.post import PostRequest,PostEditRequest
from app.services.post_service import service_post_register,service_get_list,service_get_post_detail,service_get_post_editor,service_update_post,service_delete_post
from app.services.auth_service import service_verify

router = APIRouter()

def get_authenticated_user_id(authorization):
    result = service_verify(authorization)

    if not result["flag"]:
        raise HTTPException(
            status_code=401,
            detail=result["status"],
            headers={"WWW-Authenticate": "Bearer"},
        )

    return result["user_id"]


def check_post_operation(result):
    if result["flag"]:
        return

    errors = {
        "E009": (404, "投稿が見つかりませんでした。"),
        "E007": (403, "この投稿を操作する権限がありません。"),
        "E015": (422, "タイトルと本文を入力してください。"),
        "E016": (422, "タグは各10文字以内で入力してください。"),
    }

    status_code, message = errors.get(
        result["error_code"],
        (500, "投稿の処理に失敗しました。"),
    )

    raise HTTPException(status_code=status_code, detail=message)

# indexメニューに表示する投稿一覧を取得
@router.get("")
def router_get_list(
    page: int = Query(default=1, ge=1, le=1_000_000),
    page_size: int = Query(default=5, ge=5, le=5),
    tag: str | None = Query(default=None, max_length=50),
    search_type: Literal["title", "author", "keyword"] = "keyword",
    q: str | None = Query(default=None, max_length=100),
    sort: Literal["latest", "oldest", "views"] = "latest",
):
    if q is not None:
        q = q.strip()

        if not q:
            raise HTTPException(
                status_code=422,
                detail="検索語を入力してください。",
            )

    result = service_get_list(
        page=page,
        page_size=page_size,
        tag=tag,
        search_type=search_type,
        q=q,
        sort=sort,
    )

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

@router.get("/{post_id}/edit")
def router_get_post_editor(
    response: Response,
    post_id: int = Path(gt=0),
    authorization: str | None = Header(default=None),
):
    user_id = get_authenticated_user_id(authorization)
    result = service_get_post_editor(post_id, user_id)
    check_post_operation(result)

    response.headers["Cache-Control"] = "no-store"
    return result["post"]


@router.patch("/{post_id}")
def router_update_post(
    data: PostEditRequest,
    post_id: int = Path(gt=0),
    authorization: str | None = Header(default=None),
):
    user_id = get_authenticated_user_id(authorization)
    result = service_update_post(post_id, data, user_id)
    check_post_operation(result)

    return result


@router.delete("/{post_id}", status_code=204)
def router_delete_post(
    post_id: int = Path(gt=0),
    authorization: str | None = Header(default=None),
):
    user_id = get_authenticated_user_id(authorization)
    result = service_delete_post(post_id, user_id)
    check_post_operation(result)

    return Response(status_code=204)