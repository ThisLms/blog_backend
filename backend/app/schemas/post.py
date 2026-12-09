from pydantic import BaseModel,Field,StrictBool

class PostRequest(BaseModel):
    title : str = Field(min_length=1, max_length=100)
    content : str = Field(min_length=1)
    tags : list[str] = Field(default_factory=list, max_length=5)
    is_notice: StrictBool = False

class PostEditRequest(BaseModel):
    title: str = Field(min_length=1, max_length=100)
    content: str = Field(min_length=1)
    tags: list[str] = Field(default_factory=list, max_length=5)