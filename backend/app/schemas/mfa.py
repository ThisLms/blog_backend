from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

class MfaLoginVerifyRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    challenge_token: str = Field(pattern=r"^[A-Za-z0-9_-]{43}$", min_length=43, max_length=43)
    code: str = Field(min_length=6, max_length=35)

class MfaSetupStartRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    password: str = Field(min_length=1, max_length=15)
    action: Literal["enable", "reset"]
    code: str = Field(default="", max_length=35)
    recovery_ticket: str | None = Field(default=None, pattern=r"^[A-Za-z0-9_-]{43}$", min_length=43, max_length=43)

class MfaSetupConfirmRequest(MfaLoginVerifyRequest):
    pass

class MfaActionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    password: str = Field(min_length=1, max_length=15)
    code: str = Field(min_length=6, max_length=35)
