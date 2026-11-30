from datetime import timezone

from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError

from app.database import Session
from app.models.message import Message
from app.models.room import Room


def serialize(message: Message) -> dict:
    created = message.created_at
    if created.tzinfo is None:
        created = created.replace(tzinfo=timezone.utc)
    return {'id': message.id, 'roomId': message.room_id, 'clientMessageId': message.client_message_id,
            'displayName': message.display_name, 'contentHtml': message.content_html,
            'imageUrl': None, 'createdAt': created.isoformat()}


def save_message(data: dict):
    with Session() as db:
        # Sequence IDs must become visible in commit order for cursor history.
        if db.bind.dialect.name == 'postgresql':
            db.execute(text('SELECT pg_advisory_xact_lock(742019381)'))
        if db.get(Room, data['roomId']) is None:
            return None, False, 'ROOM_NOT_FOUND'
        existing = db.scalar(select(Message).where(Message.client_message_id == data['clientMessageId']))
        if existing is None:
            existing = Message(room_id=data['roomId'], client_message_id=data['clientMessageId'],
                               display_name=data['displayName'], content_html=data['contentHtml'])
            db.add(existing)
            try:
                db.commit()
                return serialize(existing), True, None
            except IntegrityError:
                db.rollback()
                existing = db.scalar(select(Message).where(Message.client_message_id == data['clientMessageId']))
                if existing is None:
                    raise
        if (existing.room_id, existing.display_name, existing.content_html) != (data['roomId'], data['displayName'], data['contentHtml']):
            return None, False, 'ID_CONFLICT'
        return serialize(existing), False, None
