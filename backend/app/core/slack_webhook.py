import json
import logging
import os

from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import (
    HTTPRedirectHandler,
    Request,
    build_opener,
)

logger = logging.getLogger(__name__)


class NoRedirectHandler(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def get_slack_webhook_url():
    url = os.environ.get("WEBHOOK_URL", "").strip()

    try:
        parsed = urlsplit(url)

        valid = (
            parsed.scheme == "https"
            and parsed.hostname == "hooks.slack.com"
            and parsed.port in (None, 443)
            and parsed.username is None
            and parsed.password is None
            and parsed.path.startswith("/services/")
            and not parsed.query
            and not parsed.fragment
        )

    except ValueError:
        valid = False

    return url if valid else None


def send_slack_inquiry(webhook_url, payload):
    request = Request(
        webhook_url,
        data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
        headers={
            "Content-Type": "application/json; charset=utf-8",
        },
        method="POST",
    )

    opener = build_opener(NoRedirectHandler())

    try:
        with opener.open(request, timeout=10) as response:
            body = response.read(256).decode("utf-8", errors="replace")

            if response.status == 200 and body.strip() == "ok":
                return {"flag": True}

        logger.warning("Slackが送信完了を返しませんでした。")

        return {
            "flag": False,
            "error_code": "DELIVERY_UNKNOWN",
        }

    except HTTPError as error:
        # URLには秘密情報が含まれるため、例外本文は記録しない
        logger.warning(
            "Slackへの送信が拒否されました。status=%s",
            error.code,
        )

        return {
            "flag": False,
            "error_code": "DELIVERY_FAILED",
        }

    except (URLError, TimeoutError, OSError):
        logger.warning("Slackとの通信結果を確認できませんでした。")

        return {
            "flag": False,
            "error_code": "DELIVERY_UNKNOWN",
        }