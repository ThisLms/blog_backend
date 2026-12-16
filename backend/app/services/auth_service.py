import datetime as dt
import os
import re
import secrets
import uuid

import jwt
import pyotp

from app.config.exceptions import InvalidRefreshToken
from app.core.hashed_pw_verify import verify_password
from app.core.core_vreify_token import verify_token
from app.core.mfa import (
    access_seconds, mfa_cipher, hash_challenge, recovery_hash,
    new_recovery_codes, matching_step, enrollment_data,
)
from app.repositories.auth_repository import (
    transaction, repository_insert_refresh_token, repository_delete_refresh_token,
    get_refresh_token_info, revoke_refresh_token_family, mark_refresh_token_use,
)
from app.repositories.mfa_repository import (
    get_auth_user, get_auth_context, get_mfa_state, create_mfa_state,
    record_failure, reset_failures, set_mfa_secret, update_last_step,
    find_challenge_user, get_challenge, put_challenge, delete_challenge,
    consume_recovery, replace_recovery_codes, count_recovery_codes,
    invalidate_authentication, find_refresh_user, get_refresh_cookie_context, validate_auth_schema,
)

class RefreshContextMismatch(InvalidRefreshToken):
    pass

CHALLENGE_SECONDS = 300
FAILURE_SECONDS = 900
MAX_FAILURES = 5
DUMMY_HASH = "$2b$12$rZXoASFvSn4lC.YjXyagYebyj1MEm4nJk2AfHpEe2e3XTM9Kch6Gi"

def utcnow():
    return dt.datetime.now(dt.timezone.utc).replace(tzinfo=None)

def service_validate_auth_schema():
    with transaction() as conn:
        validate_auth_schema(conn)

def problem(status, detail, retry_after=None):
    result = {"flag": False, "http_status": status, "detail": detail}
    if retry_after is not None:
        result["retry_after"] = retry_after
    return result

def password_matches(hashed, password):
    try:
        if len(password.encode("utf-8")) > 72:
            return False
        return verify_password(hashed, password)
    except (ValueError, UnicodeError):
        return False

def rate_problem(state, now):
    start = state["failure_window_at"]
    if start and now < start + dt.timedelta(seconds=FAILURE_SECONDS):
        if state["failure_count"] >= MAX_FAILURES:
            wait = max(1, int((start + dt.timedelta(seconds=FAILURE_SECONDS) - now).total_seconds()) + 1)
            return problem(429, "試行回数の上限です。時間をおいて再試行してください。", wait)
    return None

def failed(conn, user_id, state, status=401, detail="認証情報が正しくありません。"):
    now = utcnow()
    start = state["failure_window_at"]
    if start is None or now >= start + dt.timedelta(seconds=FAILURE_SECONDS):
        start, count = now, 1
    else:
        count = state["failure_count"] + 1
    # Return instead of raising so transaction() commits the failed-attempt update.
    record_failure(conn, user_id, start, count)
    return problem(status, detail)

def locked_state(conn, user):
    # Every writer first locks users, then MFA state, then challenges/tokens.
    state = get_mfa_state(conn, user["user_id"], lock=True)
    if state is None:
        create_mfa_state(conn, user["user_id"])
        state = get_mfa_state(conn, user["user_id"], lock=True)
    return state

def issue_access_token(user_info):
    now = dt.datetime.now(dt.timezone.utc)
    payload = {
        "sub": str(user_info["user_id"]), "type": "access",
        "iss": "moonlog-api", "aud": "moonlog-web", "iat": now,
        "exp": user_info.get("exp", now + dt.timedelta(seconds=access_seconds())),
        "auth_version": user_info["auth_version"],
        "mfa_verified": user_info["mfa_verified"], "sid": user_info["sid"],
    }
    return jwt.encode(payload, os.environ["TOKEN_KEY"], algorithm=os.environ["TOKEN_ALGORITHM"])

def create_session(conn, user, verified, family_id=None):
    refresh = secrets.token_urlsafe(32)
    family_id = family_id or str(uuid.uuid4())
    expiry = utcnow() + dt.timedelta(days=14)
    repository_insert_refresh_token({
        "user_id": user["user_id"], "token_hash": hash_challenge(refresh),
        "family_id": family_id, "expires_at": expiry,
        "auth_version": user["auth_version"], "mfa_verified": int(verified),
    }, conn=conn)
    return {
        "flag": True,
        "access_token": issue_access_token({**user, "mfa_verified": verified, "sid": family_id}),
        "refresh_token": refresh, "expires_at": expiry, "expires_in": access_seconds(),
        "user_info": {"user_name": user["user_name"], "authority_name": user["authority_name"]},
    }

