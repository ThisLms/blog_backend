'use strict';

async function initAdminUsersPage() {
    const content = document.getElementById("admin-users-content");
    const status = document.getElementById("admin-users-status");
    const error = document.getElementById("admin-users-error");
    const message = document.getElementById("admin-users-message");
    const list = document.getElementById("admin-users-list");

    const searchForm = document.getElementById("admin-users-search");
    const searchInput = document.getElementById("admin-users-q");
    const searchButton =
        document.getElementById("admin-users-search-button");

    const pagination = document.getElementById("admin-users-pagination");
    const previous = document.getElementById("admin-users-prev");
    const next = document.getElementById("admin-users-next");
    const pageInfo = document.getElementById("admin-users-page-info");

    const detail = document.getElementById("admin-users-detail");
    const detailFields =
        document.getElementById("admin-users-detail-fields");
    const selfNote = document.getElementById("admin-users-self-note");
    const roleForm = document.getElementById("admin-users-role-form");
    const roleFields = document.getElementById("admin-users-role-fields");
    const authority = document.getElementById("admin-users-authority");

    const params = new URLSearchParams(location.search);
    const pageText = params.get("page") ?? "1";
    const page = Number(pageText);
    const query = (params.get("q") ?? "").trim();

    let busy = false;
    let selectedMember = null;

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
        searchInput.disabled = value;
        searchButton.disabled = value;

        for (const button of list.querySelectorAll("button")) {
            button.disabled = value;
        }

        roleFields.disabled =
            value || !selectedMember || selectedMember.is_self;
    }

    function pageUrl(value) {
        const url = new URL(location.href);
        url.searchParams.set("page", String(value));

        return url.pathname + url.search;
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

    function isMember(value) {
        return (
            value &&
            Number.isSafeInteger(value.user_id) &&
            value.user_id > 0 &&
            typeof value.login_id === "string" &&
            typeof value.user_name === "string" &&
            typeof value.email === "string" &&
            ["ADMIN", "USER"].includes(value.authority_name)
        );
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
            detail.hidden = true;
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

    async function loadDetail(userId) {
        const response = await authenticatedFetch(
            `/admin/users/${userId}`,
        );

        if (!response) {
            return false;
        }

        await requireSuccess(response);

        const member = await response.json();

        if (
            !isMember(member) ||
            member.user_id !== userId ||
            typeof member.is_self !== "boolean" ||
            ![null, 1, 2].includes(member.gender) ||
            (
                member.birthday !== null &&
                typeof member.birthday !== "string"
            ) ||
            (
                member.introduction !== null &&
                typeof member.introduction !== "string"
            ) ||
            (
                member.join_date !== null &&
                typeof member.join_date !== "string"
            ) ||
            !Number.isSafeInteger(member.post_count) ||
            member.post_count < 0
        ) {
            throw new Error("会員情報の形式が正しくありません。");
        }

        const genderLabels = {
            1: "男性",
            2: "女性",
        };

        const fields = [
            ["会員ID", String(member.user_id)],
            ["ログインID", member.login_id],
            ["表示名", member.user_name],
            ["メールアドレス", member.email],
            ["性別", genderLabels[member.gender] || "未設定"],
            ["生年月日", member.birthday || "未設定"],
            ["自己紹介", member.introduction || "未設定"],
            [
                "登録日",
                member.join_date
                    ? member.join_date.replace("T", " ")
                    : "未設定",
            ],
            ["投稿数", `${member.post_count}件`],
            [
                "現在の権限",
                member.authority_name === "ADMIN"
                    ? "管理者"
                    : "一般会員",
            ],
        ];

        const fragment = document.createDocumentFragment();

        for (const [label, value] of fields) {
            const row = createElement("div");

            row.append(
                createElement("dt", label),
                createElement("dd", value),
            );

            fragment.append(row);
        }

        detailFields.replaceChildren(fragment);

        selectedMember = member;
        authority.value = member.authority_name;
        selfNote.hidden = !member.is_self;
        roleFields.disabled = busy || member.is_self;
        detail.hidden = false;

        return true;
    }

    async function openDetail(userId) {
        if (busy) {
            return;
        }

        showError("");
        showMessage("");

        detail.hidden = true;
        selectedMember = null;
        setBusy(true);

        try {
            if (!(await loadDetail(userId))) {
                return;
            }
        } catch (cause) {
            console.error(cause);

            showError(
                cause instanceof TypeError
                    ? "会員情報を読み込めませんでした。通信状況を確認してください。"
                    : cause.message,
            );
        } finally {
            setBusy(false);
        }
    }

    async function loadUsers() {
        status.textContent = "会員情報を読み込んでいます。";
        status.hidden = false;

        const apiParams = new URLSearchParams({
            page: String(page),
        });

        if (query) {
            apiParams.set("q", query);
        }

        const response = await authenticatedFetch(
            `/admin/users?${apiParams}`,
        );

        if (!response) {
            status.hidden = true;
            return false;
        }

        await requireSuccess(response);

        const data = await response.json();

        if (
            !data ||
            !Array.isArray(data.users) ||
            data.users.length > 5 ||
            !data.users.every(isMember) ||
            !Number.isSafeInteger(data.total) ||
            data.total < 0
        ) {
            throw new Error("会員一覧の形式が正しくありません。");
        }

        const totalPages = Math.max(1, Math.ceil(data.total / 5));

        if (page > totalPages) {
            location.replace(pageUrl(totalPages));
            return false;
        }

        const fragment = document.createDocumentFragment();

        for (const member of data.users) {
            const row = createElement("tr");
            const nameCell = createElement("td");

            nameCell.append(
                createElement(
                    "span",
                    member.user_name,
                    "admin-users-member-name",
                ),
                createElement(
                    "span",
                    member.login_id,
                    "admin-users-member-id",
                ),
            );

            const actionCell = createElement("td");
            const detailButton = createElement("button", "詳細");

            detailButton.type = "button";
            detailButton.disabled = busy;

            detailButton.addEventListener("click", () => {
                openDetail(member.user_id);
            });

            actionCell.append(detailButton);

            row.append(
                createElement("td", String(member.user_id)),
                nameCell,
                createElement(
                    "td",
                    member.authority_name === "ADMIN"
                        ? "管理者"
                        : "一般会員",
                ),
                actionCell,
            );

            fragment.append(row);
        }

        list.replaceChildren(fragment);

        status.textContent = query
            ? "条件に一致する会員はいません。"
            : "会員は登録されていません。";

        status.hidden = data.users.length > 0;
        pagination.hidden = data.users.length === 0;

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

    searchInput.addEventListener("input", () => {
        searchInput.setCustomValidity("");
    });

    searchForm.addEventListener("submit", event => {
        if (busy) {
            event.preventDefault();
            return;
        }

        const value = searchInput.value.trim();

        if ([...value].length > 50) {
            event.preventDefault();

            searchInput.setCustomValidity(
                "検索語は50文字以内で入力してください。",
            );

            searchInput.reportValidity();
            return;
        }

        searchInput.setCustomValidity("");
        searchInput.value = value;
    });

    roleForm.addEventListener("submit", async event => {
        event.preventDefault();

        if (busy || !selectedMember || selectedMember.is_self) {
            return;
        }

        const member = selectedMember;
        const newAuthority = authority.value;

        showError("");
        showMessage("");

        if (!["ADMIN", "USER"].includes(newAuthority)) {
            showError("権限の指定が正しくありません。");
            return;
        }

        if (newAuthority === member.authority_name) {
            showMessage("権限は変更されていません。");
            return;
        }

        const roleLabel =
            newAuthority === "ADMIN" ? "管理者" : "一般会員";

        if (!confirm(
            `${member.login_id} の権限を「${roleLabel}」に変更しますか？`,
        )) {
            return;
        }

        setBusy(true);
        let saved = false;

        try {
            const response = await authenticatedFetch(
                `/admin/users/${member.user_id}/authority`,
                {
                    method: "PATCH",
                    headers: {
                        "Content-Type": "application/json",
                    },
                    body: JSON.stringify({
                        authority_name: newAuthority,
                        expected_authority_name: member.authority_name,
                    }),
                },
            );

            if (!response) {
                return;
            }

            await requireSuccess(response);
            saved = true;

            const result = await response.json();

            if (
                result?.user_id !== member.user_id ||
                result.authority_name !== newAuthority
            ) {
                throw new Error("更新結果の形式が正しくありません。");
            }

            if (!(await loadUsers())) {
                return;
            }

            if (!(await loadDetail(member.user_id))) {
                return;
            }

            showMessage("権限を更新しました。");
        } catch (cause) {
            console.error(cause);
            status.hidden = true;

            showError(
                saved
                    ? "権限は更新されましたが、表示を更新できませんでした。ページを再読み込みしてください。"
                    : cause instanceof TypeError
                        ? "通信に失敗しました。更新された可能性もあるため、会員情報を読み直してください。"
                        : cause.message,
            );
        } finally {
            setBusy(false);
        }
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
            page > 1_000_000
        ) {
            throw new Error("ページ番号が正しくありません。");
        }

        if ([...query].length > 50) {
            throw new Error("検索語は50文字以内で入力してください。");
        }

        searchInput.value = query;

        if (!(await loadUsers())) {
            return;
        }

        content.hidden = false;
    } catch (cause) {
        console.error(cause);
        status.hidden = true;

        showError(
            cause instanceof TypeError
                ? "会員一覧を読み込めませんでした。通信状況を確認してください。"
                : cause.message,
        );
    } finally {
        setBusy(false);
    }
}

initAdminUsersPage();