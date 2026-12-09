from fastapi import APIRouter,HTTPException,Header,Path,Query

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

# post詳細
@router.get("/{post_id}")
def router_get_post_detail(post_id: int = Path(gt=0)):
    result = service_get_post_detail(post_id)

    if result is None:
        raise HTTPException(
            status_code=404,
            detail="投稿が見つかりませんでした。"
        )

    return result

@router.post("", status_code=201)
def router_post_register(data: PostRequest,authorization : str | None = Header(default=None)):
    result = service_verify(authorization)

    if result["flag"] == False:
        if result["status"] == "expire": # refresh token 再発行
            raise HTTPException (
                status_code=401
                ,detail=result["status"]
            )
        if result["status"] == "invalid" : # ログイン画面に遷移する
            raise HTTPException (
                status_code=401
                ,detail=result["status"]
            )
        if result["status"] == "not" : # ログイン画面に遷移する
            raise HTTPException (
                status_code=401
                ,detail=result["status"]
            )

    # result["flag"]가true일 경우
    user_id = result["user_id"]

    # 실질적인 등록 절차
    result = service_post_register(data,user_id)

    if result["flag"] == False:
        if result["error_code"] == "E015":
            raise HTTPException (
                status_code=422
                ,detail="入力値の形式またはデータ型が不正である"
            )

    return result