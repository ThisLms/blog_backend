from fastapi import APIRouter,HTTPException,Header,Response


from app.schemas.signup import SignupRequest
from app.services.user_service import service_signup,service_get_profile
from app.services.auth_service import service_verify

router = APIRouter()

@router.get("/me")
def router_get_profile(
    response: Response,
    authorization: str | None = Header(default=None),
):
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

    profile = service_get_profile(auth_result["user_id"])

    if profile is None:
        raise HTTPException(
            status_code=401,
            detail="invalid",
            headers={
                "WWW-Authenticate": "Bearer",
                "Cache-Control": "no-store",
            },
        )

    response.headers["Cache-Control"] = "no-store"
    return profile

@router.post("/")
def router_join_member(data: SignupRequest):
    result = service_signup(data)

    if result["flag"]:
        return {
            "message" : "会員登録に成功しました"
        }

    if result["error_code"] == "E016":
        raise HTTPException (
            status_code=422
            ,detail="正しい値を入力してください。"
        )

    if result["error_code"] == 'E014':
        raise HTTPException (
            status_code=409
            ,detail="ログインIDまたはメールアドレスは既に使用されています。",
        )

    raise HTTPException (
        status_code=500
        ,detail="会員登録に失敗しました。"
    )