from fastapi import APIRouter, Header, HTTPException, Response

from app.schemas.inquiry import InquiryRequest
from app.services.auth_service import service_verify
from app.services.inquiry_service import service_send_inquiry

router = APIRouter()


@router.post("")
def router_send_inquiry(
    data: InquiryRequest,
    response: Response,
    authorization: str | None = Header(default=None),
):
    response.headers["Cache-Control"] = "no-store"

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

    result = service_send_inquiry(data, auth_result["user_id"])

    if result["flag"]:
        return {
            "message": "お問い合わせを送信しました。",
        }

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

    if error_code == "RATE_LIMITED":
        raise HTTPException(
            status_code=429,
            detail="しばらく待ってから送信してください。",
            headers={
                "Retry-After": str(result["retry_after"]),
                "Cache-Control": "no-store",
            },
        )

    errors = {
        "INVALID_INPUT": (
            422,
            "件名とお問い合わせ内容を入力してください。",
        ),
        "CONSENT_REQUIRED": (
            422,
            "送信内容の取り扱いへの同意が必要です。",
        ),
        "INVALID_EMAIL": (
            422,
            "返信先メールアドレスを確認してください。",
        ),
        "NOT_CONFIGURED": (
            503,
            "現在お問い合わせを受け付けられません。",
        ),
        "DELIVERY_FAILED": (
            502,
            "送信できませんでした。時間をおいて再度お試しください。",
        ),
        "DELIVERY_UNKNOWN": (
            502,
            "送信結果を確認できませんでした。"
            "届いている可能性があるため、すぐに再送しないでください。",
        ),
    }

    status_code, message = errors.get(
        error_code,
        (500, "お問い合わせの送信に失敗しました。"),
    )

    raise HTTPException(
        status_code=status_code,
        detail=message,
        headers={"Cache-Control": "no-store"},
    )