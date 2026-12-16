"use strict";

async function initFollowingPage() {
    const status = document.getElementById("following-status");
    const error = document.getElementById("following-error");
    const items = document.getElementById("following-items");

    const pagination =
        document.getElementById("following-pagination");
    const previous = document.getElementById("following-prev");
    const next = document.getElementById("following-next");
    const pageInfo =
        document.getElementById("following-page-info");

    const params = new URLSearchParams(location.search);
    const pageText = params.get("page") ?? "1";
    const page = Number(pageText);
    const pageSize = 5;

    function pageUrl(value) {
        return "/pages/user/following.html?"
            + new URLSearchParams({
                page: String(value),
            }).toString();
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

        const response = await requestMoonlogFollow(
            `/follows?page=${page}`,
        );

        if (response === null) {
            return;
        }

        if (!response.ok) {
            throw new Error(
                await readMoonlogFollowError(response),
            );
        }

        const data = await response.json();

        if (
            !data
            || !Number.isSafeInteger(data.total)
            || data.total < 0
            || data.page !== page
            || data.page_size !== pageSize
            || !Array.isArray(data.users)
            || data.users.length > pageSize
            || !data.users.every(user =>
                user !== null
                && typeof user === "object"
                && Number.isSafeInteger(user.user_id)
                && user.user_id > 0
                && user.user_id <= 2_147_483_647
                && typeof user.user_name === "string"
                && typeof user.followed_at === "string"
            )
            || new Set(data.users.map(user => user.user_id)).size
                !== data.users.length
        ) {
            throw new Error(
                "フォロー一覧のデータ形式が正しくありません。",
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

        if (data.users.length !== expectedCount) {
            throw new Error(
                "フォロー一覧の件数が一致しません。",
            );
        }

        const fragment = document.createDocumentFragment();

        for (const user of data.users) {
            const card = document.createElement("article");
            card.className = "following-card";

            const heading = document.createElement("h2");
            const link = document.createElement("a");

            const profileParams = new URLSearchParams({
                user_id: String(user.user_id),
            });

            link.href =
                "/pages/user/profile.html?"
                + profileParams.toString();
            link.textContent = user.user_name;
            heading.append(link);

            const message = document.createElement("p");
            message.textContent =
                "公開プロフィールと投稿を見る";

            card.append(heading, message);
            fragment.append(card);
        }

        items.replaceChildren(fragment);

        if (data.total === 0) {
            status.textContent =
                "フォロー中の投稿者はいません。"
                + "公開プロフィールからフォローできます。";
            return;
        }

        status.hidden = true;

        previous.hidden = page <= 1;
        next.hidden = page >= totalPages;

        if (page > 1) {
            previous.href = pageUrl(page - 1);
        }

        if (page < totalPages) {
            next.href = pageUrl(page + 1);
        }

        pageInfo.textContent =
            `${page} / ${totalPages} ページ · 全${data.total}人`;

        pagination.hidden = false;
    } catch (cause) {
        console.error(cause);

        status.hidden = true;
        error.textContent = cause instanceof TypeError
            ? "通信に失敗しました。時間をおいて再読み込みしてください。"
            : cause.message;
        error.hidden = false;
    }
}

initFollowingPage();

window.addEventListener("pageshow", event => {
    if (event.persisted) {
        location.reload();
    }
});