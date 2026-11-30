import asyncio

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from sqlalchemy.exc import SQLAlchemyError

from app.database import Session
from app.models.room import Room
from app.realtime.manager import connections
from app.services.chat import save_message

router = APIRouter()


@router.websocket('/ws')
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
