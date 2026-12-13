'use strict';

async function initMyPostsPage() {
    const list = document.getElementById("my-posts-list");
    const status = document.getElementById("my-posts-status");
    const error = document.getElementById("my-posts-error");
    const pagination = document.getElementById("my-posts-pagination");
    const previous = document.getElementById("my-posts-prev");
    const next = document.getElementById("my-posts-next");
    const pageInfo = document.getElementById("my-posts-page-info");

    const pageText = new URLSearchParams(location.search).get("page") ?? "1";
    const page = Number(pageText);

    let busy = false;

    function pageUrl(value) {
        const url = new URL(location.href);
        url.searchParams.set("page", String(value));

        return url.pathname + url.search;
    }

    function showError(message) {
        error.textContent = message;
        error.hidden = !message;
    }

    function setBusy(value) {
        busy = value;

        for (const button of list.querySelectorAll("button")) {
            button.disabled = value;
        }
    }

    async function authenticatedFetch(path, options = {}) {
        function send() {
            const headers = new Headers(options.headers);

            headers.set(
                "Authorization",
                `Bearer ${sessionStorage.getItem("access_token")}`,
            );

            return fetch(`https://api.moonlog.dev${path}`, {
                ...options,
                headers,
                cache: "no-store",
            });
        }

        let response = await send();

        if (response.status === 401) {
            if (!(await requireAuth())) return null;
            response = await send();
        }

        if (response.status === 401) {
            sessionStorage.removeItem("access_token");
            sessionStorage.removeItem("user_info");
            location.href = "/pages/auth/login.html";
            return null;
        }

        return response;
    }

    async function requireSuccess(response) {
        if (response.ok) return;

        const data = await response.json().catch(() => null);

        if (typeof data?.detail === "string") {
            throw new Error(data.detail);
        }

        throw new Error(`処理に失敗しました (${response.status})。`);
    }

    async function deletePost(postId) {
        if (busy) return;

        if (!confirm("この投稿を削除します。よろしいですか？")) {
            return;
        }

        setBusy(true);
        showError("");

        try {
            const response = await authenticatedFetch(`/posts/${postId}`, {
                method: "DELETE",
            });

            if (!response) return;

            await requireSuccess(response);

            try {
                await loadPosts();
            } catch (cause) {
                console.error(cause);
                status.hidden = true;
                list.replaceChildren();

                showError(
                    "削除は完了しましたが、一覧を更新できませんでした。再読み込みしてください。",
                );
            }
        } catch (cause) {
            console.error(cause);
            showError(cause.message || "投稿を削除できませんでした。");
        } finally {
            setBusy(false);
        }
    }

    function createPostCard(post) {
        const article = document.createElement("article");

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
            badge.className = "tag";
            badge.textContent = "お知らせ";
            info.append(badge);
        }

        for (const tag of post.tags) {
            const chip = document.createElement("span");
            chip.className = "tag";
            chip.textContent = tag.tag_name;
            info.append(chip);
        }

        const createdAt = document.createElement("time");
        createdAt.dateTime = post.created_at;
        createdAt.textContent = post.created_at;

        const views = document.createElement("span");
        views.textContent = `views ${post.views}`;

        info.append(createdAt, views);

        const actions = document.createElement("div");
        actions.className = "my-posts-actions";

        const edit = document.createElement("a");
        edit.className = "my-post-edit";
        edit.href = `/pages/posts/post.html?post_id=${post.post_id}`;
        edit.textContent = "編集";

        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "my-post-delete";
        remove.textContent = "削除";
        remove.disabled = busy;

        remove.addEventListener("click", () => {
            deletePost(post.post_id);
        });

        actions.append(edit, remove);
        article.append(title, info, actions);

        return article;
    }

    async function loadPosts() {
        status.textContent = "読み込み中です。";
        status.hidden = false;
        pagination.hidden = true;

        const response = await authenticatedFetch(
            `/users/me/posts?page=${page}`,
        );

        if (!response) return;

        await requireSuccess(response);

        const data = await response.json();

        if (
            !data ||
            !Array.isArray(data.posts) ||
            data.posts.length > 5 ||
            !Number.isSafeInteger(data.total) ||
            data.total < 0 ||
            !data.posts.every(post =>
                post &&
                Number.isSafeInteger(post.post_id) &&
                post.post_id > 0 &&
                typeof post.title === "string" &&
                typeof post.created_at === "string" &&
                Number.isInteger(post.views) &&
                post.views >= 0 &&
                [0, 1].includes(post.is_notice) &&
                Array.isArray(post.tags) &&
                post.tags.every(tag =>
                    tag && typeof tag.tag_name === "string"
                )
            )
        ) {
            throw new Error("投稿一覧の形式が正しくありません。");
        }

        const totalPages = Math.max(1, Math.ceil(data.total / 5));

        if (page > totalPages) {
            location.replace(pageUrl(totalPages));
            return;
        }

        const fragment = document.createDocumentFragment();

        for (const post of data.posts) {
            fragment.append(createPostCard(post));
        }

        list.replaceChildren(fragment);

        if (data.posts.length === 0) {
            status.textContent = "まだ投稿していません。";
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
    }

    try {
        if (
            !/^[1-9]\d*$/.test(pageText) ||
            !Number.isSafeInteger(page) ||
            page > 1_000_000
        ) {
            throw new Error("ページ番号が正しくありません。");
        }

        if (!(await requireAuth())) return;

        await loadPosts();
    } catch (cause) {
        console.error(cause);
        status.hidden = true;
        showError(cause.message || "投稿一覧を取得できませんでした。");
    }
}

initMyPostsPage();