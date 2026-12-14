"use strict";

async function requestMoonlogBookmark(path, options = {}) {
    if (!sessionStorage.getItem("access_token")) {
        await requireAuth();
        return null;
    }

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

    return response;
}


async function readMoonlogBookmarkError(response) {
    const data = await response.json().catch(() => null);

    return typeof data?.detail === "string"
        ? data.detail
        : `ブックマークの処理に失敗しました (${response.status})。`;
}


const initializedMoonlogBookmarkButtons = new WeakSet();

async function initializePostBookmark(postId) {
    const button = document.getElementById("post-detail-bookmark");
    const label = document.getElementById("post-detail-bookmark-label");
    const feedback = document.getElementById("post-detail-bookmark-status");

    if (!button || !label || !feedback) {
        throw new Error(
            "ブックマークの表示要素が見つかりません。",
        );
    }

    // 同じボタンにイベントを重複登録しない。
    if (initializedMoonlogBookmarkButtons.has(button)) {
        return;
    }

    initializedMoonlogBookmarkButtons.add(button);

    const path = `/bookmarks/${encodeURIComponent(postId)}`;

    // nullは保存状態が未確認であることを表す。
    let saved = null;
    let busy = false;
    let active = true;
    let refreshPending = false;
    let generation = 0;

    function render() {
        button.disabled = busy || refreshPending || !active;

        button.classList.toggle(
            "is-saved",
            saved === true,
        );

        if (saved === null) {
            button.removeAttribute("aria-pressed");
        } else {
            button.setAttribute(
                "aria-pressed",
                String(saved),
            );
        }

        label.textContent = saved === true
            ? "保存済み"
            : "保存する";

        button.title = saved === true
            ? "ブックマークから解除"
            : "ブックマークに保存";
    }

    function showFeedback(message) {
        feedback.textContent = message;
        feedback.hidden = !message;
    }

    function isCurrent(value) {
        return active && generation === value;
    }

    function finishRequest() {
        busy = false;

        // 保存・解除中に画面が復元された場合、
        // その処理が終了してから最新状態を取得する。
        if (active && refreshPending) {
            void refreshState();
        } else {
            render();
        }
    }

    async function refreshState() {
        if (!active || busy) {
            refreshPending = true;
            render();
            return;
        }

        busy = true;
        refreshPending = false;
        saved = null;

        showFeedback("");
        render();

        const requestGeneration = generation;
        const token = sessionStorage.getItem("access_token");

        try {
            if (!token) {
                return;
            }

            // 公開ページの状態確認ではログイン画面へ遷移しない。
            const response = await fetch(
                `https://api.moonlog.dev${path}`,
                {
                    headers: {
                        Authorization: `Bearer ${token}`,
                    },
                    cache: "no-store",
                },
            );

            if (!isCurrent(requestGeneration)) {
                return;
            }

            if (token !== sessionStorage.getItem("access_token")) {
                refreshPending = true;
                return;
            }

            if (response.status === 401) {
                return;
            }

            if (!response.ok) {
                throw new Error(
                    await readMoonlogBookmarkError(response),
                );
            }

            const data = await response.json();

            if (typeof data?.saved !== "boolean") {
                throw new Error(
                    "保存状態の形式が正しくありません。",
                );
            }

            if (isCurrent(requestGeneration)) {
                if (
                    token
                    !== sessionStorage.getItem("access_token")
                ) {
                    refreshPending = true;
                } else {
                    saved = data.saved;
                }
            }
        } catch (cause) {
            if (isCurrent(requestGeneration)) {
                console.error(cause);

                showFeedback(
                    "保存状態を取得できませんでした。"
                    + "保存ボタンから保存できます。",
                );
            }
        } finally {
            finishRequest();
        }
    }

    button.addEventListener("click", async () => {
        if (busy || refreshPending || !active) {
            return;
        }

        busy = true;

        const requestGeneration = generation;

        // 未確認の場合も必ず保存を要求し、誤って解除しない。
        const desired = saved !== true;

        showFeedback("");
        render();

        try {
            const response = await requestMoonlogBookmark(
                path,
                {
                    method: desired ? "PUT" : "DELETE",
                },
            );

            if (
                response === null
                || !isCurrent(requestGeneration)
            ) {
                return;
            }

            if (response.status !== 204) {
                throw new Error(
                    await readMoonlogBookmarkError(response),
                );
            }

            saved = desired;

            showFeedback(saved
                ? "ブックマークに保存しました。"
                : "ブックマークを解除しました。");
        } catch (cause) {
            if (isCurrent(requestGeneration)) {
                console.error(cause);

                saved = null;

                showFeedback(
                    "保存状態を確認できませんでした。"
                    + "ページを再読み込みして確認してください。",
                );
            }
        } finally {
            finishRequest();
        }
    });

    window.addEventListener("pagehide", () => {
        active = false;

        // 遷移前に開始されたリクエストの結果を無効にする。
        generation += 1;

        refreshPending = true;
        saved = null;

        showFeedback("");
        render();
    });

    window.addEventListener("pageshow", event => {
        if (event.persisted) {
            active = true;
            void refreshState();
        }
    });

    button.hidden = false;

    await refreshState();
}