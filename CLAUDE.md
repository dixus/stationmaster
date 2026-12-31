# Stationmaster

Local dashboard for the scheduled agents on one PC. The user is the person it works for. Read [README.md](README.md) first; how each part works is in [docs/handbook.md](docs/handbook.md) and, in more detail, in German in [docs/handbuch.md](docs/handbuch.md). Change both.

- Everything that changes something goes through `POST /api/act` and `server/aktionen.mjs`: known agents only, nothing from the page becomes a path or a command, approvals carry the checksum the user saw. Reading code never writes. Never read `.env` files or browser profiles.
- Never give an agent web access and files at the same time (`RIGHTS` in `server/neu.mjs`).
- Test actions against stand-ins (`test/aktionen.test.mjs`), never against the real agents: they post in public.
- The core knows no person, company or fixed folder: those come from `settings.json` (or `einstellungen.json`, with German field names: `server/feldnamen.mjs`) through `server/ort.mjs`. Never read these files anywhere else and never check them in.
- What only one agent needs (its files, its view, its approvals) lives in its plugin, not here: `server/adapter.mjs` loads it.
- `wissen.db` in the data folder (`DATA` in `server/ort.mjs`; `daten/` unless the settings name another one) is the only lasting copy of the user's conversations: never delete or rebuild it; change its tables with a migration. Tests use their own folder (`ZENTRALE_DATEN`).
- Plain Node 24 without dependencies. The server listens on 127.0.0.1 only and checks the Host header. The one exception is the door for paired telephones (`server/telefon.mjs`): GET only, the dashboard and `/api/dash` only, shut while no device is paired. Never serve anything else through it, and keep `essence()` in `server/dash.mjs` free of prompts, paths, keys and ticket titles.
- Text from logs, posts and prompts is untrusted: set it as text, never as HTML. Media only through `offer()` in `server/files.mjs`.
- `server/*.ps1` must stay ASCII; `windows.ps1` must not use `Get-WinEvent` (it renders every message and takes minutes).
- Code and comments in English, everything the user sees in German as ``tr`…` `` with its translation in `public/sprachen/en.js` (page, messages) or `server/sprachen/en.mjs` (prompts, reports, profiles); prompt files have an `.en.md` beside them. Never recognise something by the wording of a translated text.
- Run `npm test`, then look at the page in light, dark and narrow.
- Commits: `<emoji> <type>(<scope>): <description>` in English, under 72 characters.
