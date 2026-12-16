"use strict";

let moonlogAuthCheck = null;

function requireAuth() {
    // 同じページの複数リクエストが同時にrefreshしないようにする。
    if (moonlogAuthCheck) return moonlogAuthCheck;
    moonlogAuthCheck = checkMoonlogAuthentication().finally(() => {
        moonlogAuthCheck = null;
    });
    return moonlogAuthCheck;
}

async function checkMoonlogAuthentication() {
    function loginAgain() {
        sessionStorage.removeItem("access_token");
        sessionStorage.removeItem("user_info");
        sessionStorage.removeItem("mfa_recovery_ticket");
        window.dispatchEvent(new Event("moonlog:user-info-changed"));
        location.href = "/pages/auth/login.html";
        return false;
    }
    const token = sessionStorage.getItem("access_token");
    if (!token) return loginAgain();
    const response = await fetch("https://api.moonlog.dev/auth/me", {
        headers: {Authorization: `Bearer ${token}`}, cache: "no-store",
    });
    if (response.ok) return true;
    if (response.status !== 401) {
        throw new Error(`認証状態を確認できませんでした (${response.status})。`);
    }
    const data = await response.json();
    if (data.detail === "invalid" || data.detail === "not") return loginAgain();
    if (data.detail !== "expire") throw new Error("認証エラーを確認できませんでした。");

    async function refresh() {
        // 別のログインで書き換えられていたら元の要求を継続しない。
        if (sessionStorage.getItem("access_token") !== token) {
            location.reload();
            return false;
        }
        const renewed = await fetch("https://api.moonlog.dev/auth/refresh", {
            method: "POST", credentials: "include", cache: "no-store",
            headers: {Authorization: `Bearer ${token}`},
        });
        if (renewed.status === 401) return loginAgain();
        if (!renewed.ok) {
            throw new Error(`トークンを更新できませんでした (${renewed.status})。`);
        }
        const result = await renewed.json();
        if (typeof result?.access_token !== "string" || !result.access_token
            || typeof result.user_info?.user_name !== "string"
            || !["ADMIN", "USER"].includes(result.user_info?.authority_name)) {
            throw new Error("更新結果を確認できませんでした。再ログインしてください。");
        }
        if (sessionStorage.getItem("access_token") !== token) {
            location.reload();
            return false;
        }
        sessionStorage.setItem("access_token", result.access_token);
        sessionStorage.setItem("user_info", JSON.stringify(result.user_info));
        window.dispatchEvent(new Event("moonlog:user-info-changed"));
        return true;
    }

    // Web Locks are shared by tabs of the same origin (not by www/other origins).
    if (navigator.locks?.request) {
        return navigator.locks.request("moonlog-auth-refresh", refresh);
    }
    return refresh();
}