from typing import Literal, TypedDict
from uuid import UUID


class MessageFields(TypedDict):
    type: Literal['message:send']
    roomId: str
    clientMessageId: str
    displayName: str
    contentHtml: str


class MessageSend(MessageFields, total=False):
    imageId: str | None


def valid_message_fields(data: dict) -> bool:
    """Check the message fields without coercing or modifying client input."""
    fields = {'roomId': 100, 'clientMessageId': 200, 'displayName': 200}
    if any(not isinstance(data.get(f), str) or not data[f].strip() or len(data[f]) > limit
           for f, limit in fields.items()):
        return False
    content, image = data.get('contentHtml'), data.get('imageId')
    if not isinstance(content, str):
        return False
    if image is None:
        return bool(content.strip())
    if not isinstance(image, str) or len(image) != 36:
        return False
    try:
        return str(UUID(image, version=4)) == image
    except ValueError:
        return False
