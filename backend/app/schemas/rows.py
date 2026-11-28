from pydantic import BaseModel, Field


class RowValue(BaseModel):
    name: str
    value: str = ""


class RowPayload(BaseModel):
    file: str
    sheet: str
    new: bool = False
    columns: list[RowValue] = Field(default_factory=list)
    add_columns: list[RowValue] = Field(default_factory=list)
    remove_columns: list[str] = Field(default_factory=list)
