from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.mfa import validate_auth_config
from app.services.auth_service import service_validate_auth_schema
from app.routers.auth_router import router as auth_router
from app.routers.user_router import router as user_rouetr
from app.routers.post_router import router as post_router
from app.routers.admin_router import router as admin_router
from app.routers.inquiry_router import router as inquiry_router
from app.routers.bookmark_router import router as bookmark_router
from app.routers.image_router import router as image_router
from app.routers.follow_router import router as follow_router
from app.routers.mfa_router import router as mfa_router

app = FastAPI(
    title="blog for developer API",
    description=(
        "エンジニアが技術情報や開発に関する質問、"
        "日々の経験を共有するための掲示板APIです。"
    )
)

app.add_middleware(
    CORSMiddleware,
    # api.moonlog.dev와는 same origin이 아니기 때문에 아래의 allow_origins가 필요
    allow_origins=[
        "https://moonlog.dev",
        "https://www.moonlog.dev",
    ],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Content-Type", "Authorization"],
    expose_headers=["Retry-After"]
)

# rooter 추가
app.include_router(
    auth_router
    ,prefix="/auth"
    ,tags=["auth"]
    )

app.include_router(
    user_rouetr
    ,prefix="/users"
    ,tags=["user"]
)

app.include_router(
    post_router
    ,prefix="/posts"
    ,tags=["posts"]
)

app.include_router(
    admin_router,
    prefix="/admin",
    tags=["admin"],
)

app.include_router(
    inquiry_router,
    prefix="/inquiries",
    tags=["inquiries"],
)

app.include_router(
    bookmark_router,
    prefix="/bookmarks",
    tags=["bookmarks"],
)

app.include_router(
    image_router,
    prefix="/images",
    tags=["images"],
)

app.include_router(
    follow_router,
    prefix="/follows",
    tags=["follows"],
)

@app.get("/")
def test_fast_api():
    return {
        "message" : "Success"
    }

app.include_router(mfa_router, prefix="/auth/mfa", tags=["mfa"])

validate_auth_config()
service_validate_auth_schema()
