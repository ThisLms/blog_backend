import logging
import datetime as dt

from fastapi import APIRouter, Cookie, Header, HTTPException, Request, Response
from fastapi.responses import JSONResponse
from pymysql.err import OperationalError, MySQLError

from app.schemas.login import LoginRequest
from app.config.exceptions import InvalidRefreshToken
from app.services.auth_service import service_login, service_logout, service_verify, service_refresh_token, service_should_clear_refresh_cookie

router = APIRouter()
logger = logging.getLogger(__name__)
TRUSTED_ORIGINS = {"https://moonlog.dev", "https://www.moonlog.dev", "https://api.moonlog.dev"}

def check_browser_origin(request: Request):
    origin = request.headers.get("origin")
    if origin is not None and origin not in TRUSTED_ORIGINS:
        raise HTTPException(403, detail="許可されていないアクセス元です。", headers={"Cache-Control": "no-store"})
    if origin is None and request.headers.get("sec-fetch-site") == "cross-site":
        raise HTTPException(403, detail="許可されていないアクセス元です。", headers={"Cache-Control": "no-store"})

def run_auth_operation(operation, *args):
    try:
        return operation(*args)
    except OperationalError as exc:
        if exc.args and exc.args[0] in (1205, 1213):
            raise HTTPException(409, detail="ほかの処理と競合しました。再試行してください。", headers={
                "Cache-Control": "no-store", "Retry-After": "1",
            }) from exc
        raise

def check_auth_result(result):
    if result["flag"]:
        return
    headers = {"Cache-Control": "no-store"}
    if result.get("retry_after") is not None:
        headers["Retry-After"] = str(result["retry_after"])
    if result["http_status"] == 401:
        headers["WWW-Authenticate"] = "Bearer"
    raise HTTPException(result["http_status"], detail=result["detail"], headers=headers)

def clear_refresh_cookie(response):
    response.delete_cookie("refresh_token", path="/", httponly=True, secure=True, samesite="lax")

def clear_refresh_cookie_for_user(response, refresh_token, user_id):
    # Policy changes have already committed. Optional cookie cleanup must not
    # turn a committed success (including one-time codes) into a failed reply.
    try:
        should_clear = service_should_clear_refresh_cookie(refresh_token, user_id)
    except MySQLError:
        logger.warning("Refresh cookie cleanup check failed", exc_info=True)
        return
    if should_clear:
        clear_refresh_cookie(response)

def auth_response(result, refresh_token=None):
    if result.get("reauth_required"):
        body = {key: value for key, value in result.items() if key not in {"flag", "_user_id"}}
        response = JSONResponse(body, headers={"Cache-Control": "no-store"})
        clear_refresh_cookie_for_user(response, refresh_token, result["_user_id"])
        return response
    if result.get("mfa_required") or result.get("setup_required"):
        return JSONResponse({key: value for key, value in result.items() if key != "flag"},
                            headers={"Cache-Control": "no-store"})
    body = {
        "access_token": result["access_token"], "token_type": "bearer",
        "expires_in": result["expires_in"], "user_info": result["user_info"],
    }
    if result.get("recovery_ticket"):
        body["recovery_ticket"] = result["recovery_ticket"]
    response = JSONResponse(body, headers={"Cache-Control": "no-store"})
    expiry = result["expires_at"].replace(tzinfo=dt.timezone.utc)
    remaining = max(0, int((expiry - dt.datetime.now(dt.timezone.utc)).total_seconds()))
    response.set_cookie("refresh_token", result["refresh_token"], max_age=remaining,
                        path="/", httponly=True, secure=True, samesite="lax")
    return response

@router.post("/login")
def router_login(data: LoginRequest, request: Request):
    check_browser_origin(request)
    result = run_auth_operation(service_login, data.login_id, data.password)
    check_auth_result(result)
    return auth_response(result)

@router.post("/logout")
def router_logout(request: Request,
                  refresh_token: str | None = Cookie(default=None, max_length=128),
                  authorization: str | None = Header(default=None)):
    check_browser_origin(request)
    clear_cookie = run_auth_operation(service_logout, refresh_token or "", authorization)
    response = Response(status_code=204, headers={"Cache-Control": "no-store"})
    if clear_cookie:
        clear_refresh_cookie(response)
    return response

@router.get("/me")
def router_authorization(response: Response, authorization: str | None = Header(default=None)):
    result = service_verify(authorization)
    if not result["flag"]:
        raise HTTPException(401, detail=result["status"], headers={
            "WWW-Authenticate": "Bearer", "Cache-Control": "no-store",
        })
    response.headers["Cache-Control"] = "no-store"
    return None

@router.post("/refresh")
def router_refresh_token(request: Request,
                         refresh_token: str | None = Cookie(default=None, max_length=128),
                         authorization: str | None = Header(default=None)):
    check_browser_origin(request)
    try:
        result = run_auth_operation(service_refresh_token, refresh_token, authorization)
    except InvalidRefreshToken as exc:
        response = JSONResponse({"detail": str(exc)}, status_code=401, headers={
            "Cache-Control": "no-store", "WWW-Authenticate": "Bearer",
        })
        # Do not let a delayed failed refresh erase a newer login cookie.
        return response
    return auth_response(result)