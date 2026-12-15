'use strict';

// 복귀 주소는 현재 사이트의 허용된 화면으로 제한한다.
function resolvePostReturn(raw, origin) {
    const labels = new Map([
        ["/pages/posts/posts.html", "← 投稿一覧へ"],
        ["/pages/user/posts.html", "← 自分の投稿へ"],
        ["/pages/user/bookmarks.html", "← ブックマークへ"],
        ["/pages/admin/posts.html", "← 投稿管理へ"],
        ["/pages/admin/notices.html", "← お知らせ管理へ"],
        ["/pages/admin/dashboard.html", "← ダッシュボードへ"],
        ["/index.html", "← ホームへ"],
        ["/", "← ホームへ"],
        ["/pages/user/profile.html", "← 投稿者の投稿へ"]
    ]);

    const fallback = {
        href: "/pages/posts/posts.html",
        label: "← 投稿一覧へ",
    };

    if (!raw) {
        return fallback;
    }

    try {
        const url = new URL(raw, origin + "/");

        if (
            url.origin !== origin
            || url.username
            || url.password
            || !labels.has(url.pathname)
        ) {
            return fallback;
        }

        return {
            href: url.pathname + url.search,
            label: labels.get(url.pathname),
        };

    } catch {
        return fallback;
    }
}

// 정화된 본문 DOM에서 목차를 만든다.
function buildPostToc(content, container, list, count) {
    const headings = [
        ...content.querySelectorAll("h1, h2, h3, h4, h5, h6"),
    ].filter(heading =>
        heading.textContent.trim()
        && !heading.closest("pre, code")
    );

    const idCounts = new Map();

    for (const node of document.querySelectorAll("[id]")) {
        idCounts.set(
            node.id,
            (idCounts.get(node.id) || 0) + 1
        );
    }

    const usedIds = new Set(idCounts.keys());
    const targets = new Map();

    list.replaceChildren();

    let serial = 1;

    const minLevel = headings.length
        ? Math.min(
            ...headings.map(heading =>
                Number(heading.tagName.slice(1))
            )
        )
        : 1;

    for (const heading of headings) {
        let id = heading.id;

        // 기존 고유 ID는 유지하고,
        // ID가 없거나 중복된 제목에만 새 ID를 부여한다.
        if (!id || idCounts.get(id) !== 1) {
            if (id) {
                idCounts.set(id, idCounts.get(id) - 1);
            }

            do {
                id = `moonlog-section-${serial++}`;
            } while (usedIds.has(id));

            usedIds.add(id);
            idCounts.set(id, 1);

            heading.id = id;
        }

        heading.tabIndex = -1;
        targets.set(id, heading);

        const item = document.createElement("li");

        const depth =
            Number(heading.tagName.slice(1)) - minLevel;

        item.style.setProperty(
            "--toc-depth",
            String(depth)
        );

        const link = document.createElement("a");

        link.href = `#${encodeURIComponent(id)}`;
        link.textContent = heading.textContent.trim();

        link.addEventListener("click", () => {
            heading.focus({ preventScroll: true });
        });

        item.append(link);
        list.append(item);
    }

    count.textContent = String(headings.length);
    container.hidden = headings.length < 2;

    return targets;
}

// 복사 버튼은 pre 바깥에 배치해서
// 복사하는 코드에 버튼 문구가 포함되지 않도록 한다.
function addPostCodeCopy(content, feedback) {
    const buttons = [];
    let copying = false;

    const blocks = [
        ...content.querySelectorAll("pre"),
    ];

    blocks.forEach((pre, index) => {
        const code = pre.querySelector("code");

        // 공백과 마지막 줄바꿈을 임의로 제거하지 않는다.
        const text = code
            ? code.textContent
            : pre.textContent;

        const wrapper = document.createElement("div");
        wrapper.className = "post-detail-code-block";

        const toolbar = document.createElement("div");
        toolbar.className = "post-detail-code-toolbar";

        const button = document.createElement("button");
        button.type = "button";
        button.className = "post-detail-code-copy";
        button.textContent = "コピー";

        button.setAttribute(
            "aria-label",
            `${index + 1}番目のコードをコピー`
        );

        const manual = document.createElement("textarea");
        manual.className = "post-detail-code-manual";
        manual.readOnly = true;
        manual.hidden = true;
        manual.spellcheck = false;

        manual.setAttribute(
            "aria-label",
            `${index + 1}番目のコード・手動コピー用`
        );

        toolbar.append(button);

        pre.replaceWith(wrapper);
        wrapper.append(toolbar, pre, manual);

        buttons.push(button);

        button.addEventListener("click", async () => {
            if (copying) {
                return;
            }

            // 여러 코드 블록의 복사가 겹치지 않도록 한다.
            copying = true;

            buttons.forEach(item => {
                item.disabled = true;
            });

            feedback.hidden = false;
            feedback.textContent =
                `${index + 1}番目のコードをコピーしています。`;

            try {
                if (
                    !window.isSecureContext
                    || !navigator.clipboard?.writeText
                ) {
                    throw new Error("clipboard unavailable");
                }

                await navigator.clipboard.writeText(text);

                manual.hidden = true;

                feedback.textContent =
                    `${index + 1}番目のコードをコピーしました。`;

            } catch {
                // 실패한 경우 성공 문구를 표시하지 않는다.
                manual.value = text;
                manual.hidden = false;

                feedback.textContent =
                    "自動コピーできませんでした。"
                    + "コードの下の入力欄から、"
                    + "端末のコピー操作でコピーしてください。";

                if (document.visibilityState !== "hidden") {
                    manual.focus();
                    manual.select();
                }

            } finally {
                copying = false;

                buttons.forEach(item => {
                    item.disabled = false;
                });
            }
        });
    });
}

