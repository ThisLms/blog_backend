from fastapi import APIRouter, Header, HTTPException, Response

from app.services.auth_service import service_verify
from app.services.admin_service import service_get_admin

router = APIRouter()

def get_authenticated_admin(authorization):
    auth_result = service_verify(authorization)

    headers = {
        "Cache-Control": "no-store",
        "WWW-Authenticate": "Bearer",
    }

    if not auth_result["flag"]:
        raise HTTPException(
            status_code=401,
            detail=auth_result["status"],
            headers=headers,
        )

    result = service_get_admin(auth_result["user_id"])

    if not result["flag"]:
        if result["error_code"] == "USER_NOT_FOUND":
            raise HTTPException(
                status_code=401,
                detail="invalid",
                headers=headers,
            )

        raise HTTPException(
            status_code=403,
            detail="管理者のみ利用できます。",
            headers={"Cache-Control": "no-store"},
        )

    return result["admin"]

@router.get("/me")
def router_get_admin(
    response: Response,
    authorization: str | None = Header(default=None),
):
    admin = get_authenticated_admin(authorization)

    response.headers["Cache-Control"] = "no-store"
    return admin