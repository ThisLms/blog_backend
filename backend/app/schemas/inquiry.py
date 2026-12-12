from typing import Literal

from pydantic import BaseModel, Field, StrictBool


class InquiryRequest(BaseModel):
    category: Literal["bug", "feature", "question", "other"]
    subject: str = Field(min_length=1, max_length=100)
    message: str = Field(min_length=1, max_length=2000)
    reply_email: str = Field(default="", max_length=254)
    consent: StrictBool