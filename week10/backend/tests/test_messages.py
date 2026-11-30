from concurrent.futures import ThreadPoolExecutor

from app.services.chat import save_message


def test_concurrent_duplicate_writes(client, event):
    data = event('concurrent')
    with ThreadPoolExecutor(max_workers=8) as pool:
        results = list(pool.map(lambda _: save_message(data), range(8)))
    assert sum(created for _, created, _ in results) == 1
    assert len({m['id'] for m, _, _ in results}) == 1
    assert all(error is None for _, _, error in results)


def test_history_pagination(client, event):
    message, created, error = save_message(event())
    assert created and error is None
    history = client.get('/rooms/chung/messages', params={'after': 0, 'limit': 1}).json()
    assert history == [message]
    assert client.get('/rooms/chung/messages', params={'after': message['id']}).json() == []
    assert client.get('/rooms/web/messages').json() == []
