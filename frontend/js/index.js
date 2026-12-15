'use strict';

function createPostCard(post) {
    const article = document.createElement("article");

    const author = document.createElement("a");
    author.className = "post-author post-author-link";
    author.textContent = `投稿者 · ${post.user_name}`;

    const authorParams = new URLSearchParams({
        user_id: String(post.user_id),
    });

    author.href =
        "/pages/user/profile.html?" + authorParams.toString();

    const title = document.createElement("h3");
    const link = document.createElement("a");

    const detailParams = new URLSearchParams({
        post_id: String(post.post_id),
        return_to: location.pathname + location.search,
    });

    link.href = `/pages/posts/detail.html?${detailParams.toString()}`;
    link.textContent = post.title;
    title.append(link);

    const info = document.createElement("div");
    info.className = "post-info";

    if (post.is_notice === 1) {
        const badge = document.createElement("span");
        badge.className = "post-notice-badge";
        badge.textContent = "お知らせ";
        info.append(badge);
    }

    for (const tag of post.tags) {
        const tagElement = document.createElement("span");
        tagElement.className = "tag";
        tagElement.textContent = tag.tag_name;
        info.append(tagElement);
    }

    const createdAt = document.createElement("time");
    createdAt.dateTime = post.created_at;
    createdAt.textContent = post.created_at;

    const views = document.createElement("span");
    views.textContent = `views ${post.views}`;

    info.append(createdAt, views);
    article.append(author, title, info);

    return article;
}

async function loadPostSection(
    apiUrl,
    listId,
    statusId,
    emptyMessage,
    failureMessage,
) {
    const list = document.getElementById(listId);
    const status = document.getElementById(statusId);

    try {
        const response = await fetch(apiUrl);

        if (!response.ok) {
            throw new Error(`投稿の取得に失敗しました (${response.status})`);
        }

        const data = await response.json();

        if (
            !data ||
            !Array.isArray(data.posts) ||
            !data.posts.every(post =>
                post &&
                Number.isSafeInteger(post.post_id) &&
                post.post_id > 0 &&
                typeof post.title === "string" &&
                typeof post.user_name === "string" &&
                typeof post.created_at === "string" &&
                Number.isInteger(post.views) &&
                Number.isSafeInteger(post.user_id) &&
                post.user_id > 0 &&
                post.user_id <= 2_147_483_647 &&
                post.views >= 0 &&
                [0, 1].includes(post.is_notice) &&
                Array.isArray(post.tags) &&
                post.tags.every(tag =>
                    tag && typeof tag.tag_name === "string"
                )
            )
        ) {
            throw new Error("投稿データの形式が正しくありません。");
        }

        list.replaceChildren();

        if (data.posts.length === 0) {
            status.textContent = emptyMessage;
            status.hidden = false;
            return;
        }

        const fragment = document.createDocumentFragment();

        for (const post of data.posts) {
            fragment.append(createPostCard(post));
        }

        list.append(fragment);
        status.hidden = true;
    } catch (error) {
        console.error(error);
        status.textContent = failureMessage;
        status.hidden = false;
    }
}

loadPostSection(
    "https://api.moonlog.dev/posts/notices",
    "notice-posts-list",
    "notice-posts-status",
    "現在、お知らせはありません。",
    "お知らせを取得できませんでした。時間をおいて再読み込みしてください。",
);

loadPostSection(
    "https://api.moonlog.dev/posts",
    "recent-posts-list",
    "recent-posts-status",
    "まだ投稿が登録されていません。",
    "投稿一覧を取得できませんでした。時間をおいて再読み込みしてください。",
);