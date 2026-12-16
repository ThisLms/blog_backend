'use strict';

function moonlogHeaderInitial(name) {
    if (typeof Intl.Segmenter === "function") {
        const parts = new Intl.Segmenter("ja", {
            granularity: "grapheme",
        }).segment(name);

        const first = parts[Symbol.iterator]().next();

        return first.done
            ? "ML"
            : first.value.segment;
    }

    return "ML";
}


function initializeMoonlogHeader(header) {
    const before =
        header.querySelector("#login-before-user");

    const after =
        header.querySelector("#login-after-user");

    const account =
        header.querySelector("#header-account");

    const summary =
        header.querySelector("#header-account-summary");

    const nameElement =
        header.querySelector("#user-name");

    const fullName =
        header.querySelector("#header-account-name");

    const avatar =
        header.querySelector("#header-user-avatar");

    const badge =
        header.querySelector("#header-user-badge");

    const adminLink =
        header.querySelector("#header-admin-link");

    const logout =
        header.querySelector("#logout-button");

    const error =
        header.querySelector("#header-account-error");

    let loggingOut = false;

    function showError(message, kind) {
        error.textContent = message;
        error.dataset.kind = kind;
        error.hidden = false;
    }

    function clearError() {
        error.textContent = "";
        error.hidden = true;
        delete error.dataset.kind;
    }

    function showGuest() {
        before.hidden = false;
        after.hidden = true;

        account.open = false;

        nameElement.textContent = "アカウント";
        fullName.textContent = "アカウント";
        avatar.textContent = "ML";

        badge.hidden = true;
        badge.textContent = "";

        adminLink.hidden = true;
    }

    function renderAccount() {
        let token;
        let raw;

        try {
            token = sessionStorage.getItem("access_token");
            raw = sessionStorage.getItem("user_info");

        } catch {
            showGuest();

            showError(
                "ログイン情報を読み取れません。"
                + "ブラウザーの保存設定を確認してください。",
                "storage"
            );

            return;
        }

        if (error.dataset.kind === "storage") {
            clearError();
        }

        if (!token) {
            showGuest();
            return;
        }

        let info = null;

        try {
            info = raw ? JSON.parse(raw) : null;
        } catch {
            // 表示情報が壊れていても、ヘッダー全体は停止させない。
        }

        const name =
            typeof info?.user_name === "string"
            && info.user_name.trim()
                ? info.user_name.trim()
                : "アカウント";

        const role = ["ADMIN", "USER"].includes(
            info?.authority_name
        )
            ? info.authority_name
            : null;

        before.hidden = true;
        after.hidden = false;

        // 利用者の名前はHTMLとして挿入しない。
        nameElement.textContent = name;
        fullName.textContent = name;

        summary.title = name;

        summary.setAttribute(
            "aria-label",
            `${name}のアカウントメニュー`
        );

        avatar.textContent = moonlogHeaderInitial(name);

        badge.hidden = role === null;

        badge.textContent = role === "ADMIN"
            ? "管理者"
            : role === "USER"
                ? "メンバー"
                : "";

        // 表示制御のみ。実際の管理者権限はAPI側で検証する。
        adminLink.hidden = role !== "ADMIN";
    }

    account.addEventListener("toggle", () => {
        if (account.open) {
            renderAccount();
        }
    });

    document.addEventListener("click", event => {
        if (
            account.open
            && !account.contains(event.target)
        ) {
            account.open = false;
        }
    });

    document.addEventListener("keydown", event => {
        if (
            event.key === "Escape"
            && account.open
        ) {
            account.open = false;
            summary.focus();

            event.preventDefault();
        }
    });

    account.addEventListener("focusout", event => {
        if (!account.contains(event.relatedTarget)) {
            account.open = false;
        }
    });

    window.addEventListener(
        "moonlog:user-info-changed",
        renderAccount
    );

    window.addEventListener("focus", renderAccount);

    window.addEventListener("pageshow", () => {
        account.open = false;
        renderAccount();
    });

    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") {
            renderAccount();
        }
    });

    logout.addEventListener("click", async () => {
        if (loggingOut) {
            return;
        }

        loggingOut = true;

        logout.disabled = true;
        logout.textContent = "ログアウト中…";

        clearError();

        let serverLoggedOut = false;

        const controller = new AbortController();

        const timer = setTimeout(() => {
            controller.abort();
        }, 15000);

        try {
            const response = await fetch(
                "https://api.moonlog.dev/auth/logout",
                {
                    method: "POST",
                    credentials: "include",
                    headers: {
                        Authorization: `Bearer ${sessionStorage.getItem("access_token") || ""}`,
                    },
                    signal: controller.signal,
                    cache: "no-store",
                }
            );

            if (!response.ok) {
                throw new Error("logout failed");
            }

            serverLoggedOut = true;

            sessionStorage.removeItem("access_token");
            sessionStorage.removeItem("user_info");
            sessionStorage.removeItem("mfa_recovery_ticket");

            renderAccount();

            window.dispatchEvent(
                new Event("moonlog:user-info-changed")
            );

            location.replace("/index.html");

        } catch {
            showError(
                serverLoggedOut
                    ? "サーバー側のログアウトは完了しましたが、"
                      + "このブラウザーの情報を削除できませんでした。"
                      + "ブラウザーの保存設定を確認してください。"
                    : "ログアウトの完了を確認できませんでした。"
                      + "通信状況を確認して、もう一度お試しください。",
                "logout"
            );

        } finally {
            clearTimeout(timer);

            loggingOut = false;

            logout.disabled = false;
            logout.textContent = "ログアウト";
        }
    });

    renderAccount();
}

