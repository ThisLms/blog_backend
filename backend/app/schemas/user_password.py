from pydantic import BaseModel, Field


class UserPasswordRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=15)
    new_password: str = Field(min_length=6, max_length=15)