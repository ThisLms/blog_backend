'use strict';

async function initAdminPage() {
    const status = document.getElementById("admin-status");
    const error = document.getElementById("admin-error");
    const content = document.getElementById("admin-content");
    const userName = document.getElementById("admin-user-name");

    function requestAdmin() {
        const token = sessionStorage.getItem("access_token");

        return fetch("https://api.moonlog.dev/admin/me", {
            headers: {
                Authorization: `Bearer ${token}`,
            },
            cache: "no-store",
        });
    }

    async function readErrorMessage(response) {
        const data = await response.json().catch(() => null);

        if (typeof data?.detail === "string") {
            return data.detail;
        }

        return `管理者情報を確認できませんでした (${response.status})。`;
    }

    try {
        if (!(await requireAuth())) {
            return;
        }

        let response = await requestAdmin();

        if (response.status === 401) {
            if (!(await requireAuth())) {
                return;
            }

            response = await requestAdmin();
        }

        if (response.status === 401) {
            sessionStorage.removeItem("access_token");
            sessionStorage.removeItem("user_info");
            location.href = "/pages/auth/login.html";
            return;
        }

        if (response.status === 403) {
            throw new Error("管理者のみ利用できます。");
        }

        if (!response.ok) {
            throw new Error(await readErrorMessage(response));
        }

        const admin = await response.json();

        if (
            !admin ||
            typeof admin.user_name !== "string" ||
            admin.authority_name !== "ADMIN"
        ) {
            throw new Error("管理者情報の形式が正しくありません。");
        }

        userName.textContent = `${admin.user_name}さん`;

        sessionStorage.setItem("user_info", JSON.stringify({
            user_name: admin.user_name,
            authority_name: admin.authority_name,
        }));

        window.dispatchEvent(
            new Event("moonlog:user-info-changed")
        );

        content.hidden = false;
    } catch (cause) {
        console.error(cause);

        error.textContent = cause instanceof TypeError
            ? "管理者情報を読み込めませんでした。通信状況を確認してください。"
            : cause.message;

        error.hidden = false;
    } finally {
        status.hidden = true;
    }
}

initAdminPage();