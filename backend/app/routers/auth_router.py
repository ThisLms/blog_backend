import datetime
from fastapi import APIRouter,HTTPException,Response,Cookie,Header

from app.schemas.login import LoginRequest
from app.config.exceptions import InvalidRefreshToken
from app.services.user_service import service_get_profile
from app.services.auth_service import service_login,service_logout,service_verify,service_refresh_token

router = APIRouter()

@router.post("/login")
def router_login(data: LoginRequest, response: Response):

    # 프론트 엔드에서 값을 받음
    login_id = data.login_id
    password = data.password

    # 받은 값을 서비스로 전송
    result = service_login(login_id,password)

    # 인증에 성공했을 때
    if result["flag"]:
        # 리프레시 토큰은 프론트 HttpOnly에 저장
        response.set_cookie (
            key="refresh_token"
            ,value=result["refresh_token"]
            ,httponly=True
            ,secure=True
            ,samesite="lax"
            ,max_age=14 * 24 * 60 * 60
        )

        # 엑세스 토큰은 프론트 앤드 세션에 저장
        return {
            "access_token" : result["access_token"]
            ,"token_type" : "bearer"
            ,"user_info" : {
                "user_name" : result["user_info"]["user_name"]
                ,"authority_name" : result["user_info"]["authority_name"]
            }
            ,"expires_in" : 900 # 15 분을 초로 변환 
        }
    # 인증에 실패했을 때
    else:
        if result["error-code"] == "E002":
            raise HTTPException(
                status_code=401,
                detail="ID・パスワードが一致しないです。"
            )

# 프론트 앤드에서 자동으로 리프레시 토큰을 백엔드로 보냄
@router.post("/logout")
def router_logout(refresh_token: str | None = Cookie(default=None)):
    if refresh_token is not None:
        service_logout(refresh_token)
        
    # HttpOnly의 리프레시 코인 제거
    response = Response(status_code=204)

    response.delete_cookie(
        key="refresh_token"
        ,httponly=True
        ,secure=True
        ,samesite="lax"
    )

    return response

# 認証・認可に関する
@router.get("/me")
def router_authorization(response: Response,authorization: str | None = Header(default=None)):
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

    if service_get_profile(result["user_id"]) is None:
        raise HTTPException(
            status_code=401,
            detail="invalid",
            headers={
                "WWW-Authenticate": "Bearer",
                "Cache-Control": "no-store",
            },
        )

    response.headers["Cache-Control"] = "no-store"
    return None

@router.post("/refresh")
def router_refresh_token(response: Response, refresh_token: str | None = Cookie(default=None)):
    try:
        result = service_refresh_token(refresh_token)
    except InvalidRefreshToken as e:
        raise HTTPException (
            status_code=401
            ,detail=str(e)
        ) from e

    if result["flag"] == False:
        raise HTTPException (
            status_code=401
            ,detail="refresh tokenが存在しないです。"
        )

    expires_at = result["expires_at"].replace(
        tzinfo=datetime.timezone.utc
    )

    # 残りの時間算出 14 - 最終日
    remaining_seconds = max(
        0,
        int(
            (
                expires_at
                - datetime.datetime.now(datetime.timezone.utc)
            ).total_seconds()
        ),
    )

    response.set_cookie(
        key="refresh_token",
        value=result["refresh_token"],
        httponly=True,
        secure=True,
        samesite="lax",
        max_age=remaining_seconds
    )

    return {
        "access_token": result["access_token"]
        ,"user_info" : {
            "user_name" : result["user_info"]["user_name"]
            ,"authority_name" : result["user_info"]["authority_name"]
        }
        ,"token_type": "bearer"
    }