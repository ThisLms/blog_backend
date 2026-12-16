"use strict";

async function requestMoonlogFollow(path, options = {}) {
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

async function readMoonlogFollowError(response) {
    const data = await response.json().catch(() => null);

    return typeof data?.detail === "string"
        ? data.detail
        : `フォローの処理に失敗しました (${response.status})。`;
}

const initializedMoonlogFollowButtons = new WeakSet();

async function initializeProfileFollow(userId) {
    const button = document.getElementById("public-profile-follow");
    const feedback =
        document.getElementById("public-profile-follow-status");

    if (!button || !feedback) {
        throw new Error(
            "フォローボタンの表示要素が見つかりません。",
        );
    }

    if (
        !Number.isSafeInteger(userId)
        || userId < 1
        || userId > 2_147_483_647
    ) {
        throw new Error("ユーザーIDが正しくありません。");
    }

    if (initializedMoonlogFollowButtons.has(button)) {
        return;
    }

    initializedMoonlogFollowButtons.add(button);

    const path = `/follows/${userId}`;

    let following = null;
    let busy = false;
    let active = true;
    let canFollow = true;

    function showFeedback(message) {
        feedback.textContent = message;
        feedback.hidden = !message;
    }

    function render() {
        button.hidden = !canFollow;
        button.disabled = busy || !active;

        if (following === null) {
            button.removeAttribute("aria-pressed");
        } else {
            button.setAttribute(
                "aria-pressed",
                String(following),
            );
        }

        button.classList.toggle(
            "is-following",
            following === true,
        );

        if (busy) {
            button.textContent = "処理中…";
        } else if (!sessionStorage.getItem("access_token")) {
            button.textContent = "ログインしてフォロー";
        } else if (following === null) {
            button.textContent = "フォロー状態を確認";
        } else {
            button.textContent = following
                ? "フォロー解除"
                : "フォローする";
        }
    }

    async function loadState() {
        busy = true;
        render();

        try {
            const response = await requestMoonlogFollow(path);

            if (!active || response === null) {
                return;
            }

            if (!response.ok) {
                if (response.status === 404) {
                    canFollow = false;
                }

                throw new Error(
                    await readMoonlogFollowError(response),
                );
            }

            const data = await response.json();

            if (!active) {
                return;
            }

            if (
                typeof data?.following !== "boolean"
                || typeof data?.can_follow !== "boolean"
            ) {
                throw new Error(
                    "フォロー状態の形式が正しくありません。",
                );
            }

            following = data.following;
            canFollow = data.can_follow;
            showFeedback("");
        } catch (cause) {
            console.error(cause);

            if (active) {
                following = null;

                showFeedback(cause instanceof TypeError
                    ? "通信に失敗しました。ボタンから状態を再確認できます。"
                    : cause.message);
            }
        } finally {
            busy = false;

            if (active) {
                render();
            }
        }
    }

    button.addEventListener("click", async () => {
        if (busy || !active || !canFollow) {
            return;
        }

        // 未ログイン時は明示的な操作でログインを案内する。
        if (!sessionStorage.getItem("access_token")) {
            await requestMoonlogFollow(path);
            return;
        }

        // 状態が不明なときは、変更せず再確認する。
        if (following === null) {
            await loadState();
            return;
        }

        const desired = !following;

        busy = true;
        showFeedback("");
        render();

        try {
            const response = await requestMoonlogFollow(path, {
                method: desired ? "PUT" : "DELETE",
            });

            if (!active || response === null) {
                return;
            }

            if (response.status !== 204) {
                if (response.status === 404) {
                    canFollow = false;
                }

                throw new Error(
                    await readMoonlogFollowError(response),
                );
            }

            following = desired;

            showFeedback(desired
                ? "フォローしました。メール通知は送信されません。"
                : "フォローを解除しました。");
        } catch (cause) {
            console.error(cause);

            if (active) {
                // 通信失敗時はサーバー側だけ完了している可能性がある。
                following = null;

                showFeedback(cause instanceof TypeError
                    ? "結果を確認できませんでした。ボタンから状態を再確認してください。"
                    : cause.message);
            }
        } finally {
            busy = false;

            if (active) {
                render();
            }
        }
    });

    window.addEventListener("pagehide", () => {
        active = false;
        render();
    });

    // 公開ページは未ログインでも閲覧できる。
    render();

    if (sessionStorage.getItem("access_token")) {
        await loadState();
    }
}