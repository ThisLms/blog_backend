from app.repositories.post_repository import transaction,save_post,search_tag,save_tag,connect_post_tag,get_post_list,get_post_detail,get_post_author

def service_get_list(page=1, page_size=5, tag=None, is_notice=0):
    tag = tag.strip() if tag else None
    tag = tag or None

    result = get_post_list(
        page,
        page_size,
        tag,
        is_notice=is_notice,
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

    return {
        "post_id": post_id,
        "flag": True,
    }