from fastapi import APIRouter, Cookie, Depends, Header, HTTPException, Response

from app.schemas.mfa import (
    MfaLoginVerifyRequest, MfaSetupStartRequest, MfaSetupConfirmRequest, MfaActionRequest,
)
from app.services.auth_service import (
    service_verify, service_mfa_login_verify, service_mfa_status,
    service_mfa_setup_start, service_mfa_setup_confirm, service_mfa_action,
)
from app.routers.auth_router import (
    check_browser_origin, run_auth_operation, check_auth_result, auth_response,
)

router = APIRouter(dependencies=[Depends(check_browser_origin)])

def get_mfa_user(authorization):
    result = service_verify(authorization)
    if not result["flag"]:
        raise HTTPException(401, detail=result["status"], headers={
            "Cache-Control": "no-store", "WWW-Authenticate": "Bearer",
        })
    return result

@router.post("/login/verify")
def router_mfa_login_verify(data: MfaLoginVerifyRequest):
    result = run_auth_operation(service_mfa_login_verify, data.challenge_token, data.code.strip())
    check_auth_result(result)
    return auth_response(result)

@router.get("")
def router_mfa_status(response: Response, authorization: str | None = Header(default=None)):
    auth = get_mfa_user(authorization)
    result = run_auth_operation(service_mfa_status, auth)
    check_auth_result(result)
    response.headers["Cache-Control"] = "no-store"
    return {"enabled": result["enabled"], "recovery_remaining": result["recovery_remaining"]}

@router.post("/setup/start")
def router_mfa_setup_start(data: MfaSetupStartRequest, authorization: str | None = Header(default=None)):
    auth = get_mfa_user(authorization)
    result = run_auth_operation(service_mfa_setup_start, auth,
                                data.password, data.action, data.code.strip(), data.recovery_ticket)
    check_auth_result(result)
    return auth_response(result)

@router.post("/setup/confirm")
def router_mfa_setup_confirm(data: MfaSetupConfirmRequest, authorization: str | None = Header(default=None),
                      refresh_token: str | None = Cookie(default=None, max_length=128)):
    auth = get_mfa_user(authorization)
    result = run_auth_operation(service_mfa_setup_confirm, auth,
                                data.challenge_token, data.code.strip())
    check_auth_result(result)
    return auth_response(result, refresh_token)

@router.post("/disable")
def router_mfa_disable(data: MfaActionRequest, authorization: str | None = Header(default=None),
                      refresh_token: str | None = Cookie(default=None, max_length=128)):
    auth = get_mfa_user(authorization)
    result = run_auth_operation(service_mfa_action, auth,
                                data.password, data.code.strip(), "disable")
    check_auth_result(result)
    return auth_response(result, refresh_token)

@router.post("/recovery/regenerate")
def router_mfa_regenerate(data: MfaActionRequest, authorization: str | None = Header(default=None),
                      refresh_token: str | None = Cookie(default=None, max_length=128)):
    auth = get_mfa_user(authorization)
    result = run_auth_operation(service_mfa_action, auth,
                                data.password, data.code.strip(), "recovery")
    check_auth_result(result)
    return auth_response(result, refresh_token)