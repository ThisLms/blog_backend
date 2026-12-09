'use strict';

async function initMyPostsPage() {
    const list = document.getElementById("my-posts-list");
    const status = document.getElementById("my-posts-status");
    const error = document.getElementById("my-posts-error");
    const pagination = document.getElementById("my-posts-pagination");
    const previous = document.getElementById("my-posts-prev");
    const next = document.getElementById("my-posts-next");
    const pageInfo = document.getElementById("my-posts-page-info");

    const dialog = document.getElementById("my-post-edit-dialog");
    const form = document.getElementById("my-post-edit-form");
    const titleInput = document.getElementById("my-post-edit-title-input");
    const tagsInput = document.getElementById("my-post-edit-tags");
    const contentInput = document.getElementById("my-post-edit-content");
    const editError = document.getElementById("my-post-edit-error");
    const saveButton = document.getElementById("my-post-edit-save");
    const cancelButton = document.getElementById("my-post-edit-cancel");

    let editingPostId = null;
    let busy = false;

    const pageText = new URLSearchParams(location.search).get("page") ?? "1";
    const page = Number(pageText);

    function pageUrl(value) {
        const url = new URL(location.href);
        url.searchParams.set("page", String(value));
        return url.pathname + url.search;
    }

    function showError(element, message) {
        element.textContent = message;
        element.hidden = !message;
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
        const message = typeof data?.detail === "string"
            ? data.detail
            : `処理に失敗しました (${response.status})。`;

        throw new Error(message);
    }

    function setBusy(value) {
        busy = value;

        for (const button of list.querySelectorAll("button")) {
            button.disabled = value;
        }

        saveButton.disabled = value;
        cancelButton.disabled = value;
    }

    async function openEditor(postId) {
        if (busy) return;

        setBusy(true);
        showError(error, "");

        try {
            const response = await authenticatedFetch(`/posts/${postId}/edit`);
            if (!response) return;

            await requireSuccess(response);
            const post = await response.json();

            if (
                post.post_id !== postId ||
                typeof post.title !== "string" ||
                typeof post.content !== "string" ||
                !Array.isArray(post.tags) ||
                !post.tags.every(tag => typeof tag === "string")
            ) {
                throw new Error("投稿データの形式が正しくありません。");
            }

            editingPostId = postId;
            titleInput.value = post.title;
            contentInput.value = post.content;
            tagsInput.value = post.tags.join(", ");
            showError(editError, "");
            dialog.showModal();
        } catch (cause) {
            console.error(cause);
            showError(error, "投稿の編集情報を取得できませんでした。");
        } finally {
            setBusy(false);
        }
    }

    async function deletePost(postId) {
        if (busy) return;

        if (!confirm("この投稿とコメントを削除します。よろしいですか？")) {
            return;
        }

        setBusy(true);
        showError(error, "");

        try {
            const response = await authenticatedFetch(`/posts/${postId}`, {
                method: "DELETE",
            });
            if (!response) return;

            await requireSuccess(response);

            // 削除後の件数で一覧とページ数を再取得
            try {
                await loadPosts();
            } catch (cause) {
                console.error(cause);
                status.hidden = true;
                list.replaceChildren();
                showError(
                    error,
                    "削除は完了しましたが、一覧を更新できませんでした。再読み込みしてください。",
                );
            }
        } catch (cause) {
            console.error(cause);
            showError(error, cause.message || "投稿を削除できませんでした。");
        } finally {
            setBusy(false);
        }
    }

    async function loadPosts() {
        status.hidden = false;
        status.textContent = "読み込み中です。";
        pagination.hidden = true;

        const response = await authenticatedFetch(`/users/me/posts?page=${page}`);
        if (!response) return;

        await requireSuccess(response);
        const data = await response.json();

        if (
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
            const article = document.createElement("article");

            const title = document.createElement("h3");
            const link = document.createElement("a");
            link.href = `/pages/posts/detail.html?post_id=${post.post_id}`;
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

            const date = document.createElement("time");
            date.dateTime = post.created_at;
            date.textContent = post.created_at;

            const views = document.createElement("span");
            views.textContent = `views ${post.views}`;
            info.append(date, views);

            const actions = document.createElement("div");
            actions.className = "my-posts-actions";

            const edit = document.createElement("button");
            edit.type = "button";
            edit.textContent = "編集";
            edit.disabled = busy;
            edit.addEventListener("click", () => openEditor(post.post_id));

            const remove = document.createElement("button");
            remove.type = "button";
            remove.className = "my-post-delete";
            remove.textContent = "削除";
            remove.disabled = busy;
            remove.addEventListener("click", () => deletePost(post.post_id));

            actions.append(edit, remove);
            article.append(title, info, actions);
            fragment.append(article);
        }

        list.replaceChildren(fragment);

        if (data.posts.length === 0) {
            status.textContent = "まだ投稿していません。";
            return;
        }

        status.hidden = true;
        pageInfo.textContent = `${page} / ${totalPages} ページ · 全${data.total}件`;

        previous.hidden = page <= 1;
        next.hidden = page >= totalPages;

        if (page > 1) previous.href = pageUrl(page - 1);
        if (page < totalPages) next.href = pageUrl(page + 1);

        pagination.hidden = false;
    }

    cancelButton.addEventListener("click", () => dialog.close());

    dialog.addEventListener("cancel", event => {
        if (busy) event.preventDefault();
    });

    form.addEventListener("submit", async event => {
        event.preventDefault();
        if (busy || editingPostId === null) return;

        const title = titleInput.value.trim();
        const content = contentInput.value;
        const tagMap = new Map();

        for (const value of tagsInput.value.split(/[,，]/)) {
            const tag = value.trim();
            const key = tag.toLowerCase();

            if (tag && !tagMap.has(key)) tagMap.set(key, tag);
        }

        const tags = [...tagMap.values()];

        if (!title || [...title].length > 100 || !content.trim()) {
            showError(editError, "タイトルは1〜100文字、本文は必須です。");
            return;
        }

        if (tags.length > 5 || tags.some(tag => [...tag].length > 10)) {
            showError(editError, "タグは最大5個、各10文字以内です。");
            return;
        }

        setBusy(true);
        showError(editError, "");

        try {
            const response = await authenticatedFetch(
                `/posts/${editingPostId}`,
                {
                    method: "PATCH",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify({title, content, tags}),
                },
            );
            if (!response) return;

            await requireSuccess(response);
            dialog.close();

            try {
                await loadPosts();
            } catch (cause) {
                console.error(cause);
                showError(error, "保存しましたが一覧を更新できませんでした。再読み込みしてください。");
            }
        } catch (cause) {
            console.error(cause);
            showError(editError, cause.message || "投稿を保存できませんでした。");
        } finally {
            setBusy(false);
        }
    });

    try {
        if (!/^[1-9]\d*$/.test(pageText) || page > 1_000_000) {
            throw new Error("ページ番号が正しくありません。");
        }

        if (!(await requireAuth())) return;
        await loadPosts();
    } catch (cause) {
        console.error(cause);
        status.hidden = true;
        showError(error, cause.message || "投稿一覧を取得できませんでした。");
    }
}

initMyPostsPage();