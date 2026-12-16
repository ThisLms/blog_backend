'use strict';

async function initWithdrawPage() {
    const status = document.getElementById("withdraw-status");
    const error = document.getElementById("withdraw-error");
    const content = document.getElementById("withdraw-content");
    const form = document.getElementById("withdraw-form");
    const fields = document.getElementById("withdraw-fields");
    const password = document.getElementById("withdraw-password");
    const confirmation = document.getElementById("withdraw-confirm");

    let expectedPostCount = null;
    let submitting = false;

    function showError(message) {
        error.textContent = message;
        error.hidden = false;
    }

    function clearError() {
        error.textContent = "";
        error.hidden = true;
    }

    function clearSession() {
        sessionStorage.removeItem("access_token");
        sessionStorage.removeItem("user_info");
        sessionStorage.removeItem("mfa_recovery_ticket");
    }

    async function requestWithdrawal(method, payload) {
        function sendRequest() {
            const token = sessionStorage.getItem("access_token");

            const options = {
                method,
                credentials: "include",
                cache: "no-store",
                headers: {
                    Authorization: `Bearer ${token}`,
                },
            };

            if (payload !== undefined) {
                options.headers["Content-Type"] = "application/json";
                options.body = JSON.stringify(payload);
            }

            const url = method === "GET"
                ? "https://api.moonlog.dev/users/me/withdrawal"
                : "https://api.moonlog.dev/users/me";

            return fetch(url, options);
        }

        let response = await sendRequest();

        if (response.status === 401) {
            if (!(await requireAuth())) {
                return null;
            }

            response = await sendRequest();
        }

        if (response.status === 401) {
            clearSession();
            location.href = "/pages/auth/login.html";
            return null;
        }

        return response;
    }

    async function readError(response) {
        const data = await response.json().catch(() => null);

        if (typeof data?.detail === "string") {
            return data.detail;
        }

        if (response.status === 422) {
            return "入力内容を確認してください。";
        }

        return `退会処理に失敗しました (${response.status})。`;
    }

    form.addEventListener("submit", async event => {
        event.preventDefault();

        if (submitting || expectedPostCount === null) {
            return;
        }

        clearError();

        if (!password.value || !confirmation.checked) {
            showError(
                "現在のパスワードを入力し、削除への同意を確認してください。",
            );
            return;
        }

        const payload = {
            password: password.value,
            confirmed: confirmation.checked,
            expected_post_count: expectedPostCount,
        };

        submitting = true;
        fields.disabled = true;

        try {
            const response = await requestWithdrawal("DELETE", payload);

            if (response === null) {
                return;
            }

            if (response.status !== 204) {
                throw new Error(await readError(response));
            }

            // 204レスポンスにはJSON本文がない
            clearSession();
            location.replace("/index.html");
        } catch (cause) {
            console.error(cause);

            showError(cause instanceof TypeError
                ? "通信に失敗しました。退会が完了している可能性もあるため、状態を確認してください。"
                : cause.message);
        } finally {
            password.value = "";
            confirmation.checked = false;
            submitting = false;
            fields.disabled = false;
        }
    });

    try {
        if (!(await requireAuth())) {
            return;
        }

        const response = await requestWithdrawal("GET");

        if (response === null) {
            return;
        }

        if (!response.ok) {
            throw new Error(await readError(response));
        }

        const data = await response.json();

        if (
            !data ||
            typeof data.login_id !== "string" ||
            typeof data.user_name !== "string" ||
            !Number.isSafeInteger(data.post_count) ||
            data.post_count < 0 ||
            typeof data.can_withdraw !== "boolean" ||
            typeof data.reason !== "string"
        ) {
            throw new Error("退会情報の形式が正しくありません。");
        }

        document.getElementById("withdraw-login-id").textContent =
            data.login_id;

        document.getElementById("withdraw-user-name").textContent =
            data.user_name;

        document.getElementById("withdraw-post-count").textContent =
            `${data.post_count}件`;

        expectedPostCount = data.post_count;
        content.hidden = false;

        if (!data.can_withdraw) {
            showError(data.reason);
            return;
        }

        form.hidden = false;
    } catch (cause) {
        console.error(cause);

        showError(cause instanceof TypeError
            ? "退会情報を読み込めませんでした。通信状況を確認してください。"
            : cause.message);
    } finally {
        status.hidden = true;
    }
}

initWithdrawPage();