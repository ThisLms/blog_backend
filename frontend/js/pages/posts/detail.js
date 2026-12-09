'use strict';

async function initPostDetailPage() {
    const status = document.getElementById("post-detail-status");
    const error = document.getElementById("post-detail-error");
    const article = document.getElementById("post-detail-article");
    const title = document.getElementById("post-detail-title");
    const author = document.getElementById("post-detail-author-name");
    const notice = document.getElementById("post-detail-notice");
    const createdAt = document.getElementById("post-detail-created-at");
    const updatedAt = document.getElementById("post-detail-updated-at");
    const updatedRow = document.getElementById("post-detail-updated-row");
    const views = document.getElementById("post-detail-views");
    const tags = document.getElementById("post-detail-tags");
    const content = document.getElementById("post-detail-content");

    const params = new URLSearchParams(location.search);
    const postId = params.get("post_id");

    try {
        if (!postId || !/^[1-9]\d*$/.test(postId)) {
            throw new Error("投稿IDが正しくありません。");
        }

        const response = await fetch(
            `https://api.moonlog.dev/posts/${encodeURIComponent(postId)}`,
            {
                cache: "no-store",
            }
        );

        if (response.status === 404) {
            throw new Error("投稿が見つかりませんでした。");
        }

        if (!response.ok) {
            throw new Error(`投稿を取得できませんでした (${response.status})。`);
        }

        const post = await response.json();

        if (
            !post ||
            String(post.post_id) !== postId ||
            typeof post.title !== "string" ||
            typeof post.content !== "string" ||
            typeof post.user_name !== "string" ||
            typeof post.created_at !== "string" ||
            typeof post.updated_at !== "string" ||
            !Number.isInteger(post.views) ||
            post.views < 0 ||
            ![0, 1].includes(post.is_notice) ||
            !Array.isArray(post.tags) ||
            !post.tags.every(
                tag => tag &&
                    Number.isInteger(tag.tag_id) &&
                    typeof tag.tag_name === "string"
            )
        ) {
            throw new Error("投稿データの形式が正しくありません。");
        }

        if (
            typeof marked === "undefined" ||
            typeof DOMPurify === "undefined"
        ) {
            throw new Error("本文の表示に必要なライブラリを読み込めませんでした。");
        }

        title.textContent = post.title;
        author.textContent = post.user_name;
        views.textContent = String(post.views);
        notice.hidden = post.is_notice !== 1;

        // APIの日付表記をそのまま表示し、タイムゾーンを推測して変換しない
        createdAt.dateTime = post.created_at;
        createdAt.textContent = post.created_at.replace("T", " ");

        updatedAt.dateTime = post.updated_at;
        updatedAt.textContent = post.updated_at.replace("T", " ");
        updatedRow.hidden = post.updated_at === post.created_at;

        tags.replaceChildren();

        for (const tag of post.tags) {
            const item = document.createElement("li");
            item.textContent = tag.tag_name;
            tags.append(item);
        }

        tags.hidden = post.tags.length === 0;

        const html = marked.parse(post.content, {
            gfm: true,
            breaks: false,
            async: false,
        });

        content.innerHTML = DOMPurify.sanitize(html);

        for (const link of content.querySelectorAll("a[href]")) {
            const href = link.getAttribute("href") || "";

            if (/^https?:\/\//i.test(href)) {
                link.target = "_blank";
                link.rel = "noopener noreferrer";
            }
        }

        document.title = `${post.title} | MoonLog`;
        article.hidden = false;
    } catch (cause) {
        console.error(cause);
        article.hidden = true;
        error.textContent = cause instanceof TypeError
            ? "投稿を読み込めませんでした。通信状況を確認して再読み込みしてください。"
            : cause.message;
        error.hidden = false;
    } finally {
        status.hidden = true;
    }
}

initPostDetailPage();