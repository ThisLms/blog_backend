import json


DETAIL_KEYS = {
    "USER_AUTHORITY_CHANGED": {"before", "after"},
    "NOTICE_CREATED": set(),
    "NOTICE_UPDATED": {"fields"},
    "NOTICE_DELETED": {"owner_user_id"},
    "NOTICE_STATUS_CHANGED": {"before", "after"},
    "NOTICE_OWNER_CHANGED": {
        "before_user_id",
        "after_user_id",
    },
    "POST_DELETED": {"owner_user_id"},
}


def is_valid_id(value):
    return (
        type(value) is int
        and 1 <= value <= 2_147_483_647
    )


def validate_activity_details(action_name, target_type, details):
    if action_name not in DETAIL_KEYS:
        raise ValueError("未対応の操作記録です。")

    if (
        not isinstance(details, dict)
        or set(details) != DETAIL_KEYS[action_name]
    ):
        raise ValueError("操作記録の項目が正しくありません。")

    expected_type = (
        "user"
        if action_name == "USER_AUTHORITY_CHANGED"
        else "post"
    )

    if target_type != expected_type:
        raise ValueError("操作記録の対象種別が正しくありません。")

    if action_name == "USER_AUTHORITY_CHANGED":
        if not all(
            details[key] in ("ADMIN", "USER")
            for key in ("before", "after")
        ):
            raise ValueError("権限の記録が正しくありません。")

    elif action_name == "NOTICE_STATUS_CHANGED":
        if not all(
            type(details[key]) is int
            and details[key] in (0, 1)
            for key in ("before", "after")
        ):
            raise ValueError("投稿区分の記録が正しくありません。")

    elif action_name == "NOTICE_OWNER_CHANGED":
        if not all(
            is_valid_id(details[key])
            for key in ("before_user_id", "after_user_id")
        ):
            raise ValueError("引き継ぎ先の記録が正しくありません。")

    elif action_name in {"NOTICE_DELETED", "POST_DELETED"}:
        if not is_valid_id(details["owner_user_id"]):
            raise ValueError("投稿者の記録が正しくありません。")

    elif action_name == "NOTICE_UPDATED":
        fields = details["fields"]

        if (
            not isinstance(fields, list)
            or not fields
            or not all(
                field in ("title", "content", "tags")
                for field in fields
            )
            or len(fields) != len(set(fields))
        ):
            raise ValueError("保存項目の記録が正しくありません。")


def insert_admin_activity(
    conn,
    actor_user_id,
    action_name,
    target_type,
    target_id,
    details=None,
):
    cursor = None
    details = {} if details is None else details

    if (
        not is_valid_id(actor_user_id)
        or not is_valid_id(target_id)
    ):
        raise ValueError("操作記録のIDが正しくありません。")

    validate_activity_details(
        action_name,
        target_type,
        details,
    )

    try:
        cursor = conn.cursor()

        sql = """
            INSERT INTO admin_activity_logs (
                actor_user_id,
                action_name,
                target_type,
                target_id,
                details,
                created_at
            )
            VALUES (
                %s,
                %s,
                %s,
                %s,
                %s,
                UTC_TIMESTAMP(6)
            );
        """

        cursor.execute(sql, (
            actor_user_id,
            action_name,
            target_type,
            target_id,
            json.dumps(details, ensure_ascii=True),
        ))

    finally:
        if cursor is not None:
            cursor.close()


def get_admin_activity_list(
    conn,
    page,
    action,
    actor_user_id,
):
    cursor = None

    try:
        cursor = conn.cursor()

        conditions = "1 = 1"
        parameters = []

        if action is not None:
            conditions += " AND action_name = %s"
            parameters.append(action)

        if actor_user_id is not None:
            conditions += " AND actor_user_id = %s"
            parameters.append(actor_user_id)

        count_sql = f"""
            SELECT COUNT(*) AS total
            FROM admin_activity_logs
            WHERE {conditions};
        """

        cursor.execute(count_sql, tuple(parameters))
        total = cursor.fetchone()["total"]

        list_sql = f"""
            SELECT
                log_id,
                actor_user_id,
                action_name,
                target_type,
                target_id,
                details,
                created_at
            FROM admin_activity_logs
            WHERE {conditions}
            ORDER BY created_at DESC, log_id DESC
            LIMIT %s OFFSET %s;
        """

        cursor.execute(
            list_sql,
            (*parameters, 5, (page - 1) * 5),
        )

        return {
            "logs": cursor.fetchall(),
            "total": total,
        }

    finally:
        if cursor is not None:
            cursor.close()