def accept_factor(conn, user_id, state, code):
    step = matching_step(state["secret_encrypted"], code, state["last_step"])
    if step is not None:
        update_last_step(conn, user_id, step)
        return "totp", step
    normalized = code.replace("-", "").strip()
    if re.fullmatch(r"[A-Fa-f0-9]{32}", normalized):
        if consume_recovery(conn, user_id, recovery_hash(code)):
            return "recovery", state["last_step"]
    return None, None

def valid_challenge(challenge, user, kinds, family_id=None):
    return bool(
        challenge and challenge["kind"] in kinds
        and challenge["auth_version"] == user["auth_version"]
        and challenge["expires_at"] > utcnow()
        and (family_id is None or challenge["family_id"] == family_id)
    )

def service_login(login_id, password):
    with transaction() as conn:
        user = get_auth_user(conn, login_id=login_id.strip(), lock=True)
        if user is None:
            password_matches(DUMMY_HASH, password)
            return problem(401, "ID・パスワードが一致しません。")
        state = locked_state(conn, user)
        limited = rate_problem(state, utcnow())
        if limited:
            return limited
        if not password_matches(user["hashed_password"], password):
            return failed(conn, user["user_id"], state, detail="ID・パスワードが一致しません。")
        if state["secret_encrypted"] is None:
            reset_failures(conn, user["user_id"])
            return create_session(conn, user, False)
        token = secrets.token_urlsafe(32)
        put_challenge(conn, user["user_id"], "login", hash_challenge(token),
                      user["auth_version"], None,
                      utcnow() + dt.timedelta(seconds=CHALLENGE_SECONDS))
        # No full session and no refresh cookie before the second factor passes.
        return {"flag": True, "mfa_required": True, "challenge_token": token,
                "expires_in": CHALLENGE_SECONDS}

def service_mfa_login_verify(challenge_token, code):
    hashed = hash_challenge(challenge_token)
    with transaction() as conn:
        found = find_challenge_user(conn, hashed)
        if not found:
            return problem(401, "認証要求が無効です。ログインからやり直してください。")
        user = get_auth_user(conn, user_id=found["user_id"], lock=True)
        if not user:
            return problem(401, "認証要求が無効です。")
        state = locked_state(conn, user)
        challenge = get_challenge(conn, user["user_id"], hashed)
        if not valid_challenge(challenge, user, {"login"}) or not state["secret_encrypted"]:
            return problem(401, "認証要求が無効または期限切れです。再ログインしてください。")
        limited = rate_problem(state, utcnow())
        if limited:
            return limited
        factor, _ = accept_factor(conn, user["user_id"], state, code)
        if factor is None:
            return failed(conn, user["user_id"], state)
        delete_challenge(conn, user["user_id"], "login")
        reset_failures(conn, user["user_id"])
        recovery_ticket = None
        recovery_family = None
        if factor == "recovery":
            # Recovery invalidates the old sessions. A narrowly scoped 5-minute
            # reset grant avoids requiring a second recovery code after login.
            invalidate_authentication(conn, user["user_id"])
            user["auth_version"] += 1
            recovery_ticket = secrets.token_urlsafe(32)
            recovery_family = str(uuid.uuid4())
            put_challenge(conn, user["user_id"], "recovery_reset", hash_challenge(recovery_ticket),
                          user["auth_version"], None,
                          utcnow() + dt.timedelta(seconds=CHALLENGE_SECONDS), family_id=recovery_family)
        result = create_session(conn, user, True, family_id=recovery_family)
        if recovery_ticket:
            result["recovery_ticket"] = recovery_ticket
        return result

def read_access_claims(authorization, *, allow_expired=False):
    invalid = {"flag": False, "error_code": "E003", "status": "invalid"}
    if not authorization:
        return {**invalid, "status": "not"}
    if len(authorization) > 4096:
        return invalid
    parts = authorization.split()
    if len(parts) != 2 or parts[0].lower() != "bearer":
        return invalid
    return verify_token(parts[1], "access", allow_expired=allow_expired)

def service_verify(authorization):
    invalid = {"flag": False, "error_code": "E003", "status": "invalid"}
    result = read_access_claims(authorization)
    if not result["flag"]:
        return result
    with transaction() as conn:
        context = get_auth_context(conn, result["user_id"], result["sid"])
        if (context is None or not context["session_active"]
                or context["auth_version"] != result["auth_version"]
                or bool(context["mfa_enabled"]) != result["mfa_verified"]):
            return invalid
    return result

