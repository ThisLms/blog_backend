from pydantic import BaseModel, ConfigDict, Field, StrictBool


class UserWithdrawRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    password: str = Field(min_length=1, max_length=15)
    confirmed: StrictBool
    expected_post_count: int = Field(strict=True, ge=0)