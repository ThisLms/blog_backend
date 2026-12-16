"use strict";

const loginForm = document.getElementById("login-form");
const loginError = document.getElementById("login-error");
const loginButton = loginForm.querySelector("button[type='submit']");
const mfaPanel = createMoonlogMfaPanel(document.getElementById("login-mfa"));
let loginBusy = false;
let loginActive = true;
loginButton.disabled = false;

loginForm.addEventListener("submit", async event => {
    event.preventDefault();
    if (loginBusy || !loginActive) return;
    loginError.hidden = true;
    const loginId = document.getElementById("login-id").value.trim();
    const passwordInput = document.getElementById("login-password");
    const password = passwordInput.value;
    if (!loginId || !password) {
        loginError.textContent = "IDとパスワードを入力してください。";
        loginError.hidden = false;
        return;
    }
    if ([...loginId].length > 20 || [...password].length > 15) {
        loginError.textContent = "IDは20文字以内、パスワードは15文字以内で入力してください。";
        loginError.hidden = false;
        return;
    }
    loginBusy = true;
    loginButton.disabled = true;
    try {
        clearMoonlogSession();
        const response = await fetch("https://api.moonlog.dev/auth/login", {
            method: "POST", credentials: "include", cache: "no-store",
            headers: {"Content-Type": "application/json"},
            body: JSON.stringify({login_id: loginId, password}),
        });
        const data = await readMfaResponse(response);
        if (!loginActive) return;
        if (data.mfa_required === true) {
            mfaPanel.begin(data);
            loginForm.hidden = true;
        } else {
            saveMoonlogSession(data);
            location.assign("/index.html");
        }
    } catch (cause) {
        if (loginActive) {
            loginError.textContent = cause instanceof TypeError
                ? "通信に失敗しました。時間をおいて再試行してください。"
                : cause.message;
            loginError.hidden = false;
        }
    } finally {
        passwordInput.value = "";
        loginBusy = false;
        loginButton.disabled = false;
    }
});
window.addEventListener("pagehide", () => {
    loginActive = false;
    document.getElementById("login-password").value = "";
});
window.addEventListener("pageshow", event => {
    if (event.persisted) location.reload();
});