def service_logout(refresh_token, authorization):
    claims = read_access_claims(authorization, allow_expired=True)
    if not claims["flag"]:
        return False
    with transaction() as conn:
        user = get_auth_user(conn, user_id=claims["user_id"], lock=True)
        cookie = get_refresh_cookie_context(conn, hash_challenge(refresh_token)) if refresh_token else None
        matching = bool(cookie and cookie["user_id"] == claims["user_id"]
                        and cookie["family_id"] == claims["sid"])
        # An unexpired bearer can revoke its own family without logging out
        # another account whose cookie is currently shared by this browser.
        if user and (matching or read_access_claims(authorization)["flag"]):
            repository_delete_refresh_token(claims["sid"], conn=conn)
        return matching or cookie is None

def service_should_clear_refresh_cookie(refresh_token, user_id):
    if not refresh_token:
        return True
    with transaction() as conn:
        context = get_refresh_cookie_context(conn, hash_challenge(refresh_token))
        return context is None or context["user_id"] == user_id

def service_refresh_token(refresh_token, authorization):
    claims = read_access_claims(authorization, allow_expired=True)
    if not claims["flag"]:
        raise RefreshContextMismatch("invalid")
    if not refresh_token:
        raise InvalidRefreshToken("refresh tokenが存在しません。")
    reuse = False
    with transaction() as conn:
        hashed = hash_challenge(refresh_token)
        found = find_refresh_user(conn, hashed)
        if not found:
            raise InvalidRefreshToken("refresh tokenが無効です。")
        if claims["user_id"] != found["user_id"]:
            raise RefreshContextMismatch("invalid")
        user = get_auth_user(conn, user_id=found["user_id"], lock=True)
        if not user:
            raise InvalidRefreshToken("ユーザーが見つかりません。")
        state = locked_state(conn, user)
        info = get_refresh_token_info(conn, hashed)
        if not info or info["revoked_at"] is not None:
            raise InvalidRefreshToken("refresh tokenが無効です。")
        if info["family_id"] != claims["sid"]:
            raise RefreshContextMismatch("invalid")
        if info["used_at"] is not None:
            revoke_refresh_token_family(conn, info["family_id"])
            reuse = True
        else:
            now = utcnow()
            verified = state["secret_encrypted"] is not None
            if (info["auth_version"] != user["auth_version"]
                    or claims["auth_version"] != user["auth_version"]
                    or claims["mfa_verified"] != verified
                    or info["mfa_verified"] not in (0, 1)
                    or bool(info["mfa_verified"]) != verified):
                raise InvalidRefreshToken("認証設定が変更されています。再ログインしてください。")
            if info["expires_at"] <= now + dt.timedelta(seconds=1):
                raise InvalidRefreshToken("refresh tokenの有効期限が切れています。")
            new_refresh = secrets.token_urlsafe(32)
            mark_refresh_token_use(conn, info["id"])
            repository_insert_refresh_token({
                "user_id": user["user_id"], "token_hash": hash_challenge(new_refresh),
                "family_id": info["family_id"], "expires_at": info["expires_at"],
                "auth_version": user["auth_version"], "mfa_verified": int(verified),
            }, conn=conn)
            expiry = min(now + dt.timedelta(seconds=access_seconds()), info["expires_at"])
            claims = {**user, "mfa_verified": verified, "sid": info["family_id"],
                      "exp": expiry.replace(tzinfo=dt.timezone.utc)}
            result = {
                "flag": True, "access_token": issue_access_token(claims),
                "refresh_token": new_refresh, "expires_at": info["expires_at"],
                "expires_in": max(0, int((expiry - now).total_seconds())),
                "user_info": {"user_name": user["user_name"], "authority_name": user["authority_name"]},
            }
    if reuse:
        raise InvalidRefreshToken("使用済みのrefresh tokenです。")
    return result

def get_settings_user(conn, auth):
    user = get_auth_user(conn, user_id=auth["user_id"], lock=True)
    if not user or user["auth_version"] != auth["auth_version"]:
        return None, None, problem(401, "invalid")
    state = locked_state(conn, user)
    context = get_auth_context(conn, user["user_id"], auth["sid"])
    if (not context["session_active"]
            or bool(context["mfa_enabled"]) != auth["mfa_verified"]):
        return None, None, problem(401, "invalid")
    return user, state, None

def service_mfa_status(auth):
    user_id = auth["user_id"]
    with transaction() as conn:
        user, state, error = get_settings_user(conn, auth)
        if error:
            return error
        return {"flag": True, "enabled": state["secret_encrypted"] is not None,
                "recovery_remaining": count_recovery_codes(conn, user_id)}

def setup_response(user_id, token, kind, encrypted, expires_at):
    return {"flag": True, "setup_required": True, "challenge_token": token,
            "mode": kind, "expires_in": max(0, int((expires_at - utcnow()).total_seconds())),
            **enrollment_data(user_id, encrypted)}

