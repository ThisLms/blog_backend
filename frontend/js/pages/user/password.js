"use strict";

async function initPasswordChangePage() {
    const form = document.getElementById("profile-edit-form");
    const fields = document.getElementById("profile-edit-fields");
    const status = document.getElementById("profile-edit-status");
    const error = document.getElementById("profile-edit-error");

    const currentPassword = document.getElementById("password-current");
    const newPassword = document.getElementById("password-new");
    const confirmation = document.getElementById("password-confirm");

    let ready = false;
    let submitting = false;

    function showError(message) {
        error.textContent = message;
        error.hidden = false;
    }

    function clearError() {
        error.textContent = "";
        error.hidden = true;
    }

    function redirectToLogin() {
        sessionStorage.removeItem("access_token");
        sessionStorage.removeItem("user_info");
        location.href = "/pages/auth/login.html";
    }

    async function sendPasswordChange(payload) {
        function sendRequest() {
            const token = sessionStorage.getItem("access_token");

            return fetch(
                "https://api.moonlog.dev/users/me/password",
                {
                    method: "PATCH",
                    credentials: "include",
                    headers: {
                        Authorization: `Bearer ${token}`,
                        "Content-Type": "application/json",
                    },
                    body: JSON.stringify(payload),
                    cache: "no-store",
                },
            );
        }

        let response = await sendRequest();

        // 認証で拒否された場合のみ、認証を確認して1回再送する。
        if (response.status === 401) {
            if (!(await requireAuth())) {
                return null;
            }

            response = await sendRequest();
        }

        if (response.status === 401) {
            redirectToLogin();
            return null;
        }

        return response;
    }

    async function readErrorMessage(response) {
        const data = await response.json().catch(() => null);

        if (typeof data?.detail === "string") {
            return data.detail;
        }

        if (response.status === 422) {
            return "入力内容を確認してください。";
        }

        return (
            "変更結果を確認できませんでした。"
            + "再操作の前に、新しいパスワードで"
            + "ログインできるか確認してください。"
        );
    }

    form.addEventListener("submit", async event => {
        event.preventDefault();

        if (!ready || submitting) {
            return;
        }

        clearError();

        // パスワードの空白は削除しない。
        const payload = {
            current_password: currentPassword.value,
            new_password: newPassword.value,
        };

        const currentLength = [...payload.current_password].length;
        const newLength = [...payload.new_password].length;

        if (currentLength < 1 || currentLength > 15) {
            showError(
                "現在のパスワードは1〜15文字で入力してください。",
            );
            currentPassword.focus();
            return;
        }

        if (newLength < 6 || newLength > 15) {
            showError(
                "新しいパスワードは6〜15文字で入力してください。",
            );
            newPassword.focus();
            return;
        }

        if (payload.current_password === payload.new_password) {
            showError(
                "現在とは異なるパスワードを入力してください。",
            );
            newPassword.focus();
            return;
        }

        if (payload.new_password !== confirmation.value) {
            showError("新しいパスワードが一致しません。");
            confirmation.focus();
            return;
        }

        submitting = true;
        fields.disabled = true;

        try {
            const response = await sendPasswordChange(payload);

            if (response === null) {
                return;
            }

            if (response.status !== 204) {
                throw new Error(await readErrorMessage(response));
            }

            // 204は本文を持たないため、JSONとして読み込まない。
            form.reset();
            ready = false;
            form.hidden = true;

            sessionStorage.removeItem("access_token");
            sessionStorage.removeItem("user_info");
            sessionStorage.removeItem("mfa_recovery_ticket");
            window.dispatchEvent(new Event("moonlog:user-info-changed"));
            status.textContent =
                "パスワードを変更し、すべてのログインを解除しました。新しいパスワードで再ログインしてください。";
            status.hidden = false;
        } catch (cause) {
            console.error(cause);

            showError(cause instanceof TypeError
                ? (
                    "通信中に問題が発生し、変更結果を確認できませんでした。"
                    + "再操作の前に、新しいパスワードで"
                    + "ログインできるか確認してください。"
                )
                : cause.message);
        } finally {
            submitting = false;
            fields.disabled = !ready;
        }
    });

    try {
        if (!(await requireAuth())) {
            return;
        }

        ready = true;
        fields.disabled = false;
        form.hidden = false;
    } catch (cause) {
        console.error(cause);

        showError(
            "認証状態を確認できませんでした。"
            + "時間をおいてページを再読み込みしてください。",
        );
    } finally {
        status.hidden = true;
    }
}

initPasswordChangePage();