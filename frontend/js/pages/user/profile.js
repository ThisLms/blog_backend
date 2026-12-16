"use strict";

async function initPublicProfilePage() {
    const status = document.getElementById("public-profile-status");
    const error = document.getElementById("public-profile-error");
    const content = document.getElementById("public-profile-content");

    const name = document.getElementById("public-profile-name");
    const introduction =
        document.getElementById("public-profile-introduction");
    const count = document.getElementById("public-profile-count");
    const items = document.getElementById("public-profile-posts");
    const empty = document.getElementById("public-profile-empty");

    const pagination =
        document.getElementById("public-profile-pagination");
    const previous = document.getElementById("public-profile-prev");
    const next = document.getElementById("public-profile-next");
    const pageInfo = document.getElementById("public-profile-page-info");

    const params = new URLSearchParams(location.search);
    const userIdText = params.get("user_id") || "";
    const pageText = params.get("page") ?? "1";

    const userId = Number(userIdText);
    const page = Number(pageText);
    const pageSize = 5;

    function pageUrl(value) {
        const query = new URLSearchParams({
            user_id: String(userId),
            page: String(value),
        });

        return "/pages/user/profile.html?" + query.toString();
    }

    function isPost(post) {
        return (
            post !== null
            && typeof post === "object"
            && Number.isSafeInteger(post.post_id)
            && post.post_id > 0
            && typeof post.title === "string"
            && Number.isSafeInteger(post.views)
            && post.views >= 0
            && typeof post.created_at === "string"
            && Array.isArray(post.tags)
            && post.tags.every(tag =>
                tag !== null
                && typeof tag === "object"
                && Number.isSafeInteger(tag.tag_id)
                && tag.tag_id > 0
                && typeof tag.tag_name === "string"
            )
        );
    }

    try {
        if (
            !/^[1-9]\d*$/.test(userIdText)
            || !Number.isSafeInteger(userId)
            || userId > 2_147_483_647
        ) {
            throw new Error("ユーザーIDが正しくありません。");
        }

        if (
            !/^[1-9]\d*$/.test(pageText)
            || !Number.isSafeInteger(page)
            || page > 1_000_000
        ) {
            throw new Error("ページ番号が正しくありません。");
        }

        const url = new URL(
            `https://api.moonlog.dev/users/${userId}`,
        );

        url.searchParams.set("page", String(page));

        const response = await fetch(url, {
            cache: "no-store",
        });

        if (response.status === 404) {
            throw new Error(
                "ユーザーが見つかりません。退会した可能性があります。",
            );
        }

        if (!response.ok) {
            throw new Error(
                `プロフィールを取得できませんでした (${response.status})。`,
            );
        }

        const data = await response.json();

        if (
            !data
            || !data.profile
            || data.profile.user_id !== userId
            || typeof data.profile.user_name !== "string"
            || !(
                data.profile.introduction === null
                || typeof data.profile.introduction === "string"
            )
            || !Number.isSafeInteger(data.total)
            || data.total < 0
            || data.page !== page
            || data.page_size !== pageSize
            || !Array.isArray(data.posts)
            || data.posts.length > pageSize
            || !data.posts.every(isPost)
            || new Set(data.posts.map(post => post.post_id)).size
            !== data.posts.length
        ) {
            throw new Error(
                "公開プロフィールのデータ形式が正しくありません。",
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

        const expectedCount = Math.min(
            pageSize,
            Math.max(0, data.total - (page - 1) * pageSize),
        );

        if (data.posts.length !== expectedCount) {
            throw new Error("投稿一覧の件数が一致しません。");
        }

        name.textContent = data.profile.user_name;

        const biography = data.profile.introduction || "";

        introduction.textContent = biography;
        introduction.hidden = biography.trim() === "";

        count.textContent = `一般投稿 · ${data.total}件`;

        const fragment = document.createDocumentFragment();

        for (const post of data.posts) {
            const article = document.createElement("article");
            article.className = "public-profile-post";

            const heading = document.createElement("h3");
            const link = document.createElement("a");

            const detailParams = new URLSearchParams({
                post_id: String(post.post_id),
                return_to: pageUrl(page),
            });

            link.href =
                "/pages/posts/detail.html?" + detailParams.toString();
            link.textContent = post.title;
            heading.append(link);

            const tags = document.createElement("ul");
            tags.className = "public-profile-tags";
            tags.setAttribute("aria-label", "投稿タグ");

            for (const tag of post.tags) {
                const item = document.createElement("li");
                const tagLink = document.createElement("a");

                const tagParams = new URLSearchParams({
                    tag: tag.tag_name,
                    page: "1",
                    sort: "latest",
                });

                tagLink.href =
                    "/pages/posts/posts.html?" + tagParams.toString();
                tagLink.className = "public-profile-tag";
                tagLink.textContent = tag.tag_name;
                tagLink.setAttribute(
                    "aria-label",
                    `${tag.tag_name}タグの投稿を表示`,
                );

                item.append(tagLink);
                tags.append(item);
            }

            const meta = document.createElement("p");
            meta.className = "public-profile-meta";

            const date = document.createElement("time");
            date.dateTime = post.created_at;
            date.textContent = post.created_at;

            const views = document.createElement("span");
            views.textContent = `views ${post.views}`;

            meta.append(date, views);
            article.append(heading);

            if (post.tags.length > 0) {
                article.append(tags);
            }

            article.append(meta);
            fragment.append(article);
        }

        items.replaceChildren(fragment);
        empty.hidden = data.total !== 0;

        previous.hidden = page <= 1;
        next.hidden = page >= totalPages;

        if (page > 1) {
            previous.href = pageUrl(page - 1);
        }

        if (page < totalPages) {
            next.href = pageUrl(page + 1);
        }

        pageInfo.textContent =
            `${page} / ${totalPages} ページ · 全${data.total}件`;

        pagination.hidden = data.total === 0;
        content.hidden = false;

        document.title = `${data.profile.user_name}のプロフィール | MoonLog`;
            
        void initializeProfileFollow(userId).catch(cause => {
            console.error(cause);

            const feedback = document.getElementById(
                "public-profile-follow-status",
            );

            feedback.textContent =
                "フォロー機能を読み込めませんでした。";
            feedback.hidden = false;
        });
    } catch (cause) {
        console.error(cause);

        content.hidden = true;
        error.textContent = cause instanceof TypeError
            ? "通信に失敗しました。時間をおいて再読み込みしてください。"
            : cause.message;
        error.hidden = false;
    } finally {
        status.hidden = true;
    }
}

initPublicProfilePage();

// 戻る・進むで復元した際も、公開設定や退会状態を再確認する。
window.addEventListener("pageshow", event => {
    if (event.persisted) {
        location.reload();
    }
});