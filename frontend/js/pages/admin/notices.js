'use strict';

async function initAdminNoticesPage() {
    const content = document.getElementById("admin-notices-content");
    const status = document.getElementById("admin-notices-status");
    const error = document.getElementById("admin-notices-error");
    const message = document.getElementById("admin-notices-message");
    const list = document.getElementById("admin-notices-list");

    const searchForm = document.getElementById("admin-notices-search");
    const kindInput = document.getElementById("admin-notices-kind");
    const typeInput = document.getElementById("admin-notices-search-type");
    const queryInput = document.getElementById("admin-notices-q");

    const pagination = document.getElementById("admin-notices-pagination");
    const previous = document.getElementById("admin-notices-prev");
    const next = document.getElementById("admin-notices-next");
    const pageInfo = document.getElementById("admin-notices-page-info");

    const ownerPanel =
        document.getElementById("admin-notices-owner-panel");
    const ownerDescription =
        document.getElementById("admin-notices-owner-description");
    const ownerForm = document.getElementById("admin-notices-owner-form");
    const ownerInput = document.getElementById("admin-notices-owner-id");

    const params = new URLSearchParams(location.search);
    const pageText = params.get("page") ?? "1";
    const page = Number(pageText);
    const kind = params.get("kind") ?? "notice";
    const searchType = params.get("search_type") ?? "title";
    const query = (params.get("q") ?? "").trim();

    let busy = false;
    let selectedPost = null;

    function showError(text) {
        error.textContent = text;
        error.hidden = !text;
    }

    function showMessage(text) {
        message.textContent = text;
        message.hidden = !text;
    }

    function setBusy(value) {
        busy = value;

        for (const control of content.querySelectorAll(
            "button, input, select",
        )) {
            control.disabled = value;
        }
    }

    function createElement(tag, text, className) {
        const element = document.createElement(tag);

        if (text !== undefined) {
            element.textContent = text;
        }

        if (className) {
            element.className = className;
        }

        return element;
    }

    function pageUrl(value) {
        const url = new URL(location.href);
        url.searchParams.set("page", String(value));
        return url.pathname + url.search;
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
            if (!(await requireAuth())) {
                return null;
            }

            response = await send();
        }

        if (response.status === 401) {
            sessionStorage.removeItem("access_token");
            sessionStorage.removeItem("user_info");
            location.href = "/pages/auth/login.html";
            return null;
        }

        if (response.status === 403) {
            content.hidden = true;
            ownerPanel.hidden = true;
        }

        return response;
    }

    async function requireSuccess(response) {
        if (response.ok) {
            return;
        }

        const data = await response.json().catch(() => null);

        throw new Error(
            typeof data?.detail === "string"
                ? data.detail
                : `処理に失敗しました (${response.status})。`,
        );
    }

    async function executeAction(method, path, payload, confirmation) {
        if (busy || !confirm(confirmation)) {
            return;
        }

        showError("");
        showMessage("");
        setBusy(true);

        let saved = false;

        try {
            const options = {method};

            if (payload !== undefined) {
                options.headers = {
                    "Content-Type": "application/json",
                };
                options.body = JSON.stringify(payload);
            }

            const response = await authenticatedFetch(path, options);

            if (!response) {
                return;
            }

            await requireSuccess(response);
            saved = true;

            // 削除の204も含むため、レスポンス本文は読み込まない
            selectedPost = null;
            ownerPanel.hidden = true;

            if (!(await loadPosts())) {
                return;
            }

            showMessage("処理が完了しました。");
        } catch (cause) {
            console.error(cause);
            status.hidden = true;

            showError(
                saved
                    ? "処理は完了しましたが、一覧を更新できませんでした。再読み込みしてください。"
                    : cause instanceof TypeError
                        ? "通信に失敗しました。処理済みの可能性もあるため、一覧を確認してください。"
                        : cause.message,
            );
        } finally {
            setBusy(false);
        }
    }

    function createCard(post) {
        const article = createElement(
            "article",
            undefined,
            "admin-notice-card",
        );

        const author = createElement(
            "span",
            `投稿者 · ${post.user_name}（ID: ${post.user_id}）`,
            "post-author",
        );

        const title = createElement("h3");
        const link = createElement("a", post.title);
        const detailParams = new URLSearchParams({
            post_id: String(post.post_id),
            return_to: location.pathname + location.search,
        });

        link.href = `/pages/posts/detail.html?${detailParams.toString()}`;
        title.append(link);

        const info = createElement("div", undefined, "post-info");
        info.append(createElement(
            "span",
            post.is_notice === 1 ? "お知らせ" : "一般投稿",
        ));

        const date = createElement("time", post.created_at);
        date.dateTime = post.created_at;
        info.append(date);

        const actions = createElement(
            "div",
            undefined,
            "admin-notice-actions",
        );

        if (post.is_notice === 1) {
            const edit = createElement("a", "編集");
            edit.href =
                `../posts/post.html?admin=1&post_id=${post.post_id}`;

            const transfer = createElement("button", "引き継ぎ");
            transfer.type = "button";

            transfer.addEventListener("click", () => {
                if (busy) {
                    return;
                }

                selectedPost = post;
                ownerInput.value = "";
                ownerDescription.textContent =
                    `${post.title} ／ 現在の投稿者: ${post.user_name}` +
                    `（ID: ${post.user_id}）`;
                ownerPanel.hidden = false;
                ownerInput.focus();
            });

            const remove = createElement(
                "button",
                "削除",
                "admin-notice-delete",
            );
            remove.type = "button";

            remove.addEventListener("click", () => {
                executeAction(
                    "DELETE",
                    `/admin/posts/${post.post_id}`,
                    undefined,
                    `「${post.title}」を削除します。復元できません。よろしいですか？`,
                );
            });

            actions.append(edit, transfer, remove);
        }

        const changeStatus = createElement(
            "button",
            post.is_notice === 1
                ? "一般投稿に変更"
                : "お知らせに変更",
        );
        changeStatus.type = "button";

        changeStatus.addEventListener("click", () => {
            executeAction(
                "PATCH",
                `/admin/posts/${post.post_id}/notice`,
                {
                    is_notice: post.is_notice === 0,
                    expected_is_notice: post.is_notice,
                },
                `「${post.title}」の区分を変更します。` +
                "投稿者は維持されます。よろしいですか？",
            );
        });

        actions.append(changeStatus);
        article.append(author, title, info, actions);

        return article;
    }

    async function loadPosts() {
        status.textContent = "読み込み中です。";
        status.hidden = false;

        const apiParams = new URLSearchParams({
            page: String(page),
            kind,
            search_type: searchType,
        });

        if (query) {
            apiParams.set("q", query);
        }

        const response = await authenticatedFetch(
            `/admin/posts?${apiParams}`,
        );

        if (!response) {
            status.hidden = true;
            return false;
        }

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
                Number.isSafeInteger(post.user_id) &&
                post.user_id > 0 &&
                typeof post.title === "string" &&
                typeof post.user_name === "string" &&
                typeof post.created_at === "string" &&
                [0, 1].includes(post.is_notice)
            )
        ) {
            throw new Error("投稿一覧の形式が正しくありません。");
        }

        const totalPages = Math.max(1, Math.ceil(data.total / 5));

        if (page > totalPages) {
            location.replace(pageUrl(totalPages));
            return false;
        }

        const fragment = document.createDocumentFragment();

        for (const post of data.posts) {
            fragment.append(createCard(post));
        }

        list.replaceChildren(fragment);

        status.textContent = "条件に一致する投稿はありません。";
        status.hidden = data.posts.length > 0;

        pagination.hidden = data.posts.length === 0;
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

        return true;
    }

    queryInput.addEventListener("input", () => {
        queryInput.setCustomValidity("");
    });

    searchForm.addEventListener("submit", event => {
        if (busy) {
            event.preventDefault();
            return;
        }

        const value = queryInput.value.trim();

        if ([...value].length > 100) {
            event.preventDefault();
            queryInput.setCustomValidity(
                "検索語は100文字以内で入力してください。",
            );
            queryInput.reportValidity();
            return;
        }

        queryInput.setCustomValidity("");
        queryInput.value = value;
    });

    ownerForm.addEventListener("submit", event => {
        event.preventDefault();

        if (busy || !selectedPost) {
            return;
        }

        const idText = ownerInput.value;
        const userId = Number(idText);

        if (
            !/^[1-9]\d*$/.test(idText) ||
            !Number.isSafeInteger(userId) ||
            userId > 2_147_483_647
        ) {
            showError("会員IDが正しくありません。");
            return;
        }

        if (userId === selectedPost.user_id) {
            showMessage("現在の投稿者と同じ会員です。");
            return;
        }

        executeAction(
            "PATCH",
            `/admin/posts/${selectedPost.post_id}/owner`,
            {
                user_id: userId,
                expected_user_id: selectedPost.user_id,
            },
            `会員ID ${userId} の管理者に投稿を引き継ぎますか？`,
        );
    });

    setBusy(true);

    try {
        if (!(await requireAuth())) {
            status.hidden = true;
            return;
        }

        if (
            !/^[1-9]\d*$/.test(pageText) ||
            !Number.isSafeInteger(page) ||
            page > 1_000_000 ||
            !["notice", "normal"].includes(kind) ||
            !["title", "author"].includes(searchType) ||
            [...query].length > 100
        ) {
            throw new Error("検索条件が正しくありません。");
        }

        kindInput.value = kind;
        typeInput.value = searchType;
        queryInput.value = query;

        if (!(await loadPosts())) {
            return;
        }

        content.hidden = false;
    } catch (cause) {
        console.error(cause);
        status.hidden = true;

        showError(cause instanceof TypeError
            ? "一覧を読み込めませんでした。通信状況を確認してください。"
            : cause.message);
    } finally {
        setBusy(false);
    }
}

initAdminNoticesPage();