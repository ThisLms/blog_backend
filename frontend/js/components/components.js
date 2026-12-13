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
    "/components/sidebar.html"
);

void loadMoonlogComponent(
    "footer",
    "/components/footer.html"
);