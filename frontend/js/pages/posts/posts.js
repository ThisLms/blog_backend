'use strict';

async function initPostListPage() {
    const items = document.getElementById("post-list-items");
    const status = document.getElementById("post-list-status");
    const error = document.getElementById("post-list-error");
    const pagination = document.getElementById("post-list-pagination");
    const previous = document.getElementById("post-list-prev");
    const next = document.getElementById("post-list-next");
    const pageInfo = document.getElementById("post-list-page-info");
    const heading = document.getElementById("post-list-title");

    const pageSize = 5;
    const params = new URLSearchParams(location.search);
    const pageValue = params.get("page") ?? "1";
    const tagFilter = params.get("tag")?.trim() || "";

    function createPageUrl(page) {
        const url = new URL(location.href);
        url.searchParams.set("page", String(page));

        return url.pathname + url.search;
    }

    try {
        const page = Number(pageValue);

        if (!/^[1-9]\d*$/.test(pageValue) || !Number.isSafeInteger(page)) {
            throw new Error("ページ番号が正しくありません。");
        }

        if (tagFilter) {
            heading.textContent = `投稿一覧 · ${tagFilter}`;
        }

        const apiUrl = new URL("https://api.moonlog.dev/posts");
        apiUrl.searchParams.set("page", String(page));
        apiUrl.searchParams.set("page_size", String(pageSize));

        if (tagFilter) {
            apiUrl.searchParams.set("tag", tagFilter);
        }

        const response = await fetch(apiUrl);

        if (!response.ok) {
            throw new Error(
                `投稿一覧を取得できませんでした (${response.status})。`
            );
        }

        const data = await response.json();

        if (
            !data ||
            !Array.isArray(data.posts) ||
            data.posts.length > pageSize ||
            !Number.isSafeInteger(data.total) ||
            data.total < 0 ||
            !data.posts.every(post =>
                post &&
                Number.isSafeInteger(post.post_id) &&
                post.post_id > 0 &&
                typeof post.title === "string" &&
                typeof post.user_name === "string" &&
                typeof post.created_at === "string" &&
                Number.isInteger(post.views) &&
                post.views >= 0 &&
                Array.isArray(post.tags) &&
                post.tags.every(tag =>
                    tag &&
                    typeof tag.tag_name === "string"
                )
            )
        ) {
            throw new Error("投稿一覧のデータ形式が正しくありません。");
        }

        const totalPages = Math.max(1, Math.ceil(data.total / pageSize));

        if (page > totalPages) {
            location.replace(createPageUrl(totalPages));
            return;
        }

        if (data.posts.length === 0) {
            status.textContent = tagFilter
                ? "このタグの投稿はまだありません。"
                : "まだ投稿が登録されていません。";
            return;
        }

        const fragment = document.createDocumentFragment();

        for (const post of data.posts) {
            const article = document.createElement("article");
            article.className = "post-list-card";

            const author = document.createElement("span");
            author.className = "post-author";
            author.textContent = `投稿者 · ${post.user_name}`;

            const title = document.createElement("h3");
            const link = document.createElement("a");
            link.href = `/pages/posts/detail.html?post_id=${post.post_id}`;
            link.textContent = post.title;
            title.append(link);

            const info = document.createElement("div");
            info.className = "post-info";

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
            fragment.append(article);
        }

        items.replaceChildren(fragment);
        status.hidden = true;

        pageInfo.textContent =
            `${page} / ${totalPages} ページ · 全${data.total}件`;

        if (page > 1) {
            previous.href = createPageUrl(page - 1);
            previous.hidden = false;
        }

        if (page < totalPages) {
            next.href = createPageUrl(page + 1);
            next.hidden = false;
        }

        pagination.hidden = false;
    } catch (cause) {
        console.error(cause);
        status.hidden = true;
        error.textContent = cause instanceof TypeError
            ? "投稿一覧を読み込めませんでした。通信状況を確認してください。"
            : cause.message;
        error.hidden = false;
    }
}

initPostListPage();