"use strict";

async function initSecurityPage() {
    const status = document.getElementById("security-status");
    const error = document.getElementById("security-error");
    const form = document.getElementById("security-form");
    const fields = document.getElementById("security-fields");
    const password = document.getElementById("security-password");
    const code = document.getElementById("security-code");
    const codeField = document.getElementById("security-code-field");
    const action = document.getElementById("security-action");
    const disableWarning = document.getElementById("security-disable-warning");
    const disableConfirm = document.getElementById("security-disable-confirm");
    const recoveryInfo = document.getElementById("security-recovery-info");
    const panel = createMoonlogMfaPanel(document.getElementById("security-mfa"));
    let busy = false;
    let active = true;
    let ready = false;
    let recoveryTicket = sessionStorage.getItem("mfa_recovery_ticket");
    if (!/^[A-Za-z0-9_-]{43}$/.test(recoveryTicket || "")) {
        recoveryTicket = null;
        sessionStorage.removeItem("mfa_recovery_ticket");
    }

    function renderAction() {
        const usesGrant = action.value === "reset" && Boolean(recoveryTicket);
        const needsCode = action.value !== "enable" && !usesGrant;
        codeField.hidden = !needsCode;
        code.required = needsCode;
        code.value = "";
        recoveryInfo.hidden = !usesGrant;
        disableWarning.hidden = action.value !== "disable";
        disableConfirm.required = action.value === "disable";
        disableConfirm.checked = false;
    }
    action.addEventListener("change", renderAction);
    document.getElementById("security-normal-factor").addEventListener("click", () => {
        recoveryTicket = null;
        sessionStorage.removeItem("mfa_recovery_ticket");
        renderAction();
    });

    form.addEventListener("submit", async event => {
        event.preventDefault();
        if (!ready || busy || !active) return;
        if (action.value === "disable" && !disableConfirm.checked) return;
        if (![...password.value].length || [...password.value].length > 15) {
            error.textContent = "現在のパスワードは1〜15文字で入力してください。";
            error.hidden = false;
            password.focus();
            return;
        }
        busy = true;
        fields.disabled = true;
        error.hidden = true;
        try {
            const selected = action.value;
            const setup = ["enable", "reset"].includes(selected);
            const path = setup ? "/auth/mfa/setup/start"
                : selected === "disable" ? "/auth/mfa/disable" : "/auth/mfa/recovery/regenerate";
            const payload = {password: password.value, code: code.value.trim()};
            if (setup) {
                payload.action = selected;
                if (selected === "reset" && recoveryTicket) payload.recovery_ticket = recoveryTicket;
            }
            const response = await requestMfaAuthenticated(path, {
                method: "POST", headers: {"Content-Type": "application/json"},
                body: JSON.stringify(payload),
            });
            if (response === null || !active) return;
            const data = await readMfaResponse(response);
            if (!active) return;
            if (setup) panel.begin(data);
            else panel.showPolicyResult(data, selected === "disable"
                ? "二段階認証を無効にしました" : "復旧コードを再発行しました", selected !== "disable");
            form.hidden = true;
            status.hidden = true;
        } catch (cause) {
            if (active) {
                error.textContent = cause instanceof TypeError
                    ? "結果を確認できませんでした。再操作の前に再ログインして設定を確認してください。"
                    : cause.message;
                error.hidden = false;
            }
        } finally {
            password.value = "";
            code.value = "";
            busy = false;
            fields.disabled = false;
        }
    });

    window.addEventListener("pagehide", () => {
        active = false;
        password.value = "";
        code.value = "";
    });
    try {
        if (!(await requireAuth())) return;
        const response = await requestMfaAuthenticated("/auth/mfa");
        if (response === null) return;
        const data = await readMfaResponse(response);
        if (!active) return;
        if (typeof data.enabled !== "boolean" || !Number.isInteger(data.recovery_remaining)
            || data.recovery_remaining < 0 || data.recovery_remaining > 10
            || (!data.enabled && data.recovery_remaining !== 0)) {
            throw new Error("認証設定の形式が正しくありません。");
        }
        action.replaceChildren();
        const choices = data.enabled
            ? [["reset", "認証アプリを再登録する"], ["recovery", "復旧コードを再発行する"], ["disable", "二段階認証を無効にする"]]
            : [["enable", "二段階認証を設定する"]];
        for (const [value, label] of choices) {
            const option = document.createElement("option");
            option.value = value;
            option.textContent = label;
            action.append(option);
        }
        action.value = choices[0][0];
        if (!data.enabled) {
            recoveryTicket = null;
            sessionStorage.removeItem("mfa_recovery_ticket");
        }
        status.textContent = data.enabled
            ? `二段階認証は有効です。未使用の復旧コード: ${data.recovery_remaining}個`
            : "二段階認証は未設定です。現在はパスワードでログインします。";
        renderAction();
        ready = true;
        form.hidden = false;
    } catch (cause) {
        if (active) {
            status.hidden = true;
            error.textContent = cause instanceof TypeError
                ? "認証設定を読み込めませんでした。時間をおいて再試行してください。"
                : cause.message;
            error.hidden = false;
        }
    }
}

initSecurityPage().catch(() => {
    const error = document.getElementById("security-error");
    error.textContent = "画面を初期化できませんでした。再読み込みしてください。";
    error.hidden = false;
});
window.addEventListener("pageshow", event => {
    if (event.persisted) location.reload();
});