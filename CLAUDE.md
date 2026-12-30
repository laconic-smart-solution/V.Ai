# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

ctu is an AI coding platform modelled on Claude. People chat with Claude in the browser ("Cloud", runs on the server) or in the desktop app ("On this computer", runs on their own PC). The repository is still called LaCodeX, and older names (Laconic AI, V Ai) survive in internal identifiers.

## Commands

Everything runs natively on Windows. Python lives in `backend\.venv` and, separately, `litellm\.venv`.

### Run

| What | Command |
|---|---|
| Install or update everything, apply migrations | `.\run.bat install` |
| LiteLLM (port 4000) and backend (port 8000) | `.\run.bat` |
| Backend only | `.\run.bat backend` |
| Web dev server on port 3000, proxies `/api/v1` to 8000 | `yarn dev` in `frontend/` |
| Admin site on port 3002, same proxy | `yarn dev` in `admin/` |
| Desktop app | `npm run build:web`, then `npm start` in `desktop/` |

Start the backend through `run.bat` or `run.py`, not `uvicorn` directly: `run.py` sets the event loop and WebSocket options the Agent SDK needs on Windows. `?mock=1` on a project page replays recorded chats without a model.

### Backend tests (in `backend/`)

```powershell
.venv\Scripts\python -m pytest tests/unit -q
.venv\Scripts\python -m pytest tests/unit/test_policies.py -k "name" -q
.venv\Scripts\python -m ruff check app tests migrations
.venv\Scripts\alembic revision --autogenerate -m "message"
```

`..\scripts\test.ps1` runs unit and integration tests; `-E2E`, `-Performance`, `-Live`, `-All` and `-Lint` select more. Integration tests need PostgreSQL and are skipped when `.env` has `DB_TYPE=oracle`. They drop and recreate the `laconic_test` schema, so never point them at `laconic`.

### Frontend (in `frontend/`, Yarn 4 through corepack)

```powershell
yarn typecheck
yarn lint
yarn test
yarn vitest run src/lib/sessionList.test.ts -t "test name"
yarn build
```

`admin/` is a separate project with the same commands.

### Desktop (in `desktop/`, npm)

```powershell
npm test
npm run test:smoke
node --test test/urls.test.cjs
```

`npm test` compiles first. The tests load `dist/`, so run `npm run build` before running a single file. `test:smoke` starts the real app and uses `frontend/dist`, so build the frontend first.

`pricing/`, `downloads/`, `installation-guide/`, `api-docs/` and `landing/` (marketing page) are independent sites with their own `package.json`.

## Architecture

### Two places where Claude runs

- **Server chats:** `backend/app/claude/` drives the Claude CLI through the Python Agent SDK. A message is queued in Redis; the process holding the session's Redis lease runs an `AgentRunner`, which turns SDK messages into numbered events (`translate.py`, `events.py`). Events are saved in the database and published to WebSocket clients. API processes only relay, so nothing about a run may live only in the memory of the process that received the request.
- **Local chats:** `desktop/src/local/manager.ts` (Electron main process) starts one `agentHost.ts` utility process per chat, which uses the TypeScript Agent SDK. The host asks the main process for every permission decision. Events go to the window over IPC and are uploaded in batches to `POST /sessions/{id}/events`, so history and admin pages work the same as for server chats. Claude's own memory of these chats is in `~/.ctu` (see `desktop/README.md`), and a chat only opens on the device that created it.

Both produce the same event contract (`docs/frontend-integration-guide.md`) and share the chat components in `frontend/src/features/chat/`. The pages are separate: `ChatPanel.tsx` for server chats and `features/local/LocalSessionPage.tsx` for local ones. A change to chat behaviour usually has to be made in both.

### Model traffic and money

Claude CLI → LiteLLM with a per-user virtual key → Anthropic with that user's own key. `litellm/laconic_byok.py` decrypts the user's key for each request; there is no shared fallback key. Local chats go through the backend's `/api/v1/llm` proxy (`app/llm_proxy/`) with a short-lived device token. Costs come from the CLI, which reports a running total for the whole chat, so each turn is the difference from the previous total.

### Backend

