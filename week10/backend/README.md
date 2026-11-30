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

**Security limitation:** `contentHtml` is stored and returned unsanitized, and display names are untrusted and unauthenticated. The supplied client uses `textContent` only; any rich HTML renderer must sanitize independently before inserting HTML. Do not deploy this unauthenticated teaching service as a public production chat. Image upload is not implemented: non-null `imageId` is rejected and `imageUrl` is always null.
