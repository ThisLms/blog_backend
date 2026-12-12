from app.core.check_form import check_form_email
from app.core.slack_webhook import (
    get_slack_webhook_url,
    send_slack_inquiry,
)
from app.repositories.inquiry_repository import reserve_inquiry_send


CATEGORY_NAMES = {
    "bug": "不具合報告",
    "feature": "改善提案",
    "question": "利用に関する質問",
    "other": "その他",
}


def make_text_block(text):
    return {
        "type": "section",
        "text": {
            "type": "plain_text",
            "text": text,
        },
    }


def service_send_inquiry(data, user_id):
    subject = data.subject.strip()
    message = data.message.strip()
    reply_email = data.reply_email.strip()

    if not subject or not message:
        return {
            "flag": False,
            "error_code": "INVALID_INPUT",
        }

    if not data.consent:
        return {
            "flag": False,
            "error_code": "CONSENT_REQUIRED",
        }

    if reply_email and not check_form_email(reply_email):
        return {
            "flag": False,
            "error_code": "INVALID_EMAIL",
        }

    webhook_url = get_slack_webhook_url()

    if webhook_url is None:
        return {
            "flag": False,
            "error_code": "NOT_CONFIGURED",
        }

    limit_result = reserve_inquiry_send(user_id)

    if not limit_result["flag"]:
        return limit_result

    payload = {
        "text": "MoonLogへのお問い合わせ",
        "blocks": [
            {
                "type": "header",
                "text": {
                    "type": "plain_text",
                    "text": "MoonLogへのお問い合わせ",
                },
            },
            make_text_block(
                f"会員ID: {user_id}\n"
                f"種別: {CATEGORY_NAMES[data.category]}"
            ),
            make_text_block(f"件名\n{subject}"),
            make_text_block(f"内容\n{message}"),
            make_text_block(
                f"返信先メールアドレス\n{reply_email or '指定なし'}"
            ),
        ],
    }

    return send_slack_inquiry(webhook_url, payload)