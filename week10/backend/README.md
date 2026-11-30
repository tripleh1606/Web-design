# Week 10 chat backend

From this directory, create and activate a Python virtual environment, then:

```sh
python -m pip install -e '.[test]'
alembic upgrade head
uvicorn app.main:app --reload
```

Open http://127.0.0.1:8000/ in two tabs. SQLite persists to `chat.db` in the working directory. For PostgreSQL, set `DATABASE_URL=postgresql+psycopg://user:password@host:5432/database` before running both Alembic and Uvicorn; `.env.example` shows the default, but is not loaded automatically. The initial migration seeds `chung` and `web`. Run tests with `pytest -q`.

The HTTP response schemas live in `app/schemas`; WebSocket field validation remains strict and does not sanitize content. Tests are grouped by rooms, messages, and WebSocket behavior.

`GET /rooms` lists rooms. `GET /rooms/{id}/messages?after=0&limit=100` returns up to 100 messages in ascending database ID order; fetch further pages using the last ID. Connect to `/ws`, join a room, wait for `room:joined`, then fetch history and merge by message ID; on reconnect repeat this process from the last history cursor, merging realtime and history. The test client resends unacknowledged messages with the same clientMessageId. A duplicate with identical room, name, and content receives its original ack without another broadcast; conflicting reuse is rejected. Membership is per connection and is removed on disconnect. Broadcast membership is process-local: use a single Uvicorn worker; multiple server instances need a shared pub/sub implementation.

**Security limitation:** `contentHtml` is stored and returned unsanitized, and display names are untrusted and unauthenticated. The supplied client uses `textContent` only; any rich HTML renderer must sanitize independently before inserting HTML. Do not deploy this unauthenticated teaching service as a public production chat. Image upload is not implemented: non-null `imageId` is rejected and `imageUrl` is always null.
