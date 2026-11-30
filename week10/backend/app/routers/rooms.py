from fastapi import APIRouter, HTTPException, Query
from sqlalchemy import select

from app.database import Session
from app.models.message import Message
from app.models.room import Room
from app.schemas.message import MessageResponse
from app.schemas.room import RoomResponse
from app.services.chat import serialize

router = APIRouter()


@router.get('/rooms', response_model=list[RoomResponse])
def rooms():
    with Session() as db:
        return [{'id': r.id, 'name': r.name} for r in db.scalars(select(Room).order_by(Room.id))]


@router.get('/rooms/{room_id}/messages', response_model=list[MessageResponse])
def history(room_id: str, after: int = Query(0, ge=0), limit: int = Query(100, ge=1, le=100)):
    with Session() as db:
        if db.get(Room, room_id) is None:
            raise HTTPException(404, 'Room not found')
        messages = db.scalars(select(Message).where(Message.room_id == room_id, Message.id > after).order_by(Message.id).limit(limit)).all()
        return [serialize(m) for m in messages]
