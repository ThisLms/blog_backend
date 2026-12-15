from app.repositories.post_repository import (
    transaction
    ,save_post
    ,search_tag
    ,save_tag
    ,connect_post_tag
    ,get_post_list
    ,get_post_detail
    ,get_post_author
    ,get_post_for_change
    ,get_post_tag_names
    ,update_post_content
    ,delete_post_tag_links
    ,delete_post_record
    )
from app.repositories.admin_activity_repository import insert_admin_activity

def can_change_owned_post(conn, post, user_id):
    if post["user_id"] != user_id:
        return False

    if post["is_notice"] == 1:
        author = get_post_author(conn, user_id)

        return (
            author is not None
            and author["authority_name"] == "ADMIN"
        )

    return True

def service_get_list(
    page=1,
    page_size=5,
    tag=None,
    is_notice=0,
    user_id=None,
    search_type="keyword",
    q=None,
    sort="latest",
):
    tag = tag.strip() if tag else None
    tag = tag or None

    result = get_post_list(
        page=page,
        page_size=page_size,
        tag=tag,
        is_notice=is_notice,
        user_id=user_id,
        search_type=search_type,
        q=q,
        sort=sort,
    )

    posts = {}

    for row in result["rows"]:
        post_id = row["post_id"]

        if post_id not in posts:
            posts[post_id] = {
                "user_id": row["user_id"],
                "post_id": post_id,
                "user_name": row["user_name"],
                "title": row["title"],
                "views": row["views"],
                "is_notice": row["is_notice"],
                "created_at": row["created_at"],
                "tags": [],
            }

        if row["tag_id"] is not None:
            posts[post_id]["tags"].append({
                "tag_id": row["tag_id"],
                "tag_name": row["tag_name"],
            })

    return {
        "result": list(posts.values()),
        "total": result["total"],
        "not_exist_flag": not posts,
    }

def service_get_post_detail(post_id):
    result = get_post_detail(post_id)

    if not result:
        return None

    post = result[0]

    return {
        "post_id": post["post_id"],
        "user_id": post["user_id"],
        "user_name": post["user_name"],
        "title": post["title"],
        "content": post["content"],
        "views": post["views"],
        "is_notice": post["is_notice"],
        "created_at": post["created_at"],
        "updated_at": post["updated_at"],
        "tags": [
            {
                "tag_id": row["tag_id"],
                "tag_name": row["tag_name"],
            }
            for row in result
            if row["tag_id"] is not None
        ],
    }

def service_post_register(data, user_id):
    if data.title.strip() == "" or data.content.strip() == "":
        return {
            "error_code": "E015",
            "flag": False,
        }

    tags = [tag.strip() for tag in data.tags]
    tags = [tag for tag in tags if tag]

    for tag in tags:
        if len(tag) > 10:
            return {
                "error_code": "E015",
                "flag": False,
            }

    with transaction() as conn:
        author = get_post_author(conn, user_id)

        if author is None:
            return {
                "error_code": "USER_NOT_FOUND",
                "flag": False,
            }

        if data.is_notice and author["authority_name"] != "ADMIN":
            return {
                "error_code": "NOTICE_FORBIDDEN",
                "flag": False,
            }

        post_id = save_post(conn, data, user_id)

        id_tags = []

        for tag in tags:
            result = search_tag(conn, tag)

            if result is not None:
                id_tags.append(result["tag_id"])
            else:
                tag_id = save_tag(conn, tag)
                id_tags.append(tag_id)

        for tag_id in set(id_tags):
            connect_post_tag(conn, post_id, tag_id)

        if data.is_notice:
            insert_admin_activity(
                conn,
                user_id,
                "NOTICE_CREATED",
                "post",
                post_id,
            )

    return {
        "post_id": post_id,
        "flag": True,
    }

def service_get_post_editor(post_id, user_id):
    with transaction() as conn:
        post = get_post_for_change(conn, post_id)

        if post is None:
            return {
                "flag": False
                ,"error_code": "E009"
                }

        if not can_change_owned_post(conn, post, user_id):
            return {
                "flag": False
                ,"error_code": "E007"
                }

        return {
            "flag": True,
            "post": {
                "post_id": post["post_id"],
                "title": post["title"],
                "content": post["content"],
                "tags": get_post_tag_names(conn, post_id),
            },
        }

def service_update_post(post_id, data, user_id):
    title = data.title.strip()
    content = data.content

    if not title or not content.strip():
        return {
            "flag": False
            ,"error_code": "E015"
            }

    tags = [tag.strip() for tag in data.tags]
    tags = [tag for tag in tags if tag]

    if any(len(tag) > 10 for tag in tags):
        return {
            "flag": False
            ,"error_code": "E016"
            }

    with transaction() as conn:
        post = get_post_for_change(conn, post_id)

        if post is None:
            return {
                "flag": False
                ,"error_code": "E009"
                }

        if not can_change_owned_post(conn, post, user_id):
            return {
                "flag": False
                ,"error_code": "E007"
                }

        update_post_content(conn, post_id, title, content)

        tag_ids = set()

        for tag in tags:
            existing = search_tag(conn, tag)

            if existing is not None:
                tag_id = existing["tag_id"]
            else:
                tag_id = save_tag(conn, tag)

            tag_ids.add(tag_id)

        delete_post_tag_links(conn, post_id)

        for tag_id in tag_ids:
            connect_post_tag(conn, post_id, tag_id)

        if post["is_notice"] == 1:
            insert_admin_activity(
                conn,
                user_id,
                "NOTICE_UPDATED",
                "post",
                post_id,
                {
                    "fields": ["title", "content", "tags"],
                },
            )

    return {
        "flag": True
        ,"post_id": post_id
        }


def service_delete_post(post_id, user_id):
    with transaction() as conn:
        post = get_post_for_change(conn, post_id)

        if post is None:
            return {
                "flag": False
                ,"error_code": "E009"
                }

        if not can_change_owned_post(conn, post, user_id):
            return {
                "flag": False
                ,"error_code": "E007"
                }

        delete_post_record(conn, post_id)

        if post["is_notice"] == 1:
            insert_admin_activity(
                conn,
                user_id,
                "NOTICE_DELETED",
                "post",
                post_id,
                {
                    "owner_user_id": post["user_id"],
                },
            )

    return {
        "flag": True
        }