from app.repositories.bookmark_repository import (
    transaction,
    lock_bookmark_user,
    get_bookmark_post,
    is_bookmarked,
    insert_bookmark,
    delete_bookmark,
    get_bookmark_list,
)


def service_bookmark(user_id, post_id, saved=None):
    with transaction() as conn:
        if not lock_bookmark_user(conn, user_id):
            return {
                "flag": False,
                "error_code": "USER_NOT_FOUND",
            }

        if not get_bookmark_post(conn, post_id):
            return {
                "flag": False,
                "error_code": "POST_NOT_FOUND",
            }

        current = is_bookmarked(conn, user_id, post_id)

        if saved is True:
            if not current:
                insert_bookmark(conn, user_id, post_id)

            current = True

        elif saved is False:
            delete_bookmark(conn, user_id, post_id)
            current = False

    return {
        "flag": True,
        "saved": current,
    }


def service_get_bookmarks(user_id, page):
    with transaction() as conn:
        if not lock_bookmark_user(conn, user_id):
            return {
                "flag": False,
                "error_code": "USER_NOT_FOUND",
            }

        result = get_bookmark_list(conn, user_id, page)

    posts = {}

    for row in result["rows"]:
        post_id = row["post_id"]

        if post_id not in posts:
            posts[post_id] = {
                "post_id": post_id,
                "title": row["title"],
                "user_name": row["user_name"],
                "views": row["views"],
                "is_notice": row["is_notice"],
                "created_at": row["created_at"],
                "saved_at": row["saved_at"],
                "tags": [],
            }

        if row["tag_id"] is not None:
            posts[post_id]["tags"].append({
                "tag_id": row["tag_id"],
                "tag_name": row["tag_name"],
            })

    return {
        "flag": True,
        "posts": list(posts.values()),
        "total": result["total"],
    }