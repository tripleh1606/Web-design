import asyncio

from fastapi import WebSocket, WebSocketDisconnect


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
