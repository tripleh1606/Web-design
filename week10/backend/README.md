# Week 10 chat backend

## Setup with uv

Install [uv](https://docs.astral.sh/uv/getting-started/installation/) and run these commands from `week10/backend`. This project is already initialized; do not run `uv init`. The `.python-version` file selects Python 3.13, and `uv.lock` records the resolved dependencies.

```sh
uv python install 3.13
uv sync --locked --extra test
uv run --locked alembic upgrade head
uv run --locked uvicorn app.main:app --reload
```

`uv sync` creates `.venv` and does not require a separate `pip` or `python -m venv` step. If an existing `.venv` is incomplete (for example, from a Python 3.15 `ensurepip` failure), do not remove it unless you intend to. Instead, choose a different environment for this shell **before** running the commands above:

```sh
export UV_PROJECT_ENVIRONMENT=.venv-uv
```

Keep that variable set for every `uv sync` and `uv run` command in this directory. On Windows PowerShell, use `$env:UV_PROJECT_ENVIRONMENT = ".venv-uv"` instead. To check the selected Python and installation, run `uv run --locked python --version` and `uv run --locked python -c "import fastapi, sqlalchemy, alembic; print('Dependencies installed')"`.

Open http://127.0.0.1:8000/ in two tabs. SQLite persists to `chat.db` in the working directory; the initial migration seeds `chung` and `web`. Run `uv run --locked pytest -q` from this directory; tests use a separate temporary SQLite database. For PostgreSQL, set `DATABASE_URL=postgresql+psycopg://user:password@host:5432/database` before running both Alembic and Uvicorn; `.env.example` shows the default, but is not loaded automatically.

When changing dependencies, edit `pyproject.toml`, run `uv lock`, and commit `uv.lock` with the change. `requirements.txt` is a legacy unpinned dependency list; use the uv lockfile for reproducible setup.

The HTTP response schemas live in `app/schemas`; WebSocket field validation remains strict and does not sanitize content. Tests are grouped by rooms, messages, and WebSocket behavior.

`GET /rooms` lists rooms. `GET /rooms/{id}/messages?after=0&limit=100` returns up to 100 messages in ascending database ID order; fetch further pages using the last ID. Connect to `/ws`, join a room, wait for `room:joined`, then fetch history and merge by message ID; on reconnect repeat this process from the last history cursor, merging realtime and history. The test client resends unacknowledged messages with the same clientMessageId. A duplicate with identical room, name, and content receives its original ack without another broadcast; conflicting reuse is rejected. Membership is per connection and is removed on disconnect. Broadcast membership is process-local: use a single Uvicorn worker; multiple server instances need a shared pub/sub implementation.

**Security limitation:** `contentHtml` is stored and returned unsanitized, and display names are untrusted and unauthenticated. The supplied client uses `textContent` only; any rich HTML renderer must sanitize independently before inserting HTML. Do not deploy this unauthenticated teaching service as a public production chat.

## Chat image attachments

Use a SeaweedFS S3 gateway with a private bucket dedicated to this app. The [week 9 storage guide](../../week9/docs/seaweedfs.md) includes gateway and bucket setup. Give the backend identity permission to put, get and delete objects in the bucket. Set `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY` in the backend environment. `S3_REGION` defaults to `us-east-1`. Use the variable names in `.env.example`. Uvicorn can load a local file with `--env-file .env`.

Run `uv run --locked alembic upgrade head` to add attachment metadata to an existing database. Run the React client using its README. Its Vite proxy maps browser `/api/images` to backend `/images` and forwards `/uploads/` for reads.

- `POST /images` takes exactly one multipart `file` part and returns `201 {"imageId":"<uuid>"}`. JPEG and PNG are recognized by decoding the bytes. The limits are 5 MiB and 16 million pixels. The server applies EXIF orientation, strips metadata and stores a WebP object under `week10/chat/`.
- Send `imageId` in `message:send` after upload. An image-only message uses an empty `contentHtml`. The first message that attaches the image claims it in the same database transaction. A retry with the same message ID and payload returns the original acknowledgement.
- Ack, realtime messages and history share the same `imageUrl` field. `GET /uploads/{imageId}` streams an attached image from SeaweedFS. This teaching app has no authenticated users. Anyone with the attached image URL can read it, and an unattached ID acts as a hard-to-guess token.
- Unattached images expire after 24 hours. Run `uv run --locked python -m app.services.images` regularly with the same DB and S3 environment as the app. It removes expired uploads, retries interrupted cleanup and keeps attached images. Schedule this command separately if automatic cleanup is needed. Failed storage writes may leave a pending record until cleanup.

The attachment flow was checked with two browser tabs, FastAPI, SQLite and an isolated SeaweedFS 4.53 gateway. The draft survived a forced HTTP 503 and retry, the second tab displayed the image, and the bytes served after restarting FastAPI and SeaweedFS matched the original stored WebP.

**Bug found and fixed during verification.** The browser initially showed a broken image after a successful send. The media endpoint called `iter_chunks()` on the raw HTTP response returned by entering the S3 body context. It now reads from the boto3 `StreamingBody` itself and closes the stream on exit. The backend regression test uses the actual boto3 wrapper.