function moonlogSidebarLocation(pathname) {
    const path = pathname === "/"
        ? "/index.html"
        : pathname;

    const exact = new Set([
        "/index.html",
        "/pages/posts/posts.html",
        "/pages/posts/post.html",
        "/pages/contact.html",
        "/pages/user/mypage.html",
        "/pages/user/posts.html",
        "/pages/admin/index.html",
    ]);

    if (exact.has(path)) {
        return {
            path,
            current: "page",
        };
    }

    if (path === "/pages/posts/detail.html") {
        return {
            path: "/pages/posts/posts.html",
            current: "location",
        };
    }

    if (
        [
            "/pages/user/edit.html",
            "/pages/user/withdraw.html",
        ].includes(path)
    ) {
        return {
            path: "/pages/user/mypage.html",
            current: "location",
        };
    }

    if (
        [
            "/pages/admin/dashboard.html",
            "/pages/admin/users.html",
            "/pages/admin/posts.html",
            "/pages/admin/notices.html",
            "/pages/admin/activities.html",
        ].includes(path)
    ) {
        return {
            path: "/pages/admin/index.html",
            current: "location",
        };
    }

    return null;
}


function initializeMoonlogSidebar(sidebar) {
    const panel =
        sidebar.querySelector("#sidebar-panel");

    const accountGroup =
        sidebar.querySelector("#sidebar-account-group");

    const adminGroup =
        sidebar.querySelector("#sidebar-admin-group");

    const guest =
        sidebar.querySelector("#sidebar-guest");

    const status =
        sidebar.querySelector("#sidebar-session-status");

    const form =
        sidebar.querySelector("#sidebar-search-form");

    const input =
        sidebar.querySelector("#sidebar-search-q");

    const links = [
        ...sidebar.querySelectorAll("a[data-sidebar-link]"),
    ];

    const media = window.matchMedia(
        "(max-width: 800px)"
    );

    function applyViewport() {
        // PC에서는 펼침, 모바일에서는 접힘을 기본으로 한다.
        panel.open = !media.matches;
    }

    function renderSidebar() {
        let token = null;
        let info = null;
        let storageError = false;

        try {
            token = sessionStorage.getItem("access_token");

            const raw =
                sessionStorage.getItem("user_info");

            try {
                info = raw ? JSON.parse(raw) : null;
            } catch {
                // 잘못된 표시 정보로 메뉴 전체를 중단하지 않는다.
            }

        } catch {
            storageError = true;
        }

        const hasToken =
            !storageError && Boolean(token);

        accountGroup.hidden = !hasToken;

        adminGroup.hidden =
            !hasToken
            || info?.authority_name !== "ADMIN";

        guest.hidden = storageError || hasToken;

        status.hidden = !storageError;

        status.textContent = storageError
            ? "アカウント表示を読み込めません。"
              + "ブラウザーの保存設定を確認してください。"
            : "";

        const active = moonlogSidebarLocation(
            location.pathname
        );

        for (const link of links) {
            link.removeAttribute("aria-current");

            // 숨긴 메뉴에는 현재 위치 표시를 남기지 않는다.
            if (link.closest("[hidden]")) {
                continue;
            }

            const target = new URL(
                link.getAttribute("href"),
                location.href
            );

            if (
                active
                && target.pathname === active.path
            ) {
                link.setAttribute(
                    "aria-current",
                    active.current
                );
            }
        }
    }

    input.addEventListener("input", () => {
        input.setCustomValidity("");
    });

    form.addEventListener("submit", event => {
        const query = input.value.trim();

        if (
            !query
            || [...query].length > 100
        ) {
            event.preventDefault();

            input.setCustomValidity(
                "検索語は1〜100文字で入力してください。"
            );

            input.reportValidity();
            return;
        }

        input.setCustomValidity("");
        input.value = query;
    });

    // 최초 초기화 때만 검색어를 채운다.
    // 사용자 정보 갱신으로 입력 중인 검색어를 지우지 않는다.
    const params = new URLSearchParams(location.search);

    if (
        location.pathname === "/pages/posts/posts.html"
        && (
            params.get("search_type") ?? "keyword"
        ) === "keyword"
    ) {
        const query = params.get("q")?.trim() || "";

        if ([...query].length <= 100) {
            input.value = query;
        }
    }

    if (typeof media.addEventListener === "function") {
        media.addEventListener(
            "change",
            applyViewport
        );

    } else {
        media.addListener(applyViewport);
    }

    window.addEventListener(
        "moonlog:user-info-changed",
        renderSidebar
    );

    window.addEventListener(
        "focus",
        renderSidebar
    );

    window.addEventListener("pageshow", () => {
        applyViewport();
        renderSidebar();
    });

    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") {
            renderSidebar();
        }
    });

    applyViewport();
    renderSidebar();
}

