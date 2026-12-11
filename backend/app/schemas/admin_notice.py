from pydantic import BaseModel, ConfigDict, Field, StrictBool


class AdminNoticeWriteRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=1, max_length=100)
    content: str = Field(min_length=1)
    tags: list[str] = Field(default_factory=list, max_length=5)


class AdminNoticeStatusRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    is_notice: StrictBool
    expected_is_notice: int = Field(strict=True, ge=0, le=1)


class AdminNoticeOwnerRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    user_id: int = Field(strict=True, gt=0, le=2_147_483_647)
    expected_user_id: int = Field(strict=True, gt=0)