from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, StrictBool

class UserEditRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    user_name: str = Field(min_length=1, max_length=25)
    email: str = Field(min_length=1, max_length=70)
    gender: Literal["", "1", "2"]

    birthday: str = Field(
        max_length=10,
        pattern=r"^(?:[0-9]{4}-[0-9]{2}-[0-9]{2})?$",
    )

    introduction: str = Field(max_length=2000)
    introduction_public: StrictBool