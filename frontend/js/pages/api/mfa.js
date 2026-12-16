"use strict";

function clearMoonlogSession() {
    sessionStorage.removeItem("access_token");
    sessionStorage.removeItem("user_info");
    sessionStorage.removeItem("mfa_recovery_ticket");
    window.dispatchEvent(new Event("moonlog:user-info-changed"));
}

function saveMoonlogSession(data) {
    if (typeof data?.access_token !== "string" || !data.access_token
        || typeof data.user_info?.user_name !== "string"
        || !["ADMIN", "USER"].includes(data.user_info?.authority_name)
        || (data.recovery_ticket !== undefined
            && (typeof data.recovery_ticket !== "string"
                || !/^[A-Za-z0-9_-]{43}$/.test(data.recovery_ticket)))) {
        throw new Error("ログイン結果を確認できませんでした。再ログインしてください。");
    }
    sessionStorage.setItem("access_token", data.access_token);
    sessionStorage.setItem("user_info", JSON.stringify(data.user_info));
    sessionStorage.removeItem("mfa_recovery_ticket");
    if (data.recovery_ticket) {
        // This is a 5-minute reset-only grant, not a TOTP seed or login token.
        sessionStorage.setItem("mfa_recovery_ticket", data.recovery_ticket);
    }
    window.dispatchEvent(new Event("moonlog:user-info-changed"));
}

async function readMfaResponse(response) {
    const data = await response.json().catch(() => null);
    if (!response.ok) {
        throw new Error(typeof data?.detail === "string"
            ? data.detail : `認証処理に失敗しました (${response.status})。`);
    }
    if (!data || typeof data !== "object") {
        throw new Error("処理結果を確認できませんでした。再ログインして設定を確認してください。");
    }
    return data;
}

async function requestMfaAuthenticated(path, options = {}) {
    if (!sessionStorage.getItem("access_token")) {
        await requireAuth();
        return null;
    }
    function send() {
        const headers = new Headers(options.headers);
        headers.set("Authorization", `Bearer ${sessionStorage.getItem("access_token")}`);
        return fetch(`https://api.moonlog.dev${path}`, {
            ...options, headers, credentials: "include", cache: "no-store",
        });
    }
    let response = await send();
    if (response.status === 401) {
        if (!(await requireAuth())) return null;
        response = await send();
    }
    if (response.status === 401) {
        clearMoonlogSession();
        location.href = "/pages/auth/login.html";
        return null;
    }
    return response;
}

