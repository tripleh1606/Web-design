from pydantic import BaseModel


class MessageResponse(BaseModel):
    id: int
    roomId: str
    clientMessageId: str
    displayName: str
    contentHtml: str
    imageUrl: str | None
    createdAt: str
