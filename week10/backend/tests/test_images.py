from datetime import datetime, timedelta, timezone
from io import BytesIO
from uuid import uuid4

import pytest
from botocore.exceptions import EndpointConnectionError
from botocore.response import StreamingBody
from PIL import Image as PillowImage

from app.database import Session
from app.models.image import Image
from app.routers import images as image_routes
from app.services import images


class ObjectStore:
    def __init__(self):
        self.objects = {}
        self.reject_writes = False
        self.reject_deletes = False

    def put_object(self, *, Bucket, Key, Body, ContentType):
        assert Bucket == 'test-bucket'
        assert ContentType == 'image/webp'
        if self.reject_writes:
            raise EndpointConnectionError(endpoint_url='http://storage.invalid')
        self.objects[Key] = Body

    def get_object(self, *, Bucket, Key):
        assert Bucket == 'test-bucket'
        payload = self.objects[Key]
        return {'ContentLength': len(payload), 'Body': StreamingBody(BytesIO(payload), len(payload))}

    def delete_object(self, *, Bucket, Key):
        assert Bucket == 'test-bucket'
        if self.reject_deletes:
            raise EndpointConnectionError(endpoint_url='http://storage.invalid')
        self.objects.pop(Key, None)


@pytest.fixture
def store(monkeypatch):
    backend = ObjectStore()
    monkeypatch.setattr(images, 'storage', lambda: (backend, 'test-bucket'))
    monkeypatch.setattr(image_routes, 'storage', lambda: (backend, 'test-bucket'))
    return backend


@pytest.fixture
def png():
    binary = BytesIO()
    PillowImage.new('RGBA', (20, 12), (20, 50, 80, 100)).save(binary, 'PNG')
    return binary.getvalue()


def test_upload_attach_replay_and_read_history(client, event, store, png):
    upload = client.post('/images', files={'file': ('hello.png', png, 'text/plain')})
    assert upload.status_code == 201
    image_id = upload.json()['imageId']
    url = '/uploads/' + image_id
    assert client.get(url).status_code == 404
    with Session() as db:
        image = db.get(Image, image_id)
        assert (image.status, image.width, image.height) == ('unattached', 20, 12)
        object_key = image.storage_key
    assert len(store.objects) == 1

    with client.websocket_connect('/ws') as ws:
        ws.send_json({'type': 'room:join', 'roomId': 'chung'})
        assert ws.receive_json()['type'] == 'room:joined'
        payload = {**event('with-image', content=''), 'imageId': image_id}
        ws.send_json(payload)
        ack = ws.receive_json()
        assert ack['type'] == 'ack'
        assert ack['message']['imageUrl'] == url
        assert ws.receive_json()['message'] == ack['message']
        ws.send_json(payload)
        assert ws.receive_json() == ack
        ws.send_json({**payload, 'clientMessageId': 'another'})
        assert ws.receive_json()['code'] == 'IMAGE_UNAVAILABLE'
        ws.send_json({**payload, 'imageId': str(uuid4())})
        assert ws.receive_json()['code'] == 'ID_CONFLICT'
    assert client.get('/rooms/chung/messages').json() == [ack['message']]
    response = client.get(url)
    assert response.status_code == 200
    assert response.headers['content-type'] == 'image/webp'
    assert response.content == store.objects[object_key]
    with PillowImage.open(BytesIO(response.content)) as image:
        assert (image.format, image.size, image.mode) == ('WEBP', (20, 12), 'RGBA')


def test_invalid_or_oversized_upload_does_not_write(client, store, png):
    broken = client.post('/images', content=b'invalid multipart', headers={
        'Content-Type': 'multipart/form-data; boundary=boundary',
    })
    assert broken.status_code == 400
    assert client.post('/images', files={'file': ('fake.png', b'text', 'image/png')}).status_code == 415
    assert client.post('/images', files={'file': ('large.png', b'x' * (images.MAX_IMAGE_BYTES + 1))}).status_code == 413
    over_limit = b'x' * (image_routes.MAX_REQUEST_BYTES + 1)
    assert client.post('/images', files={'file': ('large.png', over_limit)}).status_code == 413
    assert client.post('/images', files=[('file', ('one.png', png)), ('file', ('two.png', png))]).status_code == 400
    assert not store.objects
    with Session() as db:
        assert db.query(Image).count() == 0


def test_cleanup_retries_failed_deletes_and_preserves_attached(client, event, store, png):
    image_id = client.post('/images', files={'file': ('attached.png', png)}).json()['imageId']
    orphan_id = client.post('/images', files={'file': ('orphan.png', png)}).json()['imageId']
    store.reject_writes = True
    assert client.post('/images', files={'file': ('failed.png', png)}).status_code == 503

    with client.websocket_connect('/ws') as ws:
        ws.send_json({'type': 'room:join', 'roomId': 'chung'})
        assert ws.receive_json()['type'] == 'room:joined'
        ws.send_json({**event('attachment', content=''), 'imageId': image_id})
        assert ws.receive_json()['type'] == 'ack'

    assert images.cleanup_images() == (0, 0)
    with Session.begin() as db:
        for image in db.query(Image):
            image.created_at = datetime.now(timezone.utc) - timedelta(days=2)
    store.reject_deletes = True
    assert images.cleanup_images() == (0, 2)
    store.reject_deletes = False
    assert images.cleanup_images() == (2, 0)
    with Session() as db:
        assert db.get(Image, orphan_id) is None
        assert db.get(Image, image_id).status == 'attached'
    assert client.get('/uploads/' + image_id).status_code == 200
