'use strict';

async function initPostPage() {
    if (!(await requireAuth())) return;

    const postWriteForm = document.getElementById("post-write-form");
    const postWriteTitle = document.getElementById("post-write-title");
    const postWriteTags = document.getElementById("post-write-tags");
    const postWriteMarkdown = document.getElementById("post-write-markdown");
    const postWriteError = document.getElementById("post-write-error");
    const postWriteEditFields = document.getElementById("post-write-edit-fields");
    const postWriteEditTab = document.getElementById("post-write-edit-tab");
    const postWritePreviewTab = document.getElementById("post-write-preview-tab");
    const postWriteEditPanel = document.getElementById("post-write-edit-panel");
    const postWritePreviewPanel = document.getElementById("post-write-preview-panel");
    const postWritePreviewTitle = document.getElementById("post-write-preview-title");
    const postWritePreviewTags = document.getElementById("post-write-preview-tags");
    const postWritePreview = document.getElementById("post-write-preview");
    const postWriteSubmit = document.getElementById("post-write-submit");
    const postWriteClear = document.getElementById("post-write-clear");
    const postWriteHome = document.getElementById("location-home");
    const postWriteNoticeField = document.getElementById("post-write-notice-field");
    const postWriteIsNotice = document.getElementById("post-write-is-notice");

    const params = new URLSearchParams(location.search);
    const postId = params.get("post_id");
    const isEditMode = postId !== null;

    if (
        isEditMode &&
        (!/^[1-9]\d*$/.test(postId) || !Number.isSafeInteger(Number(postId)))
    ) {
        throw new Error("投稿IDが正しくありません。");
    }

    const returnUrl = isEditMode
        ? "/pages/user/posts.html"
        : "/index.html";

    let originalPost = null;
    let canWriteNotice = false;

    try {
        const storedUserInfo = sessionStorage.getItem("user_info");
        const userInfo = storedUserInfo ? JSON.parse(storedUserInfo) : null;

        canWriteNotice = userInfo?.authority_name === "ADMIN";
    } catch (error) {
        console.error(error);
    }

    postWriteNoticeField.hidden = isEditMode || !canWriteNotice;
    postWriteIsNotice.disabled = isEditMode || !canWriteNotice;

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

        if (typeof data?.detail === "string") {
            throw new Error(data.detail);
        }

        if (response.status === 422) {
            throw new Error("入力内容を確認してください。");
        }

        throw new Error(`投稿を処理できませんでした (${response.status})。`);
    }

    function readTags() {
        const tags = new Map();

        for (const value of postWriteTags.value.split(/[,，]/)) {
            const tag = value.trim();
            const key = tag.toLowerCase();

            if (tag && !tags.has(key)) {
                tags.set(key, tag);
            }
        }

        return [...tags.values()];
    }

    function showPostWriteError(message) {
        postWriteError.textContent = message;
        postWriteError.hidden = !message;
    }

    function renderPostWritePreview() {
        postWritePreviewTitle.textContent =
            postWriteTitle.value.trim() || "無題の投稿";

        postWritePreviewTags.replaceChildren();

        for (const tag of readTags()) {
            const chip = document.createElement("span");
            chip.className = "post-write-preview-tag";
            chip.textContent = `#${tag}`;
            postWritePreviewTags.append(chip);
        }

        const markdown = postWriteMarkdown.value;

        if (!markdown.trim()) {
            postWritePreview.textContent = "本文が入力されていません。";
            return;
        }

        if (
            typeof marked === "undefined" ||
            typeof DOMPurify === "undefined"
        ) {
            postWritePreview.textContent =
                "プレビュー用ライブラリを読み込めませんでした。";
            return;
        }

        const html = marked.parse(markdown, {
            gfm: true,
            breaks: false,
            async: false,
        });

        postWritePreview.innerHTML = DOMPurify.sanitize(html);

        for (const link of postWritePreview.querySelectorAll("a[href]")) {
            const href = link.getAttribute("href") || "";

            if (/^https?:\/\//i.test(href)) {
                link.target = "_blank";
                link.rel = "noopener noreferrer";
            }
        }
    }

    function setPostWriteMode(mode, focusTab = false) {
        const preview = mode === "preview";

        if (preview) {
            renderPostWritePreview();
        }

        postWriteEditFields.hidden = preview;
        postWriteEditPanel.hidden = preview;
        postWritePreviewPanel.hidden = !preview;

        postWriteEditTab.setAttribute("aria-selected", String(!preview));
        postWritePreviewTab.setAttribute("aria-selected", String(preview));

        postWriteEditTab.tabIndex = preview ? -1 : 0;
        postWritePreviewTab.tabIndex = preview ? 0 : -1;

        if (focusTab) {
            (preview ? postWritePreviewTab : postWriteEditTab).focus();
        }
    }

    function showFieldError(field, message) {
        setPostWriteMode("edit");
        showPostWriteError(message);
        field.focus();
    }

    function setSaving(value) {
        postWriteSubmit.disabled = value;
        postWriteClear.disabled = value;
        postWriteHome.disabled = value;
    }

    if (isEditMode) {
        document.title = "投稿の編集 | MoonLog";

        document.getElementById("post-write-page-title").textContent =
            "投稿の編集";

        document.getElementById("post-write-page-description").textContent =
            "投稿内容を確認して変更を保存してください。";

        postWriteSubmit.textContent = "変更を保存";
        postWriteClear.textContent = "元に戻す";
        postWriteHome.textContent = "自分の投稿へ";

        const response = await authenticatedFetch(`/posts/${postId}/edit`);
        if (!response) return;

        await requireSuccess(response);
        const post = await response.json();

        if (
            !post ||
            String(post.post_id) !== postId ||
            typeof post.title !== "string" ||
            typeof post.content !== "string" ||
            !Array.isArray(post.tags) ||
            !post.tags.every(tag => typeof tag === "string")
        ) {
            throw new Error("投稿データの形式が正しくありません。");
        }

        originalPost = {
            title: post.title,
            content: post.content,
            tags: [...post.tags],
        };

        postWriteTitle.value = originalPost.title;
        postWriteMarkdown.value = originalPost.content;
        postWriteTags.value = originalPost.tags.join(", ");
    }

    postWriteEditTab.addEventListener("click", () => {
        setPostWriteMode("edit");
    });

    postWritePreviewTab.addEventListener("click", () => {
        setPostWriteMode("preview");
    });

    for (const tab of [postWriteEditTab, postWritePreviewTab]) {
        tab.addEventListener("keydown", event => {
            if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") {
                return;
            }

            event.preventDefault();

            setPostWriteMode(
                tab === postWriteEditTab ? "preview" : "edit",
                true,
            );
        });
    }

    postWriteHome.addEventListener("click", () => {
        location.href = returnUrl;
    });

    postWriteClear.addEventListener("click", () => {
        if (isEditMode) {
            postWriteTitle.value = originalPost.title;
            postWriteMarkdown.value = originalPost.content;
            postWriteTags.value = originalPost.tags.join(", ");
        } else {
            postWriteForm.reset();
        }

        showPostWriteError("");
        setPostWriteMode("edit");
        postWriteTitle.focus();
    });

    postWriteForm.addEventListener("submit", async event => {
        event.preventDefault();

        if (postWriteSubmit.disabled) return;

        showPostWriteError("");

        const title = postWriteTitle.value.trim();
        const content = postWriteMarkdown.value;
        const tags = readTags();

        if (!title || [...title].length > 100) {
            showFieldError(
                postWriteTitle,
                "タイトルは1〜100文字で入力してください。",
            );
            return;
        }

        if (!content.trim()) {
            showFieldError(postWriteMarkdown, "本文を入力してください。");
            return;
        }

        if (tags.length > 5) {
            showFieldError(postWriteTags, "タグは5個まで入力できます。");
            return;
        }

        if (tags.some(tag => [...tag].length > 10)) {
            showFieldError(
                postWriteTags,
                "各タグは10文字以内で入力してください。",
            );
            return;
        }

        const payload = {title, content, tags};

        if (!isEditMode) {
            payload.is_notice =
                canWriteNotice && postWriteIsNotice.checked;
        }

        setSaving(true);

        try {
            const path = isEditMode ? `/posts/${postId}` : "/posts";

            const response = await authenticatedFetch(path, {
                method: isEditMode ? "PATCH" : "POST",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify(payload),
            });

            if (!response) return;

            await requireSuccess(response);

            alert(
                isEditMode
                    ? "投稿を更新しました。"
                    : "投稿が正常に登録されました。",
            );

            location.href = returnUrl;
        } catch (error) {
            console.error(error);
            showPostWriteError(
                error.message || "投稿を完了できませんでした。",
            );
        } finally {
            setSaving(false);
        }
    });

    postWriteForm.hidden = false;
}

initPostPage().catch(error => {
    console.error(error);

    const errorMessage = document.getElementById("post-write-auth-error");
    errorMessage.textContent =
        error.message || "投稿画面を読み込めませんでした。";
    errorMessage.hidden = false;
});