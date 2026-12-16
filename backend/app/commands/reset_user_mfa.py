"""Last-resort server-console recovery. No HTTP bypass endpoint exists."""
import argparse

from app.repositories.auth_repository import transaction
from app.repositories.mfa_repository import (
    get_auth_user, get_mfa_state, create_mfa_state,
    set_mfa_secret, replace_recovery_codes, invalidate_authentication,
)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--login-id", required=True)
    args = parser.parse_args()
    expected = f"RESET {args.login_id}"
    if input(f"Type {expected} to disable MFA and invalidate all sessions: ") != expected:
        raise SystemExit("Cancelled")
    with transaction() as conn:
        user = get_auth_user(conn, login_id=args.login_id, lock=True)
        if not user:
            raise SystemExit("Account not found")
        user_id = user["user_id"]
        if get_mfa_state(conn, user_id, lock=True) is None:
            create_mfa_state(conn, user_id)
        set_mfa_secret(conn, user_id, None, -1)
        replace_recovery_codes(conn, user_id, [])
        invalidate_authentication(conn, user_id)
    print("MFA disabled; all sessions invalidated. Password login is now required.")


if __name__ == "__main__":
    main()