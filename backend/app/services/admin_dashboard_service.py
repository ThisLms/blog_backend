from app.repositories.admin_repository import transaction
from app.repositories.user_repository import repository_get_profile
from app.repositories.admin_dashboard_repository import (
    get_dashboard_counts,
    get_dashboard_recent_users,
    get_dashboard_recent_posts,
)


def service_get_admin_dashboard(user_id):
    with transaction() as conn:
        profile = repository_get_profile(user_id, conn=conn)

        if profile is None:
            return {
                "flag": False,
                "error_code": "ACTOR_NOT_FOUND",
            }

        if profile["authority_name"] != "ADMIN":
            return {
                "flag": False,
                "error_code": "ADMIN_REQUIRED",
            }

        result = {
            "summary": get_dashboard_counts(conn),
            "recent_users": get_dashboard_recent_users(conn),
            "recent_posts": get_dashboard_recent_posts(conn),
        }

    return {
        "flag": True,
        "result": result,
    }