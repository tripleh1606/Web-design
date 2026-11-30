from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse

from app.routers import images, rooms, websocket


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Schema and seed data are managed by Alembic, not by application startup.
    yield


app = FastAPI(lifespan=lifespan)
app.include_router(images.router)
app.include_router(rooms.router)
app.include_router(websocket.router)


@app.get('/')
def client():
    return FileResponse(Path(__file__).parent.parent / 'index.html')