function initializeMoonlogFooter(footer) {
    const year = footer.querySelector("#footer-year");
    const backToTop = footer.querySelector("#footer-back-to-top");
    const startYear = 2026;

    function updateCopyright() {
        const currentYear = new Date().getFullYear();

        year.textContent = currentYear > startYear
            ? `${startYear}–${currentYear}`
            : String(startYear);
    }

    backToTop.addEventListener("click", (event) => {
        // 別タブで開く操作などは、リンク本来の動作を維持する。
        if (
            event.defaultPrevented
            || event.button !== 0
            || event.ctrlKey
            || event.metaKey
            || event.shiftKey
            || event.altKey
        ) {
            return;
        }

        const header = document.getElementById("header");

        if (!header) {
            return;
        }

        event.preventDefault();

        // キーボード操作の位置もヘッダーに移動する。
        const focusTarget = header.querySelector("a[href]") || header;

        if (
            focusTarget === header
            && !header.hasAttribute("tabindex")
        ) {
            header.tabIndex = -1;
        }

        focusTarget.focus({ preventScroll: true });

        const reduceMotion = window.matchMedia(
            "(prefers-reduced-motion: reduce)"
        ).matches;

        window.scrollTo({
            top: 0,
            left: 0,
            behavior: reduceMotion ? "instant" : "smooth",
        });

        // 投稿ID・検索条件・復帰先は維持し、ハッシュだけ変更する。
        // 戻る操作に不要な履歴は追加しない。
        try {
            const url = new URL(location.href);
            url.hash = "header";

            window.history.replaceState(
                window.history.state,
                "",
                url.pathname + url.search + url.hash
            );
        } catch {
            // URL更新が制限されても、上部への移動は成立させる。
        }
    });

    window.addEventListener("pageshow", updateCopyright);

    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") {
            updateCopyright();
        }
    });

    updateCopyright();
}

async function loadMoonlogComponent(
    id,
    path,
    initialize = null
) {
    const container = document.getElementById(id);

    if (!container) {
        return;
    }

    try {
        const response = await fetch(path);

        if (!response.ok) {
            throw new Error("component load failed");
        }

        container.innerHTML = await response.text();

        if (initialize) {
            initialize(container);
        }

    } catch {
        console.error(`Component load failed: ${path}`);

        const message = document.createElement("p");

        message.textContent =
            "共通メニューを読み込めませんでした。"
            + "再読み込みしてください。";

        message.setAttribute("role", "alert");

        container.replaceChildren(message);

        if (id === "header") {
            const home = document.createElement("a");

            home.href = "/index.html";
            home.textContent = "ホームへ";

            container.append(home);
        }
    }
}


void loadMoonlogComponent(
    "header",
    "/components/header.html",
    initializeMoonlogHeader
);

void loadMoonlogComponent(
    "sidebar",
    "/components/sidebar.html",
    initializeMoonlogSidebar
);

void loadMoonlogComponent(
    "footer",
    "/components/footer.html",
    initializeMoonlogFooter
);