async function initPostDetailPage() {
    const status =
        document.getElementById("post-detail-status");

    const error =
        document.getElementById("post-detail-error");

    const article =
        document.getElementById("post-detail-article");

    const title =
        document.getElementById("post-detail-title");

    const author =
        document.getElementById("post-detail-author-name");

    const notice =
        document.getElementById("post-detail-notice");

    const createdAt =
        document.getElementById("post-detail-created-at");

    const updatedAt =
        document.getElementById("post-detail-updated-at");

    const updatedRow =
        document.getElementById("post-detail-updated-row");

    const views =
        document.getElementById("post-detail-views");

    const tags =
        document.getElementById("post-detail-tags");

    const content =
        document.getElementById("post-detail-content");

    const back =
        document.getElementById("post-detail-back");

    const feedback =
        document.getElementById("post-detail-copy-status");

    const toc =
        document.getElementById("post-detail-toc");

    const tocList =
        document.getElementById("post-detail-toc-list");

    const tocCount =
        document.getElementById("post-detail-toc-count");

    const params = new URLSearchParams(location.search);
    const postId = params.get("post_id");

    const returnLink = resolvePostReturn(
        params.get("return_to"),
        location.origin
    );

    back.href = returnLink.href;
    back.textContent = returnLink.label;

    try {
        if (
            !postId
            || !/^[1-9]\d*$/.test(postId)
            || !Number.isSafeInteger(Number(postId))
        ) {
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
            throw new Error(
                `投稿を取得できませんでした (${response.status})。`
            );
        }

        const post = await response.json();

        if (
            !post
            || String(post.post_id) !== postId
            || typeof post.title !== "string"
            || typeof post.content !== "string"
            || typeof post.user_name !== "string"
            || typeof post.created_at !== "string"
            || typeof post.updated_at !== "string"
            || !Number.isInteger(post.views)
            || !Number.isSafeInteger(post.user_id)
            || post.user_id < 1
            || post.user_id > 2_147_483_647
            || post.views < 0
            || ![0, 1].includes(post.is_notice)
            || !Array.isArray(post.tags)
            || !post.tags.every(tag =>
                tag
                && Number.isInteger(tag.tag_id)
                && typeof tag.tag_name === "string"
            )
        ) {
            throw new Error(
                "投稿データの形式が正しくありません。"
            );
        }

        if (
            typeof marked === "undefined"
            || typeof DOMPurify === "undefined"
        ) {
            throw new Error(
                "本文の表示に必要なライブラリを"
                + "読み込めませんでした。"
            );
        }

        title.textContent = post.title;
        author.textContent = post.user_name;

        const authorParams = new URLSearchParams({
            user_id: String(post.user_id),
        });

        author.href = "/pages/user/profile.html?" + authorParams.toString();
        views.textContent = String(post.views);

        notice.hidden = post.is_notice !== 1;

        createdAt.dateTime = post.created_at;
        createdAt.textContent =
            post.created_at.replace("T", " ");

        updatedAt.dateTime = post.updated_at;
        updatedAt.textContent =
            post.updated_at.replace("T", " ");

        updatedRow.hidden =
            post.updated_at === post.created_at;

        tags.replaceChildren();

        for (const tag of post.tags) {
            const item = document.createElement("li");
            const link = document.createElement("a");

            const tagParams = new URLSearchParams({
                tag: tag.tag_name,
                page: "1",
                sort: "latest",
            });

            link.className = "post-detail-tag-link";
            link.href =
                "/pages/posts/posts.html?" + tagParams.toString();

            link.textContent = tag.tag_name;

            link.setAttribute(
                "aria-label",
                tag.tag_name + "タグの投稿を表示",
            );

            item.append(link);
            tags.append(item);
        }

        tags.hidden = post.tags.length === 0;

        const html = marked.parse(post.content, {
            gfm: true,
            breaks: false,
            async: false,
        });

        content.innerHTML = DOMPurify.sanitize(html);

        for (
            const link of content.querySelectorAll("a[href]")
        ) {
            const href = link.getAttribute("href") || "";

            if (/^https?:\/\//i.test(href)) {
                link.target = "_blank";
                link.rel = "noopener noreferrer";
            }
        }

        const targets = buildPostToc(
            content,
            toc,
            tocList,
            tocCount
        );

        addPostCodeCopy(content, feedback);

        document.title = `${post.title} | MoonLog`;
        article.hidden = false;

        try {
            initializePostImageViewer(content);
        } catch (cause) {
            console.error(cause);
        }

        void initializePostBookmark(postId).catch(cause => {
            console.error(cause);
        });

        // 본문이 비동기로 만들어진 뒤에도
        // 직접 접속한 목차 해시를 적용한다.
        let hash = "";

        try {
            hash = decodeURIComponent(
                location.hash.slice(1)
            );
        } catch {
            // 잘못된 해시는 무시한다.
        }

        const target = targets.get(hash);

        if (target) {
            target.scrollIntoView();
            target.focus({ preventScroll: true });
        }

    } catch (cause) {
        console.error(cause);

        article.hidden = true;

        error.textContent = cause instanceof TypeError
            ? "投稿を読み込めませんでした。"
            + "通信状況を確認して再読み込みしてください。"
            : cause.message;

        error.hidden = false;

    } finally {
        status.hidden = true;
    }
}

initPostDetailPage();