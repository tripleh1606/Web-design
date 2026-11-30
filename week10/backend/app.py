import asyncio
import os
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path

from fastapi import FastAPI, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse
from sqlalchemy import DateTime, ForeignKey, Integer, String, Text, create_engine, select, text
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker

DATABASE_URL = os.getenv('DATABASE_URL', 'sqlite:///./chat.db')
engine = create_engine(DATABASE_URL, connect_args={'check_same_thread': False} if DATABASE_URL.startswith('sqlite') else {})
Session = sessionmaker(bind=engine, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


class Room(Base):
    __tablename__ = 'rooms'
    id: Mapped[str] = mapped_column(String(100), primary_key=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)


class Message(Base):
    __tablename__ = 'messages'
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    room_id: Mapped[str] = mapped_column(ForeignKey('rooms.id'), nullable=False, index=True)
    client_message_id: Mapped[str] = mapped_column(String(200), nullable=False, unique=True)
    display_name: Mapped[str] = mapped_column(String(200), nullable=False)
    content_html: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))


def serialize(message: Message) -> dict:
    created = message.created_at
    if created.tzinfo is None:
        created = created.replace(tzinfo=timezone.utc)
    return {'id': message.id, 'roomId': message.room_id, 'clientMessageId': message.client_message_id,
            'displayName': message.display_name, 'contentHtml': message.content_html,
            'imageUrl': None, 'createdAt': created.isoformat()}


class Connections:
    def __init__(self):
        self.rooms: dict[str, set[WebSocket]] = {}
        self.locks: dict[WebSocket, asyncio.Lock] = {}

    async def send(self, ws: WebSocket, event: dict):
        try:
            async with self.locks[ws]:
                await ws.send_json(event)
        except (KeyError, RuntimeError, WebSocketDisconnect, OSError):
            self.remove(ws)

    def remove(self, ws: WebSocket):
        for members in self.rooms.values():
            members.discard(ws)
        self.locks.pop(ws, None)

    async def broadcast(self, room: str, event: dict):
        await asyncio.gather(*(self.send(ws, event) for ws in list(self.rooms.get(room, ()))))


connections = Connections()


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Schema and seed data are managed by Alembic, not by application startup.
    yield


app = FastAPI(lifespan=lifespan)


@app.get('/')
def client():
    return FileResponse(Path(__file__).with_name('index.html'))


@app.get('/rooms')
def rooms():
    with Session() as db:
        return [{'id': r.id, 'name': r.name} for r in db.scalars(select(Room).order_by(Room.id))]


@app.get('/rooms/{room_id}/messages')
def history(room_id: str, after: int = Query(0, ge=0), limit: int = Query(100, ge=1, le=100)):
    with Session() as db:
        if db.get(Room, room_id) is None:
            raise HTTPException(404, 'Room not found')
        messages = db.scalars(select(Message).where(Message.room_id == room_id, Message.id > after).order_by(Message.id).limit(limit)).all()
        return [serialize(m) for m in messages]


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


@app.websocket('/ws')
async def websocket(ws: WebSocket):
    await ws.accept()
    connections.locks[ws] = asyncio.Lock()
    try:
        while True:
            try:
                data = await ws.receive_json()
            except ValueError:
                await connections.send(ws, {'type': 'error', 'code': 'INVALID_EVENT', 'message': 'Expected JSON object'})
                continue
            if not isinstance(data, dict):
                await connections.send(ws, {'type': 'error', 'code': 'INVALID_EVENT', 'message': 'Expected JSON object'})
                continue
            event, room = data.get('type'), data.get('roomId')
            if event in ('room:join', 'room:leave'):
                if not isinstance(room, str) or not room:
                    await connections.send(ws, {'type': 'error', 'code': 'INVALID_EVENT', 'message': 'roomId is required'})
                    continue
                if event == 'room:join':
                    with Session() as db:
                        exists = db.get(Room, room) is not None
                    if not exists:
                        await connections.send(ws, {'type': 'error', 'code': 'ROOM_NOT_FOUND', 'message': 'Room not found'})
                        continue
                    connections.rooms.setdefault(room, set()).add(ws)
                    await connections.send(ws, {'type': 'room:joined', 'roomId': room})
                else:
                    connections.rooms.get(room, set()).discard(ws)
                    await connections.send(ws, {'type': 'room:left', 'roomId': room})
            elif event == 'message:send':
                fields = ('roomId', 'clientMessageId', 'displayName', 'contentHtml')
                if any(not isinstance(data.get(f), str) or not data[f].strip() for f in fields) or any(len(data[f]) > 200 for f in fields[:3]) or len(data['roomId']) > 100:
                    await connections.send(ws, {'type': 'error', 'code': 'INVALID_EVENT', 'message': 'Invalid message fields'})
                    continue
                if data.get('imageId') is not None:
                    await connections.send(ws, {'type': 'error', 'code': 'IMAGE_UNSUPPORTED', 'message': 'Images are not supported', 'clientMessageId': data['clientMessageId']})
                    continue
                if ws not in connections.rooms.get(room, set()):
                    await connections.send(ws, {'type': 'error', 'code': 'NOT_JOINED', 'message': 'Join the room first', 'clientMessageId': data['clientMessageId']})
                    continue
                try:
                    message, created, error = await asyncio.to_thread(save_message, data)
                except SQLAlchemyError:
                    await connections.send(ws, {'type': 'error', 'code': 'DATABASE_ERROR', 'message': 'Message was not saved', 'clientMessageId': data['clientMessageId']})
                    continue
                if error:
                    await connections.send(ws, {'type': 'error', 'code': error, 'message': 'Message could not be saved', 'clientMessageId': data['clientMessageId']})
                    continue
                await connections.send(ws, {'type': 'ack', 'clientMessageId': data['clientMessageId'], 'message': message})
                if created:
                    await connections.broadcast(room, {'type': 'message:new', 'message': message})
            else:
                await connections.send(ws, {'type': 'error', 'code': 'INVALID_EVENT', 'message': 'Unknown event'})
    except WebSocketDisconnect:
        pass
    finally:
        connections.remove(ws)