def service_mfa_setup_start(auth, password, action, code="", recovery_ticket=None):
    user_id, version = auth["user_id"], auth["auth_version"]
    with transaction() as conn:
        user, state, error = get_settings_user(conn, auth)
        if error:
            return error
        limited = rate_problem(state, utcnow())
        if limited:
            return limited
        if not password_matches(user["hashed_password"], password):
            return failed(conn, user_id, state, 403)
        enabled = state["secret_encrypted"] is not None
        if action == "enable" and enabled:
            return problem(409, "二段階認証は既に有効です。画面を再読み込みしてください。")
        if action == "reset" and not enabled:
            return problem(409, "二段階認証は無効です。新規設定を選択してください。")
        if action == "reset" and recovery_ticket:
            # Only a session AND the password AND this scoped grant can resume
            # recovery registration. The grant can never disable MFA or log in.
            hashed = hash_challenge(recovery_ticket)
            grant = get_challenge(conn, user_id, hashed)
            if not valid_challenge(grant, user, {"recovery_reset", "reset"}, auth["sid"]):
                return problem(409, "復旧登録の許可が期限切れです。通常の認証コードで再試行してください。")
            if grant["kind"] == "reset":
                return setup_response(user_id, recovery_ticket, "reset", grant["pending_secret_encrypted"], grant["expires_at"])
            encrypted = mfa_cipher().encrypt(pyotp.random_base32().encode("ascii")).decode("ascii")
            delete_challenge(conn, user_id, "recovery_reset")
            put_challenge(conn, user_id, "reset", hashed, version, encrypted, grant["expires_at"], family_id=auth["sid"])
            return setup_response(user_id, recovery_ticket, "reset", encrypted, grant["expires_at"])
        if action == "reset":
            factor, _ = accept_factor(conn, user_id, state, code)
            if factor is None:
                return failed(conn, user_id, state, 403)
        token = secrets.token_urlsafe(32)
        encrypted = mfa_cipher().encrypt(pyotp.random_base32().encode("ascii")).decode("ascii")
        expiry = utcnow() + dt.timedelta(seconds=CHALLENGE_SECONDS)
        for kind in ("enable", "reset"):
            delete_challenge(conn, user_id, kind)
        put_challenge(conn, user_id, action, hash_challenge(token), version, encrypted, expiry, family_id=auth["sid"])
        return setup_response(user_id, token, action, encrypted, expiry)

def service_mfa_setup_confirm(auth, token, code):
    user_id = auth["user_id"]
    with transaction() as conn:
        user, state, error = get_settings_user(conn, auth)
        if error:
            return error
        challenge = get_challenge(conn, user_id, hash_challenge(token))
        if not valid_challenge(challenge, user, {"enable", "reset"}, auth["sid"]):
            return problem(409, "登録要求が無効または期限切れです。設定をやり直してください。")
        limited = rate_problem(state, utcnow())
        if limited:
            return limited
        enabled = state["secret_encrypted"] is not None
        if ((challenge["kind"] == "enable" and enabled)
                or (challenge["kind"] == "reset" and not enabled)):
            return problem(409, "認証設定が変更されています。再読み込みしてください。")
        encrypted = challenge["pending_secret_encrypted"]
        step = matching_step(encrypted, code)
        if step is None:
            return failed(conn, user_id, state, 403)
        codes = new_recovery_codes()
        set_mfa_secret(conn, user_id, encrypted, step)
        replace_recovery_codes(conn, user_id, [recovery_hash(c) for c in codes])
        invalidate_authentication(conn, user_id)
        return {"flag": True, "reauth_required": True, "recovery_codes": codes, "_user_id": user_id}

def service_mfa_action(auth, password, code, action):
    user_id = auth["user_id"]
    with transaction() as conn:
        user, state, error = get_settings_user(conn, auth)
        if error:
            return error
        limited = rate_problem(state, utcnow())
        if limited:
            return limited
        if not state["secret_encrypted"]:
            return problem(409, "二段階認証は無効です。")
        if not password_matches(user["hashed_password"], password):
            return failed(conn, user_id, state, 403)
        factor, step = accept_factor(conn, user_id, state, code)
        if factor is None:
            return failed(conn, user_id, state, 403)
        if action == "disable":
            set_mfa_secret(conn, user_id, None, -1)
            replace_recovery_codes(conn, user_id, [])
            result = {"flag": True, "reauth_required": True, "_user_id": user_id}
        else:
            codes = new_recovery_codes()
            replace_recovery_codes(conn, user_id, [recovery_hash(c) for c in codes])
            reset_failures(conn, user_id)
            result = {"flag": True, "reauth_required": True, "recovery_codes": codes, "_user_id": user_id}
        invalidate_authentication(conn, user_id)
        return result