from typing import Literal, TypedDict


class MessageSend(TypedDict):
    type: Literal['message:send']
    roomId: str
    clientMessageId: str
    displayName: str
    contentHtml: str


def valid_message_fields(data: dict) -> bool:
    """Check the message fields without coercing or modifying client input."""
    fields = ('roomId', 'clientMessageId', 'displayName', 'contentHtml')
    return not (
        any(not isinstance(data.get(f), str) or not data[f].strip() for f in fields)
        or any(len(data[f]) > 200 for f in fields[:3])
        or len(data['roomId']) > 100
    )
