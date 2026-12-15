'use strict';

async function initPostListPage() {
    const items = document.getElementById("post-list-items");
    const status = document.getElementById("post-list-status");
    const error = document.getElementById("post-list-error");
    const pagination = document.getElementById("post-list-pagination");
    const previous = document.getElementById("post-list-prev");
    const next = document.getElementById("post-list-next");
    const pageInfo = document.getElementById("post-list-page-info");
    const heading = document.getElementById("post-list-title");
    const searchForm = document.getElementById("post-list-search-form");
    const searchTypeInput = document.getElementById("post-list-search-type");
    const searchInput = document.getElementById("post-list-search-q");
    const sortInput = document.getElementById("post-list-sort");

    const pageSize = 5;
    const params = new URLSearchParams(location.search);
    const pageText = params.get("page") ?? "1";
    const page = Number(pageText);
    const searchType = params.get("search_type") ?? "keyword";
    const rawQuery = params.get("q");
    const query = rawQuery?.trim() || "";
    const tagFilter = params.get("tag")?.trim() || "";

    const sort = params.get("sort") ?? "latest";
    const allowedSorts = ["latest", "oldest", "views"];

    function createPageUrl(value) {
        const url = new URL(location.href);
        url.searchParams.set("page", String(value));

        return url.pathname + url.search;
    }

    searchInput.addEventListener("input", () => {
        searchInput.setCustomValidity("");
    });

    searchForm.addEventListener("submit", event => {
        event.preventDefault();

        const value = searchInput.value.trim();

        if (!value || [...value].length > 100) {
            searchInput.setCustomValidity(
                "検索語は1〜100文字で入力してください。",
            );
            searchInput.reportValidity();
            return;
        }

        searchInput.setCustomValidity("");

        const selectedSearchType = searchTypeInput.value;
        const selectedSort = sortInput.value;

        if (
            !["title", "author", "keyword"].includes(selectedSearchType)
            || !allowedSorts.includes(selectedSort)
        ) {
            return;
        }

        const url = new URL(location.href);

        url.searchParams.set("search_type", selectedSearchType);
        url.searchParams.set("q", value);
        url.searchParams.set("sort", selectedSort);
        url.searchParams.set("page", "1");
        url.hash = "";

        location.assign(url.pathname + url.search);
    });

    sortInput.addEventListener("change", () => {
        const selectedSort = sortInput.value;

        if (!allowedSorts.includes(selectedSort)) {
            return;
        }

        const url = new URL(location.href);

        url.searchParams.set("sort", selectedSort);
        url.searchParams.set("page", "1");
        url.hash = "";

        location.assign(url.pathname + url.search);
    });

    try {
        if (
            !/^[1-9]\d*$/.test(pageText) ||
            !Number.isSafeInteger(page) ||
            page > 1_000_000
        ) {
            throw new Error("ページ番号が正しくありません。");
        }

        if (!["title", "author", "keyword"].includes(searchType)) {
            throw new Error("検索対象が正しくありません。");
        }

        if (!allowedSorts.includes(sort)) {
            throw new Error("並び順が正しくありません。");
        }

        sortInput.value = sort;

        if (
            rawQuery !== null &&
            (!query || [...query].length > 100)
        ) {
            throw new Error("検索語は1〜100文字で入力してください。");
        }

        if ([...tagFilter].length > 50) {
            throw new Error("タグの指定が正しくありません。");
        }

        searchTypeInput.value = searchType;
        searchInput.value = query;

        if (query) {
            heading.textContent = "検索結果";
        } else if (tagFilter) {
            heading.textContent = `投稿一覧 · ${tagFilter}`;
        }

        const apiUrl = new URL("https://api.moonlog.dev/posts");
        apiUrl.searchParams.set("page", String(page));
        apiUrl.searchParams.set("page_size", String(pageSize));
        apiUrl.searchParams.set("sort", sort);

        if (query) {
            apiUrl.searchParams.set("search_type", searchType);
            apiUrl.searchParams.set("q", query);
        }

        if (tagFilter) {
            apiUrl.searchParams.set("tag", tagFilter);
        }

        const response = await fetch(apiUrl, {
            cache: "no-store",
        });

        if (!response.ok) {
            throw new Error(
                `投稿一覧を取得できませんでした (${response.status})。`,
            );
        }

        const data = await response.json();

        if (
            !data ||
            !Array.isArray(data.posts) ||
            data.posts.length > pageSize ||
            !Number.isSafeInteger(data.total) ||
            data.total < 0 ||
            !data.posts.every(post =>
                post &&
                Number.isSafeInteger(post.post_id) &&
                post.post_id > 0 &&
                typeof post.title === "string" &&
                typeof post.user_name === "string" &&
                typeof post.created_at === "string" &&
                Number.isInteger(post.views) &&
                Number.isSafeInteger(post.user_id) &&
                post.user_id > 0 &&
                post.user_id <= 2_147_483_647 &&
                post.views >= 0 &&
                Array.isArray(post.tags) &&
                post.tags.every(tag =>
                    tag && typeof tag.tag_name === "string"
                )
            )
        ) {
            throw new Error("投稿一覧のデータ形式が正しくありません。");
        }

        const totalPages = Math.max(1, Math.ceil(data.total / pageSize));

        if (page > totalPages) {
            location.replace(createPageUrl(totalPages));
            return;
        }

        const fragment = document.createDocumentFragment();

        for (const post of data.posts) {
            const article = document.createElement("article");
            article.className = "post-list-card";

            const author = document.createElement("a");
            author.className = "post-author post-author-link";
            author.textContent = `投稿者 · ${post.user_name}`;

            const authorParams = new URLSearchParams({
                user_id: String(post.user_id),
            });

            author.href =
                "/pages/user/profile.html?" + authorParams.toString();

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
            article.append(author, title, info);
            fragment.append(article);
        }

        items.replaceChildren(fragment);

        if (data.posts.length === 0) {
            status.textContent = query || tagFilter
                ? "条件に一致する投稿はありません。"
                : "まだ投稿が登録されていません。";
            return;
        }

        status.hidden = true;

        pageInfo.textContent =
            `${page} / ${totalPages} ページ · 全${data.total}件`;

        previous.hidden = page <= 1;
        next.hidden = page >= totalPages;

        if (page > 1) {
            previous.href = createPageUrl(page - 1);
        }

        if (page < totalPages) {
            next.href = createPageUrl(page + 1);
        }

        pagination.hidden = false;
    } catch (cause) {
        console.error(cause);
        status.hidden = true;
        error.textContent = cause instanceof TypeError
            ? "投稿一覧を読み込めませんでした。通信状況を確認してください。"
            : cause.message;
        error.hidden = false;
    }
}

initPostListPage();