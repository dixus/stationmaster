# Contributing

Thank you for helping. The interface and the included agents exist in English and German; code, comments, commits, issues and pull requests are in English.

## Plugin or core?

An agent for a particular service, company or project is a **plugin** in your own repository, see [docs/plugins.md](docs/plugins.md). The core takes what helps everybody: the page, the runner, the base version and its modules. If you are unsure, open an issue first.

## Working on the core

1. You need Windows, Git and Node 24. There are no packages to install, and none will be added. Clone into a normal folder: below `AppData` two tests fail, because agents may not work there.
2. `npm test` must pass. Tests use stand-ins and throwaway folders, never real agents or accounts.
3. Look at changed pages in light, dark and narrow.
   Texts for the user are written in German as ``tr`…` ``; the translation goes into `public/sprachen/en.js` for the page and its messages, and into `server/sprachen/en.mjs` for the prompts, reports and profiles of the agents. A long prompt in its own file has the English one beside it (`auftrag.md`, `auftrag.en.md`); the fixed words an answer is read by, such as `offen` or `sicher`, stay the same in both. A test names every text without one. To add a language, copy both files, add the prompt files, and add its name to `LANGUAGES` in `public/sprache.js` and its paths in `server/index.mjs` and `server/ort.mjs`.
4. Commits: `<emoji> <type>(<scope>): <description>`, under 72 characters.

## What a change must not do

- Start or change something from the page other than through `POST /api/act` and `server/aktionen.mjs`. The page never sends paths or commands.
- Give an agent web access and files at the same time.
- Show text from logs, mails, posts or models as HTML.
- Listen on anything but 127.0.0.1. The read-only door for paired telephones is the only exception.
- Name persons, companies or fixed folders. They belong into `settings.json`, which is never checked in.
- Send personal text to a new place without the user switching that on.
- Break a plugin silently: whoever changes what [docs/plugins.md](docs/plugins.md) promises raises `INTERFACE`.

## Reporting mistakes

Security holes go through [SECURITY.md](SECURITY.md), never into a public issue. Please leave out personal data: screenshots, logs and records of runs can contain mails, names and paths.
