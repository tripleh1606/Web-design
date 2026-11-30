import os
import tempfile
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import delete

_db_dir = tempfile.TemporaryDirectory()
os.environ['DATABASE_URL'] = 'sqlite:///' + str(Path(_db_dir.name) / 'test.db')
from app.database import Session, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.models.image import Image  # noqa: E402
from app.models.message import Message  # noqa: E402


@pytest.fixture(scope='session', autouse=True)
def migrated_database():
    command.upgrade(Config('alembic.ini'), 'head')
    yield
    engine.dispose()


@pytest.fixture
def client(migrated_database):
    with Session() as db:
        db.execute(delete(Message))
        db.execute(delete(Image))
        db.commit()
    with TestClient(app) as c:
        yield c


@pytest.fixture
def event():
    def make_event(message_id='one', room='chung', content='<script>alert(1)</script>'):
        return {'type': 'message:send', 'roomId': room, 'clientMessageId': message_id,
                'displayName': 'Guest', 'contentHtml': content}
    return make_event
