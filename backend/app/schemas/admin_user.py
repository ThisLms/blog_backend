from typing import Literal

from pydantic import BaseModel, ConfigDict


class AdminUserAuthorityRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    authority_name: Literal["ADMIN", "USER"]
    expected_authority_name: Literal["ADMIN", "USER"]