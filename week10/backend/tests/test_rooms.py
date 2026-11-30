def test_rooms(client):
    assert {r['id'] for r in client.get('/rooms').json()} >= {'chung', 'web'}
    assert client.get('/rooms/missing/messages').status_code == 404
