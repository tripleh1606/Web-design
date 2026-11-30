import os
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient

_db_dir = tempfile.TemporaryDirectory()
os.environ['DATABASE_URL'] = 'sqlite:///' + str(Path(_db_dir.name) / 'test.db')
from app.main import app  # noqa: E402
from app.services.chat import save_message  # noqa: E402


@pytest.fixture(scope='module')
def client():
    config = Config('alembic.ini')
    command.upgrade(config, 'head')
    with TestClient(app) as c:
        yield c


def event(message_id='one', room='chung', content='<script>alert(1)</script>'):
    return {'type': 'message:send', 'roomId': room, 'clientMessageId': message_id,
            'displayName': 'Guest', 'contentHtml': content}


def test_rooms_history_and_realtime(client):
    assert {r['id'] for r in client.get('/rooms').json()} >= {'chung', 'web'}
    with client.websocket_connect('/ws') as a, client.websocket_connect('/ws') as b:
        for ws in (a, b):
            ws.send_json({'type': 'room:join', 'roomId': 'chung'})
            assert ws.receive_json()['type'] == 'room:joined'
        a.send_json(event())
        ack = a.receive_json()
        assert ack['type'] == 'ack'
        assert ack['message']['contentHtml'] == '<script>alert(1)</script>'
        assert ack['message']['imageUrl'] is None
        assert a.receive_json()['message'] == ack['message']
        assert b.receive_json()['message'] == ack['message']
        a.send_json(event())
        assert a.receive_json() == ack
        a.send_json(event(content='different'))
        assert a.receive_json()['code'] == 'ID_CONFLICT'
        a.send_json({**event('image'), 'imageId': 'img'})
        assert a.receive_json()['code'] == 'IMAGE_UNSUPPORTED'
        b.send_json({'type': 'room:leave', 'roomId': 'chung'})
        assert b.receive_json()['type'] == 'room:left'
        b.send_json(event('not-member'))
        assert b.receive_json()['code'] == 'NOT_JOINED'
    history = client.get('/rooms/chung/messages', params={'after': 0, 'limit': 1}).json()
    assert history == [ack['message']]
    assert client.get('/rooms/chung/messages', params={'after': ack['message']['id']}).json() == []
    assert client.get('/rooms/web/messages').json() == []
    assert client.get('/rooms/missing/messages').status_code == 404


def test_concurrent_duplicate_writes(client):
    data = event('concurrent')
    with ThreadPoolExecutor(max_workers=8) as pool:
        results = list(pool.map(lambda _: save_message(data), range(8)))
    assert sum(created for _, created, _ in results) == 1
    assert len({m['id'] for m, _, _ in results}) == 1
    assert all(error is None for _, _, error in results)
