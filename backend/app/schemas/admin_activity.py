from typing import Literal


AdminActivityAction = Literal[
    "USER_AUTHORITY_CHANGED",
    "NOTICE_CREATED",
    "NOTICE_UPDATED",
    "NOTICE_DELETED",
    "NOTICE_STATUS_CHANGED",
    "NOTICE_OWNER_CHANGED",
    "POST_DELETED",
]