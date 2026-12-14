"use strict";

async function initBookmarkListPage() {
    const items = document.getElementById("bookmark-list-items");
    const status = document.getElementById("post-list-status");
    const error = document.getElementById("post-list-error");
    const pagination = document.getElementById("bookmark-pagination");
    const previous = document.getElementById("bookmark-prev");
    const next = document.getElementById("bookmark-next");
    const pageInfo = document.getElementById("post-list-page-info");

    const pageSize = 5;
    const pageText =
        new URLSearchParams(location.search).get("page") ?? "1";
    const page = Number(pageText);

    function pageUrl(value) {
        const url = new URL(location.href);
        url.searchParams.set("page", String(value));

        return url.pathname + url.search;
    }

    try {
        if (
            !/^[1-9]\d*$/.test(pageText)
            || !Number.isSafeInteger(page)
            || page > 1_000_000
        ) {
            throw new Error("ページ番号が正しくありません。");
        }

        if (!(await requireAuth())) {
            return;
        }

        const params = new URLSearchParams({
            page: String(page),
        });

        const response = await requestMoonlogBookmark(
            `/bookmarks?${params.toString()}`,
        );

        if (response === null) {
            return;
        }

        if (!response.ok) {
            throw new Error(
                await readMoonlogBookmarkError(response),
            );
        }

        const data = await response.json();

        if (
            !data
            || !Array.isArray(data.posts)
            || data.posts.length > pageSize
            || !Number.isSafeInteger(data.total)
            || data.total < 0
            || !data.posts.every(post =>
                post
                && Number.isSafeInteger(post.post_id)
                && post.post_id > 0
                && typeof post.title === "string"
                && typeof post.user_name === "string"
                && typeof post.created_at === "string"
                && typeof post.saved_at === "string"
                && Number.isInteger(post.views)
                && post.views >= 0
                && [0, 1].includes(post.is_notice)
                && Array.isArray(post.tags)
                && post.tags.every(tag =>
                    tag && typeof tag.tag_name === "string"
                )
            )
        ) {
            throw new Error(
                "ブックマークのデータ形式が正しくありません。",
            );
        }

        const totalPages = Math.max(
            1,
            Math.ceil(data.total / pageSize),
        );

        if (page > totalPages) {
            location.replace(pageUrl(totalPages));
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

            const detailParams = new URLSearchParams({
                post_id: String(post.post_id),
                return_to: location.pathname + location.search,
            });

            link.href =
                `/pages/posts/detail.html?${detailParams.toString()}`;
            link.textContent = post.title;
            title.append(link);

            const info = document.createElement("div");
            info.className = "post-info";

            if (post.is_notice === 1) {
                const notice = document.createElement("span");
                notice.className = "tag";
                notice.textContent = "お知らせ";
                info.append(notice);
            }

            for (const tag of post.tags) {
                const chip = document.createElement("span");
                chip.className = "tag";
                chip.textContent = tag.tag_name;
                info.append(chip);
            }

            const createdAt = document.createElement("time");
            createdAt.dateTime = post.created_at;
            createdAt.textContent = `公開 ${post.created_at}`;

            const savedAt = document.createElement("time");
            savedAt.dateTime = post.saved_at;
            savedAt.textContent =
                `保存 ${post.saved_at.replace("T", " ")}`;

            const views = document.createElement("span");
            views.textContent = `views ${post.views}`;

            info.append(createdAt, savedAt, views);
            article.append(author, title, info);
            fragment.append(article);
        }

        items.replaceChildren(fragment);

        if (data.posts.length === 0) {
            status.textContent =
                "まだブックマークはありません。"
                + "投稿詳細の保存ボタンから追加できます。";
            return;
        }

        status.hidden = true;

        pageInfo.textContent =
            `${page} / ${totalPages} ページ · 全${data.total}件`;

        previous.hidden = page <= 1;
        next.hidden = page >= totalPages;

        if (page > 1) {
            previous.href = pageUrl(page - 1);
        }

        if (page < totalPages) {
            next.href = pageUrl(page + 1);
        }

        pagination.hidden = false;
    } catch (cause) {
        console.error(cause);

        status.hidden = true;
        error.textContent = cause instanceof TypeError
            ? "ブックマークを読み込めませんでした。通信状況を確認してください。"
            : cause.message;
        error.hidden = false;
    }
}

window.addEventListener("pageshow", event => {
    if (event.persisted) {
        location.reload();
    }
});

initBookmarkListPage();