`app/core/container.py` is the dependency injection root; tests replace services there (`tests/conftest.py`, `tests/fakes.py`). Code is grouped by domain package, with routers in `app/api/v1/`. Raise `AppError` subclasses, never `HTTPException`. State changes write an audit record. User-supplied paths go through `SandboxPath`, and only `RuntimeProvider` starts processes. Background code opens its own session with `container.database.session()`.

### Admin site

`admin/` is its own Vite project (PM2 `laconic-ai-admin`, port 4515), so the website and the desktop app contain no admin pages. It uses the same API and sign-in; the backend checks permissions. Shared looks and the read-only chat view are copies at the same path as in `frontend/src`.

### Frontend and desktop shell

The desktop app bundles the built website and serves it from `app://laconic`; the main process forwards `/api` to the chosen server. Browser-only and desktop-only behaviour is separated by `getDesktop()` in `frontend/src/platform/desktop.ts`, whose types must match `desktop/src/preload.ts`. New versions: `app/desktop/announcer.py` checks for new installers once a minute and tells the apps over `WS /api/v1/updates`; they download at once and show Restart (`desktop/src/update.ts`). The website compares its main script with the one in `/login` once a minute and shows Refresh.

An older installed app can talk to a newer server and the reverse, so keep API changes compatible in both directions.

UI text goes in `frontend/src/i18n/messages.ts` in all three languages (en, zh-CN, zh-TW).

## Things that must change together

- **Database schema:** PostgreSQL uses Alembic. Oracle cannot replay those migrations: `app/database/bootstrap.py` creates missing tables from the models. For each new migration, update `ALEMBIC_HEAD` there and repeat by hand any new column on an existing table or any data change.
- **Claude models:** `frontend/src/features/chat/models.ts`, `backend/app/core/config.py` (default and allowed list), `backend/app/billing/catalog.py`, `model_id` in `backend/app/api/v1/billing.py`, and `litellm/config.yaml`. Give prices in the LiteLLM config when its version does not know the model, or spend counts as zero. Keep older models allowed for existing chats.
- **Agent SDK version:** `backend/requirements.txt`, `desktop/package.json` with its lock file, and the darwin-x64 pin in `.github/workflows/desktop.yml`. The bundled CLI must know the models offered.
- **Permission rules:** server rules are in `agent-runtime/policies/command-policy.json` and `app/claude/permissions.py`, local ones in `desktop/src/local/policy.ts`. `frontend/src/features/chat/permissionRules.json` is what `/permissions` shows, and tests on both sides check it against the real rules.
- **Twin implementations:** `backend/app/claude/task_list.py` and `desktop/src/local/taskList.ts` (task list and answer buttons); `backend/app/claude/documents.py` and `desktop/src/local/documents.ts` (Word files); `backend/app/claude/fork.py` and `desktop/src/local/forkTranscript.ts`; `backend/app/usage/running_total.py` and `desktop/src/local/turnCost.ts`.
- **Website and admin copies:** chat display (`src/features/chat/`, `src/stores/sessionEvents.ts`), `src/index.css`, `src/components/ui/` and `src/api/client.ts` exist in both `frontend/` and `admin/`.

## Names that must stay

Installed apps depend on the `Laconic AI Workspace` data folder and `.exe` name, the app ID `com.laconic.workspace`, the `laconic://` link scheme, and the `lacodex/desktop/<build>/` upload path. Changing them breaks updates, sign-ins or saved chats. Set `LACONIC_USER_DATA` when starting the desktop app for testing, so it does not touch the real app data or `~/.ctu`.

## Releases

- Pushing changes under `desktop/` or `frontend/` to `main` builds and publishes installers for all platforms (`.github/workflows/desktop.yml`).
- On the server, run `git pull`, then `backend\deploy\windows\run.bat` (packages, migrations, PM2 restart). A plain `pm2 restart` skips packages and migrations. The website is deployed with `frontend\deploy\windows\deploy.bat`.
- Update the server before the website and installers when they need a new endpoint or model.

## Documentation that is out of date

- `README.md` and `docs/architecture.md` describe the frontend as not part of the repository.
- `desktop/README.md` says running Claude Code on this computer and the local terminal are not built yet. Both are.
- `docs/openapi.json` lacks many newer endpoints (SSO, billing, fork and others). The live schema is at `/api/v1/openapi.json`. `yarn gen:api` generates `frontend/src/api/schema.d.ts` from the snapshot.
