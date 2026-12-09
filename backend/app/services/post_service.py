from app.repositories.post_repository import transaction,save_post,search_tag,save_tag,connect_post_tag,get_post_list,get_post_detail

def service_get_list(page=1, page_size=5, tag=None):
    tag = tag.strip() if tag else None
    tag = tag or None

    result = get_post_list(page, page_size, tag)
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

def service_post_register(data,user_id):
    # 입력 받은 값 검사
    if data.title.strip() == "" or data.content.strip() == "":
        return {
            "error_code" : "E015"
            ,"flag" : False
        }

    tags = [tag.strip() for tag in data.tags]
    tags = [tag for tag in tags if tag]

    for tag in tags:
        if len(tag) > 10:
            return {
                "error_code": "E015",
                "flag": False,
            }

    # 트랜젝션 시작
    with transaction() as conn:
        # 1. 댓글 저장
        post_id = save_post(conn,data,user_id)

        # 2. 태그 저장 (검색 후 태그가 존재하면 그 태그 사용)
        ## 2_1 태그 검색
        id_tags = []

        for tag in tags:
            # 태그 수만큼 반복하면서 검색
            result = search_tag(conn,tag)

            if result is not None :
                # 반환 받은 태그 아이디를 태그 아이디 배열에 저장
                id_tags.append(result["tag_id"])
            else :
                # 중복되는 태그가 없는 경우에는 태그 새로 등록 후 배열에 저장
                tag_id = save_tag(conn,tag)
                id_tags.append(tag_id)

        # 3. 게시글 - 태그 연결
        for tag in set(id_tags):
            connect_post_tag(conn,post_id,tag)

    return {
        "post_id" : post_id
        ,"flag" : True
    }