function createMoonlogMfaPanel(host) {
    host.classList.add("mfa-panel");
    // Static template only; server-provided names/keys/codes use textContent.
    host.innerHTML = `
        <h3 id="mfa-title">二段階認証</h3>
        <p id="mfa-help"></p>
        <div class="mfa-workspace">
        <div id="mfa-enrollment" hidden>
            <img id="mfa-qr" alt="認証アプリ登録用QRコード" width="240" height="240">
            <details><summary>手動入力用のキーを表示</summary><code id="mfa-secret"></code></details>
        </div>
        <form id="mfa-form">
            <label for="mfa-code">認証コード</label>
            <input id="mfa-code" type="text" autocomplete="one-time-code"
                maxlength="35" required spellcheck="false" autocapitalize="off">
            <button id="mfa-submit" type="submit">確認する</button>
        </form>
        </div>
        <p id="mfa-error" role="alert" hidden></p>
        <section id="mfa-recovery" aria-labelledby="mfa-recovery-title" hidden>
            <h4 id="mfa-recovery-title">復旧コードの保管</h4>
            <div class="mfa-recovery-layout">
                <pre id="mfa-recovery-codes" aria-label="使い捨ての復旧コード10個"></pre>
                <div class="mfa-recovery-guide">
                    <p class="mfa-recovery-badge">今回のみ表示・各コード1回限り</p>
                    <p>認証アプリを使えないときのログインに使用します。
                    他人と共有せず、安全な場所に保管してください。</p>
                    <button id="mfa-download" type="button">テキストで保存</button>
                    <label class="mfa-confirm"><input id="mfa-saved" type="checkbox">安全な場所に保存しました</label>
                    <button id="mfa-continue" type="button" disabled>ログインへ</button>
                </div>
            </div>
        </section>
        <p id="mfa-done" role="status" hidden></p>
        <div id="mfa-navigation" class="mfa-navigation">
            <a href="/pages/auth/login.html">ログインからやり直す</a>
            <a id="mfa-cancel" href="/pages/user/security.html">設定画面に戻る</a>
        </div>`;
    const get = id => host.querySelector(`#${id}`);
    const form = get("mfa-form");
    const code = get("mfa-code");
    const submit = get("mfa-submit");
    const error = get("mfa-error");
    let challenge = null;
    let mode = null;
    let busy = false;
    let active = true;
    let unsaved = false;

    function clearSecrets() {
        challenge = null;
        get("mfa-qr").removeAttribute("src");
        get("mfa-secret").textContent = "";
        get("mfa-recovery-codes").textContent = "";
        code.value = "";
        unsaved = false;
    }

    function showPolicyResult(data, label, expectsCodes = true) {
        if (data?.reauth_required !== true) {
            throw new Error("設定変更の結果を確認できませんでした。再ログインしてください。");
        }
        clearMoonlogSession();
        clearSecrets();
        host.hidden = false;
        get("mfa-title").textContent = label;
        get("mfa-help").textContent = expectsCodes
            ? "すべてのログインを解除しました。登録確認や直前の操作に使った認証コードは再使用できません。アプリが次のコードに切り替わった後、再ログインしてください。"
            : "すべてのログインを解除しました。パスワードで再ログインしてください。";
        get("mfa-enrollment").hidden = true;
        get("mfa-cancel").hidden = true;
        form.hidden = true;
        error.hidden = true;
        get("mfa-recovery").hidden = true;
        get("mfa-done").hidden = true;
        get("mfa-navigation").hidden = false;
        if (expectsCodes) {
            const values = data.recovery_codes;
            if (!Array.isArray(values) || values.length !== 10 || !values.every(
                value => typeof value === "string" && /^(?:[A-F0-9]{8}-){3}[A-F0-9]{8}$/.test(value)
            )) {
                throw new Error("復旧コードを表示できませんでした。再ログイン後に再発行してください。");
            }
            get("mfa-recovery-codes").textContent = values.join("\n");
            get("mfa-recovery").hidden = false;
            get("mfa-navigation").hidden = true;
            get("mfa-saved").checked = false;
            get("mfa-continue").disabled = true;
            unsaved = true;
        } else {
            if (data.recovery_codes !== undefined) {
                throw new Error("設定変更の応答形式が正しくありません。再ログインして確認してください。");
            }
            get("mfa-done").textContent = "二段階認証を無効にしました。パスワードで再ログインしてください。";
            get("mfa-done").hidden = false;
        }
    }

    function begin(data) {
        clearSecrets();
        const setup = data?.setup_required === true;
        const login = data?.mfa_required === true;
        if (setup === login || !/^[A-Za-z0-9_-]{43}$/.test(data.challenge_token || "")
            || (setup && !["enable", "reset"].includes(data.mode))) {
            throw new Error("認証要求の形式が正しくありません。");
        }
        if (setup && (!/^[A-Z2-7]{32}$/.test(data.secret || "")
            || !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(data.qr_data_url || ""))) {
            throw new Error("登録情報の形式が正しくありません。");
        }
        mode = setup ? data.mode : "login";
        challenge = data.challenge_token;
        get("mfa-title").textContent = setup ? "認証アプリの登録" : "二段階認証";
        get("mfa-help").textContent = setup
            ? "Google AuthenticatorなどでQRコードを登録し、6桁のコードを入力してください。確認が完了するまで現在の認証設定は変わりません。登録要求は最大5分間有効です。"
            : "認証アプリの6桁のコード、または未使用の復旧コードを入力してください。認証要求は5分間有効です。";
        get("mfa-enrollment").hidden = !setup;
        if (setup) {
            get("mfa-qr").src = data.qr_data_url;
            get("mfa-secret").textContent = data.secret;
        }
        get("mfa-cancel").hidden = !setup;
        get("mfa-navigation").hidden = false;
        get("mfa-recovery").hidden = true;
        get("mfa-done").hidden = true;
        error.hidden = true;
        form.hidden = false;
        code.inputMode = setup ? "numeric" : "text";
        code.maxLength = setup ? 6 : 35;
        host.hidden = false;
        code.focus();
    }

    form.addEventListener("submit", async event => {
        event.preventDefault();
        if (busy || !active || !challenge) return;
        busy = true;
        submit.disabled = true;
        code.disabled = true;
        error.hidden = true;
        try {
            const options = {
                method: "POST", credentials: "include", cache: "no-store",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify({challenge_token: challenge, code: code.value.trim()}),
            };
            const response = mode === "login"
                ? await fetch("https://api.moonlog.dev/auth/mfa/login/verify", options)
                : await requestMfaAuthenticated("/auth/mfa/setup/confirm", options);
            if (response === null) return;
            const data = await readMfaResponse(response);
            if (!active) return;
            if (mode === "login") {
                saveMoonlogSession(data);
                clearSecrets();
                location.assign(data.recovery_ticket ? "/pages/user/security.html" : "/index.html");
            } else {
                showPolicyResult(data, "二段階認証の設定が完了しました");
            }
        } catch (cause) {
            if (active) {
                error.textContent = cause instanceof TypeError
                    ? "通信に失敗しました。処理済みの可能性があります。認証できない場合は再ログインして設定を確認してください。"
                    : cause.message;
                error.hidden = false;
            }
        } finally {
            busy = false;
            submit.disabled = false;
            code.disabled = false;
            code.value = "";
        }
    });

    get("mfa-saved").addEventListener("change", event => {
        unsaved = !event.target.checked;
        get("mfa-continue").disabled = unsaved;
    });
    get("mfa-continue").addEventListener("click", () => {
        if (!get("mfa-saved").checked) return;
        clearSecrets();
        location.assign("/pages/auth/login.html");
    });
    get("mfa-download").addEventListener("click", () => {
        const text = get("mfa-recovery-codes").textContent;
        if (!text) return;
        const url = URL.createObjectURL(new Blob([
            "MoonLog recovery codes — keep private\n" + text + "\n",
        ], {type: "text/plain;charset=utf-8"}));
        const link = document.createElement("a");
        link.href = url;
        link.download = "moonlog-recovery-codes.txt";
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
    window.addEventListener("beforeunload", event => {
        if (unsaved) {
            event.preventDefault();
            event.returnValue = "";
        }
    });
    window.addEventListener("pagehide", () => {
        active = false;
        clearSecrets();
        host.hidden = true;
    });
    return {begin, showPolicyResult};
}