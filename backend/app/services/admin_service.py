from app.repositories.user_repository import repository_get_profile

def service_get_admin(user_id):
    profile = repository_get_profile(user_id)

    if profile is None:
        return {
            "error_code": "USER_NOT_FOUND",
            "flag": False,
        }

    if profile["authority_name"] != "ADMIN":
        return {
            "error_code": "ADMIN_REQUIRED",
            "flag": False,
        }

    return {
        "flag": True,
        "admin": {
            "user_name": profile["user_name"],
            "authority_name": profile["authority_name"],
        },
    }