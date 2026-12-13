'use strict';

async function initAdminDashboardPage() {
    const content =
        document.getElementById("admin-dashboard-content");
    const status =
        document.getElementById("admin-dashboard-status");
    const error =
        document.getElementById("admin-dashboard-error");
    const refresh =
        document.getElementById("admin-dashboard-refresh");
    const updated =
        document.getElementById("admin-dashboard-updated");

    const usersList =
        document.getElementById("dashboard-recent-users");
    const postsList =
        document.getElementById("dashboard-recent-posts");
    const usersEmpty =
        document.getElementById("dashboard-users-empty");
    const postsEmpty =
        document.getElementById("dashboard-posts-empty");

    let busy = false;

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

    function isCount(value) {
        return Number.isSafeInteger(value) && value >= 0;
    }

    function isDateText(value) {
        return value === null || typeof value === "string";
    }

    function isDashboard(data) {
        if (
            !data ||
            !data.summary ||
            !Array.isArray(data.recent_users) ||
            !Array.isArray(data.recent_posts)
        ) {
            return false;
        }

        const summary = data.summary;

        return (
            isCount(summary.user_count) &&
            isCount(summary.admin_count) &&
            isCount(summary.normal_post_count) &&
            isCount(summary.notice_count) &&
            summary.admin_count <= summary.user_count &&
            data.recent_users.length <= 5 &&
            data.recent_users.length <= summary.user_count &&
            data.recent_posts.length <= 5 &&
            data.recent_posts.length <=
                summary.normal_post_count + summary.notice_count &&
            data.recent_users.every(user =>
                user &&
                Number.isSafeInteger(user.user_id) &&
                user.user_id > 0 &&
                typeof user.login_id === "string" &&
                typeof user.user_name === "string" &&
                typeof user.join_date === "string" &&
                ["ADMIN", "USER"].includes(user.authority_name)
            ) &&
            data.recent_posts.every(post =>
                post &&
                Number.isSafeInteger(post.post_id) &&
                post.post_id > 0 &&
                Number.isSafeInteger(post.user_id) &&
                post.user_id > 0 &&
                typeof post.title === "string" &&
                typeof post.user_name === "string" &&
                [0, 1].includes(post.is_notice) &&
                isDateText(post.created_at)
            )
        );
    }

    function appendDate(parent, value) {
        if (!value) {
            parent.append(createElement(
                "span",
                "登録日未設定",
                "dashboard-meta",
            ));
            return;
        }

        const time = createElement(
            "time",
            value.replace("T", " "),
            "dashboard-meta",
        );

        time.dateTime = value;
        parent.append(time);
    }

    function renderUsers(users) {
        const fragment = document.createDocumentFragment();

        for (const user of users) {
            const row = createElement(
                "li",
                undefined,
                "dashboard-row",
            );

            const heading = createElement(
                "div",
                undefined,
                "dashboard-item-heading",
            );

            const link = createElement("a", user.user_name);
            const search = new URLSearchParams({
                q: user.login_id,
            });

            link.href = `./users.html?${search}`;

            const badge = createElement(
                "span",
                user.authority_name === "ADMIN"
                    ? "管理者"
                    : "一般会員",
                "dashboard-badge",
            );

            heading.append(link, badge);

            row.append(
                heading,
                createElement(
                    "span",
                    `ログインID: ${user.login_id}`,
                    "dashboard-meta",
                ),
            );

            appendDate(row, user.join_date);
            fragment.append(row);
        }

        usersList.replaceChildren(fragment);
        usersEmpty.hidden = users.length > 0;
    }

    function renderPosts(posts) {
        const fragment = document.createDocumentFragment();

        for (const post of posts) {
            const row = createElement(
                "li",
                undefined,
                "dashboard-row",
            );

            const heading = createElement(
                "div",
                undefined,
                "dashboard-item-heading",
            );

            const link = createElement("a", post.title);
            const detailParams = new URLSearchParams({
                post_id: String(post.post_id),
                return_to: location.pathname + location.search,
            });

            link.href = `/pages/posts/detail.html?${detailParams.toString()}`;

            const badge = createElement(
                "span",
                post.is_notice === 1 ? "お知らせ" : "一般投稿",
                post.is_notice === 1
                    ? "dashboard-badge dashboard-badge-notice"
                    : "dashboard-badge",
            );

            heading.append(link, badge);

            row.append(
                heading,
                createElement(
                    "span",
                    `投稿者: ${post.user_name}`,
                    "dashboard-meta",
                ),
            );

            appendDate(row, post.created_at);
            fragment.append(row);
        }

        postsList.replaceChildren(fragment);
        postsEmpty.hidden = posts.length > 0;
    }

    async function requestDashboard() {
        function send() {
            const token = sessionStorage.getItem("access_token");

            return fetch("https://api.moonlog.dev/admin/dashboard", {
                headers: {
                    Authorization: `Bearer ${token}`,
                },
                cache: "no-store",
            });
        }

        let response = await send();

        if (response.status === 401) {
            if (!(await requireAuth())) {
                content.hidden = true;
                return null;
            }

            response = await send();
        }

        if (response.status === 401) {
            content.hidden = true;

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

    async function loadDashboard(checkInitialAuth = false) {
        if (busy) {
            return false;
        }

        busy = true;
        refresh.disabled = true;
        error.textContent = "";
        error.hidden = true;
        status.textContent = "運営情報を読み込んでいます。";
        status.hidden = false;

        try {
            if (checkInitialAuth && !(await requireAuth())) {
                content.hidden = true;
                return false;
            }

            const response = await requestDashboard();

            if (!response) {
                return false;
            }

            if (!response.ok) {
                const data = await response.json().catch(() => null);

                throw new Error(
                    typeof data?.detail === "string"
                        ? data.detail
                        : `運営情報を取得できませんでした (${response.status})。`,
                );
            }

            const data = await response.json();

            // 全体を検証してから表示を書き換える
            if (!isDashboard(data)) {
                throw new Error("運営情報の形式が正しくありません。");
            }

            const summary = data.summary;

            document.getElementById("dashboard-user-count").textContent =
                summary.user_count.toLocaleString("ja-JP");

            document.getElementById("dashboard-admin-count").textContent =
                summary.admin_count.toLocaleString("ja-JP");

            document.getElementById("dashboard-post-count").textContent =
                summary.normal_post_count.toLocaleString("ja-JP");

            document.getElementById("dashboard-notice-count").textContent =
                summary.notice_count.toLocaleString("ja-JP");

            renderUsers(data.recent_users);
            renderPosts(data.recent_posts);

            updated.textContent =
                "最終取得: " +
                new Date().toLocaleString("ja-JP") +
                "（この端末の時刻）";

            content.hidden = false;
            return true;

        } catch (cause) {
            console.error(cause);

            error.textContent = cause instanceof TypeError
                ? "運営情報を取得できませんでした。通信状況を確認してください。"
                : cause.message;

            error.hidden = false;
            return false;

        } finally {
            busy = false;
            refresh.disabled = false;
            status.hidden = true;
        }
    }

    refresh.addEventListener("click", () => {
        loadDashboard();
    });

    await loadDashboard(true);
}

initAdminDashboardPage();