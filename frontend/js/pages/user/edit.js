'use strict';

async function initProfileEditPage() {
    const form = document.getElementById("profile-edit-form");
    const fields = document.getElementById("profile-edit-fields");
    const status = document.getElementById("profile-edit-status");
    const error = document.getElementById("profile-edit-error");

    const loginId = document.getElementById("profile-edit-login-id");
    const userName = document.getElementById("profile-edit-user-name");
    const email = document.getElementById("profile-edit-email");
    const gender = document.getElementById("profile-edit-gender");
    const birthday = document.getElementById("profile-edit-birthday");
    const introduction = document.getElementById("profile-edit-introduction");
    const introductionPublic = document.getElementById("profile-edit-introduction-public");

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

    async function requestProfile(method, payload) {
        function sendRequest() {
            const token = sessionStorage.getItem("access_token");

            const options = {
                method,
                headers: {
                    Authorization: `Bearer ${token}`,
                },
                cache: "no-store",
            };

            if (payload !== undefined) {
                options.headers["Content-Type"] = "application/json";
                options.body = JSON.stringify(payload);
            }

            return fetch(
                "https://api.moonlog.dev/users/me",
                options,
            );
        }

        let response = await sendRequest();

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

    async function readErrorMessage(response, fallback) {
        const data = await response.json().catch(() => null);

        if (typeof data?.detail === "string") {
            return data.detail;
        }

        if (response.status === 422) {
            return "入力内容を確認してください。";
        }

        return fallback;
    }

    function isProfile(value) {
        return (
            value !== null &&
            typeof value === "object" &&
            typeof value.login_id === "string" &&
            typeof value.user_name === "string" &&
            typeof value.email === "string" &&
            typeof value.introduction_public === "boolean" &&
            ["ADMIN", "USER"].includes(value.authority_name) &&
            [null, 1, 2].includes(value.gender) &&
            (
                value.birthday === null ||
                typeof value.birthday === "string"
            ) &&
            (
                value.introduction === null ||
                typeof value.introduction === "string"
            )
        );
    }

    form.addEventListener("submit", async event => {
        event.preventDefault();

        if (submitting) {
            return;
        }

        clearError();

        const payload = {
            user_name: userName.value.trim(),
            email: email.value.trim(),
            gender: gender.value,
            birthday: birthday.value,
            introduction: introduction.value,
            introduction_public: introductionPublic.checked
        };

        if (
            !payload.user_name ||
            [...payload.user_name].length > 25
        ) {
            showError("表示名は1〜25文字で入力してください。");
            userName.focus();
            return;
        }

        if (
            !payload.email ||
            [...payload.email].length > 70
        ) {
            showError(
                "メールアドレスは1〜70文字で入力してください。",
            );
            email.focus();
            return;
        }

        if (!["", "1", "2"].includes(payload.gender)) {
            showError("性別の選択が正しくありません。");
            return;
        }

        if ([...payload.introduction].length > 2000) {
            showError("自己紹介は2,000文字以内で入力してください。");
            introduction.focus();
            return;
        }

        submitting = true;
        fields.disabled = true;

        try {
            const response = await requestProfile("PATCH", payload);

            if (response === null) {
                return;
            }

            if (!response.ok) {
                throw new Error(await readErrorMessage(
                    response,
                    `会員情報を保存できませんでした (${response.status})。`,
                ));
            }

            const profile = await response.json();

            if (!isProfile(profile)) {
                throw new Error(
                    "保存結果を確認できませんでした。マイページで確認してください。",
                );
            }

            sessionStorage.setItem("user_info", JSON.stringify({
                user_name: profile.user_name,
                authority_name: profile.authority_name,
            }));

            window.dispatchEvent(
                new Event("moonlog:user-info-changed")
            );

            location.href = "./mypage.html";
        } catch (cause) {
            console.error(cause);

            showError(cause instanceof TypeError
                ? "通信に失敗しました。保存された可能性があるため、マイページで確認してください。"
                : cause.message);
        } finally {
            submitting = false;
            fields.disabled = false;
        }
    });

    try {
        if (!(await requireAuth())) {
            return;
        }

        const response = await requestProfile("GET");

        if (response === null) {
            return;
        }

        if (!response.ok) {
            throw new Error(await readErrorMessage(
                response,
                `会員情報を取得できませんでした (${response.status})。`,
            ));
        }

        const profile = await response.json();

        if (!isProfile(profile)) {
            throw new Error("会員情報の形式が正しくありません。");
        }

        loginId.value = profile.login_id;
        userName.value = profile.user_name;
        email.value = profile.email;
        gender.value = profile.gender === null
            ? ""
            : String(profile.gender);
        birthday.value = profile.birthday || "";
        introduction.value = profile.introduction || "";
        introductionPublic.checked = profile.introduction_public;

        form.hidden = false;
    } catch (cause) {
        console.error(cause);

        showError(cause instanceof TypeError
            ? "会員情報を読み込めませんでした。通信状況を確認してください。"
            : cause.message);
    } finally {
        status.hidden = true;
    }
}

initProfileEditPage();