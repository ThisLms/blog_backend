from typing import Literal

from fastapi import (
    APIRouter,
    Header,
    HTTPException,
    Path,
    Query,
    Response,
)

from app.schemas.admin_user import AdminUserAuthorityRequest
from app.schemas.admin_activity import AdminActivityAction
from app.services.admin_activity_service import service_get_admin_activities
from app.schemas.admin_notice import (
    AdminNoticeWriteRequest,
    AdminNoticeStatusRequest,
    AdminNoticeOwnerRequest,
)
from app.services.auth_service import service_verify
from app.services.admin_service import (
    service_get_admin,
    service_get_admin_users,
    service_get_admin_user,
    service_change_user_authority,
)
from app.services.admin_notice_service import service_admin_notice_action
from app.services.admin_post_service import (
    service_get_admin_post_list,
    service_delete_admin_normal_post,
)
from app.services.admin_dashboard_service import service_get_admin_dashboard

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

def check_admin_notice_result(result):
    if result["flag"]:
        return

    error_code = result["error_code"]

    if error_code in {
        "ACTOR_NOT_FOUND",
        "ADMIN_REQUIRED",
        "USER_NOT_FOUND",
        "RETRY_REQUIRED",
    }:
        check_admin_result(result)
        return

    errors = {
        "POST_NOT_FOUND": (
            404,
            "投稿が見つかりませんでした。",
        ),
        "INVALID_NOTICE": (
            422,
            "タイトル・本文・タグを確認してください。"
            "本文はUTF-8で65,535バイト以内にしてください。",
        ),
        "NOT_A_NOTICE": (
            409,
            "この投稿は現在お知らせではありません。"
            "一覧を読み直してください。",
        ),
        "NOTICE_STATE_CHANGED": (
            409,
            "投稿の区分が変更されています。"
            "一覧を読み直してください。",
        ),
        "OWNER_NOT_ADMIN": (
            409,
            "引き継ぎ先には現在の管理者を指定してください。",
        ),
        "NOTICE_OWNER_CHANGED": (
            409,
            "投稿者が変更されています。"
            "一覧を読み直してください。",
        ),
    }

    status_code, message = errors.get(
        error_code,
        (500, "お知らせの処理に失敗しました。"),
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

def check_admin_normal_post_result(result):
    if result["flag"]:
        return

    error_code = result["error_code"]

    if error_code in {
        "ACTOR_NOT_FOUND",
        "ADMIN_REQUIRED",
        "RETRY_REQUIRED",
    }:
        check_admin_result(result)
        return

    errors = {
        "POST_NOT_FOUND": (
            404,
            "投稿が見つかりませんでした。",
        ),
        "POST_TYPE_CHANGED": (
            409,
            "この投稿は現在一般投稿ではありません。"
            "一覧を読み直してください。",
        ),
    }

    status_code, message = errors.get(
        error_code,
        (500, "投稿の削除に失敗しました。"),
    )

    raise HTTPException(
        status_code=status_code,
        detail=message,
        headers={"Cache-Control": "no-store"},
    )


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

@router.get("/posts")
def router_get_admin_post_list(
    response: Response,
    page: int = Query(default=1, ge=1, le=1_000_000),
    kind: Literal["notice", "normal"] = "notice",
    search_type: Literal["title", "author", "keyword"] = "title",
    q: str | None = Query(default=None, max_length=100),
    authorization: str | None = Header(default=None),
):
    get_authenticated_admin(authorization)

    result = service_get_admin_post_list(
        page,
        kind,
        search_type,
        q,
    )

    response.headers["Cache-Control"] = "no-store"
    return result

@router.post("/posts", status_code=201)
def router_create_admin_notice(
    data: AdminNoticeWriteRequest,
    response: Response,
    authorization: str | None = Header(default=None),
):
    admin = get_authenticated_admin(authorization)

    result = service_admin_notice_action(
        admin["user_id"],
        "create",
        data=data,
    )
    check_admin_notice_result(result)

    response.headers["Cache-Control"] = "no-store"
    return {"post_id": result["post_id"]}

@router.get("/posts/{post_id}/edit")
def router_get_admin_notice_editor(
    response: Response,
    post_id: int = Path(gt=0),
    authorization: str | None = Header(default=None),
):
    admin = get_authenticated_admin(authorization)

    result = service_admin_notice_action(
        admin["user_id"],
        "editor",
        post_id=post_id,
    )
    check_admin_notice_result(result)

    response.headers["Cache-Control"] = "no-store"
    return result["post"]

@router.patch("/posts/{post_id}")
def router_update_admin_notice(
    data: AdminNoticeWriteRequest,
    response: Response,
    post_id: int = Path(gt=0),
    authorization: str | None = Header(default=None),
):
    admin = get_authenticated_admin(authorization)

    result = service_admin_notice_action(
        admin["user_id"],
        "update",
        post_id=post_id,
        data=data,
    )
    check_admin_notice_result(result)

    response.headers["Cache-Control"] = "no-store"
    return {"post_id": result["post_id"]}


@router.patch("/posts/{post_id}/notice")
def router_change_admin_notice_status(
    data: AdminNoticeStatusRequest,
    response: Response,
    post_id: int = Path(gt=0),
    authorization: str | None = Header(default=None),
):
    admin = get_authenticated_admin(authorization)

    result = service_admin_notice_action(
        admin["user_id"],
        "status",
        post_id=post_id,
        data=data,
    )
    check_admin_notice_result(result)

    response.headers["Cache-Control"] = "no-store"
    return {"post_id": result["post_id"]}


@router.patch("/posts/{post_id}/owner")
def router_change_admin_notice_owner(
    data: AdminNoticeOwnerRequest,
    response: Response,
    post_id: int = Path(gt=0),
    authorization: str | None = Header(default=None),
):
    admin = get_authenticated_admin(authorization)

    result = service_admin_notice_action(
        admin["user_id"],
        "owner",
        post_id=post_id,
        data=data,
    )
    check_admin_notice_result(result)

    response.headers["Cache-Control"] = "no-store"
    return {"post_id": result["post_id"]}


@router.delete("/posts/{post_id}", status_code=204)
def router_delete_admin_post(
    post_id: int = Path(gt=0),
    kind: Literal["notice", "normal"] = Query(default="notice"),
    authorization: str | None = Header(default=None),
):
    admin = get_authenticated_admin(authorization)

    if kind == "normal":
        result = service_delete_admin_normal_post(
            admin["user_id"],
            post_id,
        )
        check_admin_normal_post_result(result)

    else:
        result = service_admin_notice_action(
            admin["user_id"],
            "delete",
            post_id=post_id,
        )
        check_admin_notice_result(result)

    return Response(
        status_code=204,
        headers={"Cache-Control": "no-store"},
    )

@router.get("/dashboard")
def router_get_admin_dashboard(
    response: Response,
    authorization: str | None = Header(default=None),
):
    admin = get_authenticated_admin(authorization)

    result = service_get_admin_dashboard(admin["user_id"])
    check_admin_result(result)

    response.headers["Cache-Control"] = "no-store"
    return result["result"]

@router.get("/activities")
def router_get_admin_activities(
    response: Response,
    page: int = Query(default=1, ge=1, le=1_000_000),
    action: AdminActivityAction | None = Query(default=None),
    actor_user_id: int | None = Query(
        default=None,
        ge=1,
        le=2_147_483_647,
    ),
    authorization: str | None = Header(default=None),
):
    admin = get_authenticated_admin(authorization)

    result = service_get_admin_activities(
        admin["user_id"],
        page,
        action,
        actor_user_id,
    )
    check_admin_result(result)

    response.headers["Cache-Control"] = "no-store"
    return result["result"]