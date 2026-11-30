def test_rooms_history_and_realtime(client, event):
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
