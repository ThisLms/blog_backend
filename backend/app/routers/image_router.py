from fastapi import (
    APIRouter,
    File,
    Form,
    Header,
    HTTPException,
    Response,
    UploadFile,
)
from starlette.concurrency import run_in_threadpool

from app.services.auth_service import service_verify
from app.services.image_service import (
    MAX_FILE_BYTES,
    ImageUploadError,
    service_upload_image,
)

router = APIRouter()


@router.post("", status_code=201)
async def router_upload_image(
    response: Response,
    file: UploadFile = File(...),
    request_id: str = Form(
        ...,
        min_length=32,
        max_length=32,
        pattern=r"^[0-9a-f]{32}$",
    ),
    authorization: str | None = Header(default=None),
):
    try:
        auth = service_verify(authorization)

        if not auth["flag"]:
            raise HTTPException(
                status_code=401,
                detail=auth["status"],
                headers={
                    "WWW-Authenticate": "Bearer",
                    "Cache-Control": "no-store",
                },
            )

        data = await file.read(MAX_FILE_BYTES + 1)

        if not data or len(data) > MAX_FILE_BYTES:
            raise ImageUploadError(
                413,
                "画像は1バイト以上5MiB以下にしてください。",
            )

        result = await run_in_threadpool(
            service_upload_image,
            data,
            auth["user_id"],
            request_id,
        )

        response.headers["Cache-Control"] = "no-store"

        return result

    except ImageUploadError as exc:
        headers = {"Cache-Control": "no-store"}

        if exc.status_code == 401:
            headers["WWW-Authenticate"] = "Bearer"

        raise HTTPException(
            status_code=exc.status_code,
            detail=exc.detail,
            headers=headers,
        ) from exc

    finally:
        await file.close()