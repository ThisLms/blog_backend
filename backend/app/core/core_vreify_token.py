import os
import re
import uuid

import jwt

def verify_token(token: str, expected_type: str, *, allow_expired=False):
    invalid = {"flag": False, "error_code": "E003", "status": "invalid"}
    try:
        payload = jwt.decode(
            token,
            os.environ["TOKEN_KEY"],
            algorithms=[os.environ["TOKEN_ALGORITHM"]],
            issuer="moonlog-api",
            audience="moonlog-web",
            options={
                "require": ["sub", "type", "exp", "iat", "auth_version", "mfa_verified", "sid"],
                "verify_exp": not allow_expired,
            },
        )
        sub = payload.get("sub")
        if payload.get("type") != expected_type:
            return invalid
        if not isinstance(sub, str) or not re.fullmatch(r"[1-9][0-9]*", sub):
            return invalid
        user_id = int(sub)
        version = payload.get("auth_version")
        verified = payload.get("mfa_verified")
        if not 1 <= user_id <= 2_147_483_647:
            return invalid
        if type(version) is not int or not 0 <= version <= 9_223_372_036_854_775_807:
            return invalid
        if type(verified) is not bool:
            return invalid
        if (type(payload.get("exp")) is not int or type(payload.get("iat")) is not int
                or payload["exp"] <= payload["iat"]):
            return invalid
        sid = payload.get("sid")
        try:
            if not isinstance(sid, str) or str(uuid.UUID(sid)) != sid:
                return invalid
        except ValueError:
            return invalid
        return {
            "flag": True, "user_id": user_id,
            "auth_version": version, "mfa_verified": verified, "sid": sid,
        }
    except jwt.ExpiredSignatureError:
        return {**invalid, "status": "expire"}
    except jwt.InvalidTokenError:
        return invalid