from pydantic import BaseModel, Field, StrictBool, field_validator


def validate_content_size(value):
    if len(value.encode("utf-8")) > 65_535:
        raise ValueError(
            "本文はUTF-8で65,535バイト以内にしてください。",
        )

    return value


class PostRequest(BaseModel):
    title: str = Field(min_length=1, max_length=100)
    content: str = Field(min_length=1)
    tags: list[str] = Field(default_factory=list, max_length=5)
    is_notice: StrictBool = False

    @field_validator("content")
    @classmethod
    def validate_content(cls, value):
        return validate_content_size(value)


class PostEditRequest(BaseModel):
    title: str = Field(min_length=1, max_length=100)
    content: str = Field(min_length=1)
    tags: list[str] = Field(default_factory=list, max_length=5)

    @field_validator("content")
    @classmethod
    def validate_content(cls, value):
        return validate_content_size(value)