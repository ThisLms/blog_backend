import base64
import hashlib
import io
import os
import re
import secrets
import time

import pyotp
import qrcode
from cryptography.fernet import Fernet

def access_seconds():
    # Preserve the project's current one-minute test setting by default.
    value = int(os.environ.get("ACCESS_TOKEN_SECONDS", "60"))
    if not 30 <= value <= 900:
        raise ValueError("ACCESS_TOKEN_SECONDS must be between 30 and 900")
    return value

def validate_auth_config():
    required = {"HS256": 32, "HS384": 48, "HS512": 64}
    algorithm = os.environ["TOKEN_ALGORITHM"]
    if algorithm not in required:
        raise ValueError("TOKEN_ALGORITHM must be HS256, HS384 or HS512")
    if len(os.environ["TOKEN_KEY"].encode("utf-8")) < required[algorithm]:
        raise ValueError("TOKEN_KEY is too short for the configured algorithm")
    access_seconds()
    mfa_cipher()

def mfa_cipher():
    # JWT keyと共用しない。プロセスごとの生成もしない。
    return Fernet(os.environ["MFA_ENCRYPTION_KEY"].encode("ascii"))

def hash_challenge(value):
    return hashlib.sha256(value.encode("utf-8")).hexdigest()

def recovery_hash(value):
    normalized = value.replace("-", "").strip().upper()
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()

def new_recovery_codes():
    codes = []
    for _ in range(10):
        raw = secrets.token_hex(16).upper()
        codes.append("-".join(raw[i:i + 8] for i in range(0, 32, 8)))
    return codes

def matching_step(encrypted, code, last_step=-1, now=None):
    if not re.fullmatch(r"[0-9]{6}", code):
        return None
    secret = mfa_cipher().decrypt(encrypted.encode("ascii")).decode("ascii")
    totp = pyotp.TOTP(secret)
    step = int((time.time() if now is None else now) // totp.interval)
    # 最新の一致ステップを記録し、同じステップの再利用を拒否する。
    matches = [
        candidate
        for candidate in (step - 1, step)
        if candidate > last_step
        and candidate >= 0
        and secrets.compare_digest(totp.at(candidate * totp.interval), code)
    ]
    return max(matches) if matches else None

def enrollment_data(user_id, encrypted):
    secret = mfa_cipher().decrypt(encrypted.encode("ascii")).decode("ascii")
    uri = pyotp.TOTP(secret).provisioning_uri(
        name=f"user-{user_id}", issuer_name="MoonLog",
    )
    buffer = io.BytesIO()
    qrcode.make(uri).save(buffer, format="PNG")
    return {
        "secret": secret,
        "qr_data_url": "data:image/png;base64," + base64.b64encode(
            buffer.getvalue()
        ).decode("ascii"),
    }