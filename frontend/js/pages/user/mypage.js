'use strict';

async function initMyPage() {
    const status = document.getElementById("mypage-status");
    const error = document.getElementById("mypage-error");
    const content = document.getElementById("mypage-content");

    function requestProfile() {
        const token = sessionStorage.getItem("access_token");

        return fetch("https://api.moonlog.dev/users/me", {
            headers: {
                Authorization: `Bearer ${token}`,
            },
            cache: "no-store",
        });
    }

    try {
        if (!(await requireAuth())) return;

        let response = await requestProfile();

        if (response.status === 401) {
            if (!(await requireAuth())) return;

            response = await requestProfile();
        }

        if (response.status === 401) {
            sessionStorage.removeItem("access_token");
            sessionStorage.removeItem("user_info");
            location.href = "/pages/auth/login.html";
            return;
        }

        if (!response.ok) {
            throw new Error(
                `会員情報を取得できませんでした (${response.status})。`
            );
        }

        const profile = await response.json();

        if (
            !profile ||
            typeof profile.login_id !== "string" ||
            typeof profile.user_name !== "string" ||
            typeof profile.email !== "string" ||
            !["ADMIN", "USER"].includes(profile.authority_name) ||
            ![null, 1, 2].includes(profile.gender) ||
            (
                profile.birthday !== null &&
                typeof profile.birthday !== "string"
            ) ||
            (
                profile.introduction !== null &&
                typeof profile.introduction !== "string"
            ) ||
            (
                profile.join_date !== null &&
                typeof profile.join_date !== "string"
            )
        ) {
            throw new Error("会員情報の形式が正しくありません。");
        }

        document.getElementById("mypage-login-id").textContent =
            profile.login_id;

        document.getElementById("mypage-user-name").textContent =
            profile.user_name;

        document.getElementById("mypage-email").textContent =
            profile.email;

        const genderLabels = {
            1: "男性",
            2: "女性",
        };

        document.getElementById("mypage-gender").textContent =
            genderLabels[profile.gender] || "未設定";

        document.getElementById("mypage-birthday").textContent =
            profile.birthday || "未設定";

        document.getElementById("mypage-introduction").textContent =
            profile.introduction?.trim() ? profile.introduction : "未設定";

        const joinDate = document.getElementById("mypage-join-date");

        if (profile.join_date) {
            joinDate.dateTime = profile.join_date;
            joinDate.textContent = profile.join_date.replace("T", " ");
        } else {
            joinDate.textContent = "未設定";
        }

        document.getElementById("mypage-authority").textContent =
            profile.authority_name === "ADMIN" ? "管理者" : "一般会員";

        document.getElementById("mypage-admin").hidden =
            profile.authority_name !== "ADMIN";

        sessionStorage.setItem("user_info", JSON.stringify({
            user_name: profile.user_name,
            authority_name: profile.authority_name,
        }));

        window.dispatchEvent(
            new Event("moonlog:user-info-changed")
        );

        content.hidden = false;

        void loadMyMfaSummary().catch(() => {
            document.getElementById("mypage-mfa-status").textContent =
                "状態を取得できませんでした。設定画面から確認してください。";
        });
    } catch (cause) {
        console.error(cause);

        error.textContent = cause instanceof TypeError
            ? "会員情報を読み込めませんでした。通信状況を確認してください。"
            : cause.message;

        error.hidden = false;
    } finally {
        status.hidden = true;
    }
}

initMyPage();

async function loadMyMfaSummary() {
    const response = await requestMfaAuthenticated("/auth/mfa");
    if (response === null) return;
    const data = await readMfaResponse(response);
    if (typeof data.enabled !== "boolean") throw new Error("Invalid MFA status");
    document.getElementById("mypage-mfa-status").textContent = data.enabled
        ? "二段階認証: 有効"
        : "二段階認証: 未設定。アカウント保護のため設定できます。";
}

window.addEventListener("pageshow", event => {
    if (event.persisted) location.reload();
});

window.addEventListener("pagehide", () => {
    document.getElementById("mypage-content").hidden = true;
});