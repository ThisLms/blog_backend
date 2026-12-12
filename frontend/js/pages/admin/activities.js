'use strict';

async function initAdminActivitiesPage() {
    const content = document.getElementById("admin-activities-content");
    const status = document.getElementById("admin-activities-status");
    const error = document.getElementById("admin-activities-error");
    const list = document.getElementById("admin-activities-list");

    const searchForm = document.getElementById("admin-activities-search");
    const actionInput = document.getElementById("admin-activities-action");
    const actorInput = document.getElementById("admin-activities-actor");

    const pagination =
        document.getElementById("admin-activities-pagination");
    const previous = document.getElementById("admin-activities-prev");
    const next = document.getElementById("admin-activities-next");
    const pageInfo =
        document.getElementById("admin-activities-page-info");

    const ACTION_LABELS = {
        USER_AUTHORITY_CHANGED: "会員権限変更",
        NOTICE_CREATED: "お知らせ作成",
        NOTICE_UPDATED: "お知らせ保存",
        NOTICE_DELETED: "お知らせ削除",
        NOTICE_STATUS_CHANGED: "投稿区分変更",
        NOTICE_OWNER_CHANGED: "お知らせ引き継ぎ",
        POST_DELETED: "一般投稿削除",
    };

    const ROLE_LABELS = {
        ADMIN: "管理者",
        USER: "一般会員",
    };

    const FIELD_LABELS = {
        title: "タイトル",
        content: "本文",
        tags: "タグ",
    };

    const formatter = new Intl.DateTimeFormat("ja-JP", {
        timeZone: "Asia/Tokyo",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23",
    });

    const params = new URLSearchParams(location.search);
    const pageText = params.get("page") ?? "1";
    const page = Number(pageText);
    const action = params.get("action") ?? "";
    const actorText = (params.get("actor_user_id") ?? "").trim();

    let busy = false;

    function isId(value) {
        return (
            Number.isSafeInteger(value) &&
            value > 0 &&
            value <= 2_147_483_647
        );
    }

    function isActorText(value) {
        return (
            value === "" ||
            (
                /^[1-9]\d*$/.test(value) &&
                isId(Number(value))
            )
        );
    }

    function isAction(value) {
        return value === "" || Object.hasOwn(ACTION_LABELS, value);
    }

    function setBusy(value) {
        busy = value;

        for (const control of searchForm.querySelectorAll(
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

    function describeDetails(log) {
        const details = log.details;

        switch (log.action_name) {
            case "USER_AUTHORITY_CHANGED":
                if (
                    !Object.hasOwn(ROLE_LABELS, details.before) ||
                    !Object.hasOwn(ROLE_LABELS, details.after)
                ) {
                    break;
                }

                return (
                    `${ROLE_LABELS[details.before]} → ` +
                    ROLE_LABELS[details.after]
                );

            case "NOTICE_CREATED":
                return "お知らせを作成しました。";

            case "NOTICE_UPDATED":
                if (
                    !Array.isArray(details.fields) ||
                    details.fields.length === 0 ||
                    !details.fields.every(field =>
                        Object.hasOwn(FIELD_LABELS, field)
                    )
                ) {
                    break;
                }

                return "保存項目: " + details.fields
                    .map(field => FIELD_LABELS[field])
                    .join("・");

            case "NOTICE_STATUS_CHANGED":
                if (
                    ![0, 1].includes(details.before) ||
                    ![0, 1].includes(details.after)
                ) {
                    break;
                }

                return (
                    `${details.before === 1 ? "お知らせ" : "一般投稿"}` +
                    " → " +
                    `${details.after === 1 ? "お知らせ" : "一般投稿"}`
                );

            case "NOTICE_OWNER_CHANGED":
                if (
                    !isId(details.before_user_id) ||
                    !isId(details.after_user_id)
                ) {
                    break;
                }

                return (
                    `投稿者の会員ID: ${details.before_user_id}` +
                    ` → ${details.after_user_id}`
                );

            case "NOTICE_DELETED":
            case "POST_DELETED":
                if (!isId(details.owner_user_id)) {
                    break;
                }

                return `削除時の投稿者: 会員ID ${details.owner_user_id}`;
        }

        throw new Error("操作記録の詳細形式が正しくありません。");
    }

    function isLog(log) {
        return (
            log &&
            typeof log.log_id === "string" &&
            /^[1-9]\d*$/.test(log.log_id) &&
            isId(log.actor_user_id) &&
            isId(log.target_id) &&
            Object.hasOwn(ACTION_LABELS, log.action_name) &&
            log.target_type === (
                log.action_name === "USER_AUTHORITY_CHANGED"
                    ? "user"
                    : "post"
            ) &&
            log.details !== null &&
            typeof log.details === "object" &&
            !Array.isArray(log.details) &&
            typeof log.created_at === "string" &&
            Number.isFinite(Date.parse(log.created_at))
        );
    }

    async function authenticatedFetch(path) {
        function send() {
            const token = sessionStorage.getItem("access_token");

            return fetch(`https://api.moonlog.dev${path}`, {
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

    async function loadRecords() {
        const apiParams = new URLSearchParams({
            page: String(page),
        });

        if (action) {
            apiParams.set("action", action);
        }

        if (actorText) {
            apiParams.set("actor_user_id", actorText);
        }

        const response = await authenticatedFetch(
            `/admin/activities?${apiParams}`,
        );

        if (!response) {
            return false;
        }

        if (!response.ok) {
            const data = await response.json().catch(() => null);

            throw new Error(
                typeof data?.detail === "string"
                    ? data.detail
                    : `操作履歴を取得できませんでした (${response.status})。`,
            );
        }

        const data = await response.json();

        if (
            !data ||
            !Array.isArray(data.logs) ||
            data.logs.length > 5 ||
            !data.logs.every(isLog) ||
            !Number.isSafeInteger(data.total) ||
            data.total < 0
        ) {
            throw new Error("操作履歴の形式が正しくありません。");
        }

        // 詳細も全件確認してから画面を変更する
        const descriptions = data.logs.map(describeDetails);
        const totalPages = Math.max(1, Math.ceil(data.total / 5));

        if (page > totalPages) {
            location.replace(pageUrl(totalPages));
            return false;
        }

        const fragment = document.createDocumentFragment();

        data.logs.forEach((log, index) => {
            const row = createElement(
                "li",
                undefined,
                "activity-card",
            );

            const heading = createElement(
                "div",
                undefined,
                "activity-heading",
            );

            heading.append(
                createElement(
                    "span",
                    ACTION_LABELS[log.action_name],
                    "activity-action",
                ),
                createElement(
                    "span",
                    `記録ID: ${log.log_id}`,
                    "activity-log-id",
                ),
            );

            const meta = createElement(
                "div",
                undefined,
                "activity-meta",
            );

            meta.append(
                createElement(
                    "span",
                    `実行者の会員ID: ${log.actor_user_id}`,
                ),
                createElement(
                    "span",
                    `対象: ${
                        log.target_type === "user" ? "会員" : "投稿"
                    } ID ${log.target_id}`,
                ),
            );

            const time = createElement(
                "time",
                formatter.format(new Date(log.created_at)),
                "activity-time",
            );

            time.dateTime = log.created_at;

            row.append(
                heading,
                meta,
                createElement(
                    "p",
                    descriptions[index],
                    "activity-description",
                ),
                time,
            );

            fragment.append(row);
        });

        list.replaceChildren(fragment);

        status.textContent = "条件に一致する操作履歴はありません。";
        status.hidden = data.logs.length > 0;
        pagination.hidden = data.logs.length === 0;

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

    searchForm.addEventListener("submit", event => {
        event.preventDefault();

        if (busy) {
            return;
        }

        const selectedAction = actionInput.value;
        const selectedActor = actorInput.value.trim();

        if (
            !isAction(selectedAction) ||
            !isActorText(selectedActor)
        ) {
            error.textContent = "絞り込み条件が正しくありません。";
            error.hidden = false;
            return;
        }

        const search = new URLSearchParams();

        if (selectedAction) {
            search.set("action", selectedAction);
        }

        if (selectedActor) {
            search.set("actor_user_id", selectedActor);
        }

        const query = search.toString();

        location.href =
            "./activities.html" + (query ? `?${query}` : "");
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
            !isAction(action) ||
            !isActorText(actorText)
        ) {
            throw new Error("絞り込み条件が正しくありません。");
        }

        actionInput.value = action;
        actorInput.value = actorText;

        if (!(await loadRecords())) {
            status.hidden = true;
            return;
        }

        content.hidden = false;
    } catch (cause) {
        console.error(cause);
        status.hidden = true;

        error.textContent = cause instanceof TypeError
            ? "操作履歴を読み込めませんでした。通信状況を確認してください。"
            : cause.message;

        error.hidden = false;
    } finally {
        setBusy(false);
    }
}

initAdminActivitiesPage();