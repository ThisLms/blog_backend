import json
from datetime import timezone

from app.repositories.admin_repository import transaction
from app.repositories.user_repository import repository_get_profile
from app.repositories.admin_activity_repository import (
    get_admin_activity_list,
)


def service_get_admin_activities(
    user_id,
    page,
    action,
    actor_user_id,
):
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

        result = get_admin_activity_list(
            conn,
            page,
            action,
            actor_user_id,
        )

        logs = []

        for row in result["logs"]:
            record = dict(row)
            details = record["details"]

            if isinstance(details, (str, bytes, bytearray)):
                details = json.loads(details)

            if not isinstance(details, dict):
                raise RuntimeError("操作記録の形式が正しくありません。")

            # BIGINTの精度をJavaScriptで失わないよう文字列にする
            record["log_id"] = str(record["log_id"])
            record["details"] = details

            # このテーブルの日時はINSERT時にUTCで保存している
            record["created_at"] = record["created_at"].replace(
                tzinfo=timezone.utc,
            )

            logs.append(record)

    return {
        "flag": True,
        "result": {
            "logs": logs,
            "total": result["total"],
        },
    }