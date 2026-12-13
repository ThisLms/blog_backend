'use strict';

async function initAdminPostsPage() {
    const content = document.getElementById("admin-posts-content");
    const status = document.getElementById("admin-posts-status");
    const error = document.getElementById("admin-posts-error");
    const message = document.getElementById("admin-posts-message");
    const list = document.getElementById("admin-posts-list");

    const searchForm = document.getElementById("admin-posts-search");
    const typeInput = document.getElementById("admin-posts-search-type");
    const queryInput = document.getElementById("admin-posts-q");

    const pagination = document.getElementById("admin-posts-pagination");
    const previous = document.getElementById("admin-posts-prev");
    const next = document.getElementById("admin-posts-next");
    const pageInfo = document.getElementById("admin-posts-page-info");

    const params = new URLSearchParams(location.search);
    const pageText = params.get("page") ?? "1";
    const page = Number(pageText);
    const searchType = params.get("search_type") ?? "title";
    const query = (params.get("q") ?? "").trim();

    let busy = false;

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

    async function deletePost(post) {
        if (busy) {
            return;
        }

        if (!confirm(
            `「${post.title}」を削除します。` +
            `投稿者: ${post.user_name}。` +
            "削除した投稿は復元できません。よろしいですか？",
        )) {
            return;
        }

        showError("");
        showMessage("");
        setBusy(true);

        let deleted = false;

        try {
            const response = await authenticatedFetch(
                `/admin/posts/${post.post_id}?kind=normal`,
                {
                    method: "DELETE",
                },
            );

            if (!response) {
                return;
            }

            await requireSuccess(response);
            deleted = true;

            // 204レスポンスにはJSON本文がない
            if (!(await loadPosts())) {
                return;
            }

            showMessage("投稿を削除しました。");
        } catch (cause) {
            console.error(cause);
            status.hidden = true;

            showError(
                deleted
                    ? "投稿は削除されましたが、一覧を更新できませんでした。再読み込みしてください。"
                    : cause instanceof TypeError
                        ? "通信に失敗しました。削除済みの可能性もあるため、一覧を確認してください。"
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
            "admin-post-card",
        );

        const author = createElement(
            "span",
            `投稿者 · ${post.user_name}（ID: ${post.user_id}）`,
            "post-author",
        );

        const detailParams = new URLSearchParams({
            post_id: String(post.post_id),
            return_to: location.pathname + location.search,
        });

        const detailUrl = `/pages/posts/detail.html?${detailParams.toString()}`;

        const title = createElement("h3");
        const titleLink = createElement("a", post.title);

        titleLink.href = detailUrl;
        title.append(titleLink);

        const info = createElement("div", undefined, "post-info");

        for (const tag of post.tags) {
            info.append(createElement(
                "span",
                tag.tag_name,
                "tag",
            ));
        }

        if (post.created_at) {
            const date = createElement("time", post.created_at);
            date.dateTime = post.created_at;
            info.append(date);
        } else {
            info.append(createElement("span", "登録日未設定"));
        }

        info.append(createElement(
            "span",
            `views ${post.views ?? 0}`,
        ));

        const actions = createElement(
            "div",
            undefined,
            "admin-post-actions",
        );

        const detailLink = createElement("a", "詳細");
        detailLink.href = detailUrl;

        const remove = createElement("button", "削除");
        remove.type = "button";
        remove.disabled = busy;

        remove.addEventListener("click", () => {
            deletePost(post);
        });

        actions.append(detailLink, remove);
        article.append(author, title, info, actions);

        return article;
    }

    async function loadPosts() {
        status.textContent = "読み込み中です。";
        status.hidden = false;

        const apiParams = new URLSearchParams({
            page: String(page),
            kind: "normal",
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
                post.is_notice === 0 &&
                (
                    post.created_at === null ||
                    typeof post.created_at === "string"
                ) &&
                (
                    post.views === null ||
                    (
                        Number.isInteger(post.views) &&
                        post.views >= 0
                    )
                ) &&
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
            return false;
        }

        const fragment = document.createDocumentFragment();

        for (const post of data.posts) {
            fragment.append(createCard(post));
        }

        list.replaceChildren(fragment);

        status.textContent = query
            ? "条件に一致する一般投稿はありません。"
            : "一般投稿は登録されていません。";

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
            !["title", "author", "keyword"].includes(searchType) ||
            [...query].length > 100
        ) {
            throw new Error("検索条件が正しくありません。");
        }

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

initAdminPostsPage();