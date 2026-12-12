'use strict';

const contactForm = document.getElementById("contact-form");
const contactFields = document.getElementById("contact-fields");
const contactStatus = document.getElementById("contact-status");

let submitting = false;

function showContactStatus(message, state) {
    contactStatus.textContent = message;
    contactStatus.dataset.state = state;
    contactStatus.hidden = false;
}

function clearContactAuthentication() {
    sessionStorage.removeItem("access_token");
    sessionStorage.removeItem("user_info");
    location.href = "/pages/auth/login.html";
}

async function sendInquiry(payload) {
    const accessToken = sessionStorage.getItem("access_token");

    if (!accessToken) {
        clearContactAuthentication();
        return null;
    }

    return fetch("https://api.moonlog.dev/inquiries", {
        method: "POST",
        headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
    });
}

async function initContactPage() {
    if (!(await requireAuth())) {
        return;
    }

    contactStatus.hidden = true;
    contactForm.hidden = false;

    contactForm.addEventListener("submit", async (event) => {
        event.preventDefault();

        if (submitting) {
            return;
        }

        const payload = {
            category: document.getElementById("contact-category").value,
            subject: document.getElementById("contact-subject").value.trim(),
            message: document.getElementById("contact-message").value.trim(),
            reply_email: document.getElementById("contact-email").value.trim(),
            consent: document.getElementById("contact-consent").checked,
        };

        if (!payload.subject || !payload.message) {
            showContactStatus(
                "件名とお問い合わせ内容を入力してください。",
                "error"
            );
            return;
        }

        if (!payload.consent) {
            showContactStatus(
                "送信内容の取り扱いへの同意が必要です。",
                "error"
            );
            return;
        }

        submitting = true;
        contactFields.disabled = true;
        showContactStatus("送信しています。", "pending");

        try {
            let response = await sendInquiry(payload);

            if (!response) {
                return;
            }

            if (response.status === 401) {
                const authError = await response.json().catch(() => null);

                if (authError?.detail === "expire") {
                    if (!(await requireAuth())) {
                        return;
                    }

                    // 認証エラーでは問い合わせが送信されていないため、
                    // 更新後のトークンで1回だけ再試行する
                    response = await sendInquiry(payload);

                    if (!response) {
                        return;
                    }

                } else if (
                    authError?.detail === "invalid"
                    || authError?.detail === "not"
                ) {
                    clearContactAuthentication();
                    return;

                } else {
                    throw new Error("認証状態を確認できませんでした。");
                }
            }

            if (response.status === 401) {
                clearContactAuthentication();
                return;
            }

            if (response.ok) {
                contactForm.reset();

                showContactStatus(
                    "お問い合わせを送信しました。ありがとうございます。",
                    "success"
                );
                return;
            }

            const data = await response.json().catch(() => null);

            if (response.status === 429) {
                const retryAfter = Number(
                    response.headers.get("Retry-After")
                );

                const message = Number.isFinite(retryAfter) && retryAfter > 0
                    ? `${Math.ceil(retryAfter)}秒ほど待ってから送信してください。`
                    : "しばらく待ってから送信してください。";

                showContactStatus(message, "error");
                return;
            }

            showContactStatus(
                typeof data?.detail === "string"
                    ? data.detail
                    : "送信に失敗しました。入力内容を確認してください。",
                "error"
            );

        } catch (error) {
            console.error("お問い合わせ処理に失敗しました。");

            showContactStatus(
                "通信結果を確認できませんでした。"
                + "届いている可能性があるため、すぐに再送しないでください。",
                "error"
            );

        } finally {
            submitting = false;
            contactFields.disabled = false;
        }
    });
}

initContactPage().catch(() => {
    showContactStatus(
        "認証状態を確認できませんでした。ページを再読み込みしてください。",
        "error"
    );
});