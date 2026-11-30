from datetime import datetime, timezone

from sqlalchemy import select, text, update
from sqlalchemy.exc import IntegrityError

from app.database import Session
from app.models.image import Image
from app.models.message import Message
from app.models.room import Room
from app.services.images import UNATTACHED_TTL


def serialize(message: Message) -> dict:
    created = message.created_at
    if created.tzinfo is None:
        created = created.replace(tzinfo=timezone.utc)
    return {'id': message.id, 'roomId': message.room_id, 'clientMessageId': message.client_message_id,
            'displayName': message.display_name, 'contentHtml': message.content_html,
            'imageUrl': f'/uploads/{message.image_id}' if message.image_id else None,
            'createdAt': created.isoformat()}


def save_message(data: dict):
    image_id = data.get('imageId')
    with Session() as db:
        # Sequence IDs must become visible in commit order for cursor history.
        if db.bind.dialect.name == 'postgresql':
            db.execute(text('SELECT pg_advisory_xact_lock(742019381)'))
        if db.get(Room, data['roomId']) is None:
            return None, False, 'ROOM_NOT_FOUND'
        existing = db.scalar(select(Message).where(Message.client_message_id == data['clientMessageId']))
        if existing is None:
            try:
                if image_id is not None:
                    claimed = db.execute(
                        update(Image).where(
                            Image.id == image_id,
                            Image.status == 'unattached',
                            Image.created_at > datetime.now(timezone.utc) - UNATTACHED_TTL,
                        ).values(status='attached')
                    ).rowcount
                    if not claimed:
                        # Another connection may have committed this same message.
                        existing = db.scalar(select(Message).where(Message.client_message_id == data['clientMessageId']))
                        if existing is None:
                            return None, False, 'IMAGE_UNAVAILABLE'
                        return replay_message(existing, data, image_id)
                existing = Message(room_id=data['roomId'], client_message_id=data['clientMessageId'],
                                   display_name=data['displayName'], content_html=data['contentHtml'], image_id=image_id)
                db.add(existing)
                db.commit()
                return serialize(existing), True, None
            except IntegrityError:
                db.rollback()
                existing = db.scalar(select(Message).where(Message.client_message_id == data['clientMessageId']))
                if existing is None:
                    raise
        return replay_message(existing, data, image_id)


def replay_message(existing: Message, data: dict, image_id: str | None):
    if (existing.room_id, existing.display_name, existing.content_html, existing.image_id) != (
        data['roomId'], data['displayName'], data['contentHtml'], image_id,
    ):
        return None, False, 'ID_CONFLICT'
    return serialize(existing), False, None
