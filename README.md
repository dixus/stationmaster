# Stationmaster

A local control room for scheduled Claude Code agents on one Windows PC. It shows what every agent is doing, what it did, what it cost and what comes next, and it adds a daily plan and a searchable memory of your Claude Code conversations.

![Dashboard with running agents, open sessions and what is waiting](docs/images/dashboard.png)

> **The interface, the included agents and their reports are in English and German**; `language` in the settings chooses. Some file names and a few fixed words in the data are still German; the [glossary](docs/handbook.md#glossary) explains them. The screenshots show invented data. Code, comments, issues and pull requests are in English.

## What it does

- **Control room:** every scheduled agent with its steps, prompts, costs and next start. Start, pause and approve from the page.
- **Your own agents:** describe what you want, answer a few questions, look at a trial run, switch it on.
- **Today:** a plan for the day from your tasks, yesterday's commits and open sessions.
- **Memory:** keeps your Claude Code conversations, which Claude Code itself deletes after about 30 days, and answers questions about them with sources.
- **Claude Code:** all open sessions on this PC, and which of them wait for you.
- **Watcher:** reads every finished run and suggests improvements to the agents, with a quote as evidence. It changes nothing by itself.

| | |
|---|---|
| ![Plan for the day](docs/images/today.png) | ![Answer from the memory with its source](docs/images/memory-ask.png) |
| ![Open Claude Code sessions](docs/images/claude-code.png) | ![Suggestions of the watcher](docs/images/watcher.png) |

More pictures: [control room](docs/images/control-room.png), [map of the memory](docs/images/memory-map.png).

## Getting started

You need Windows, [Node 24](https://nodejs.org), Git and [Claude Code](https://claude.com/claude-code), signed in once. There is nothing to install with npm.

1. Clone this repository into a normal folder, not below `AppData`.
2. Copy `settings.example.json` to `settings.json`. Choose the language (`en` or `de`), enter your name, and under `repos` the folder that holds your repositories. Leave the rest as it is.
3. Double-click `stationmaster.cmd`. The page opens in its own window. The address is http://stationmaster.localhost:4820.
4. Open "More" → "Modules". It shows what is switched on, what is missing for the rest, and which of the included agents have no Windows task yet. "Set up" creates the task.

Set up the agent "Memory" first, because it collects what the others work with. **It reads all Claude Code conversations on this PC**, whatever the project. The repositories you list under `memory.repos` add their documents and commits. You can exclude a project or forget a conversation later on the page "Memory". Restart Stationmaster after every change to the settings.

**Costs:** Several agents call Claude, among them "Morning report", "Condensing", "Watcher" and "Ask me", and count towards your usage limits. The page "Costs" shows the list price per agent and month.

To start with Windows: `powershell -ExecutionPolicy Bypass -File autostart-an.ps1` (`autostart-aus.ps1` undoes it).

## Modules

Everything here is off until you enter it in `settings.json`, or install or sign in to what it needs. What is off does not appear on the page. The page “Modules” has switches and takes the IDs; paths, model addresses and plugins are only ever entered by hand.

| Module | What it adds | Needs |
|---|---|---|
| Microsoft Planner | your tasks from Planner instead of the built-in list | Python, Azure CLI |
| Azure DevOps | tickets, pull requests and two agents that check and build tickets | Azure CLI, Docker for the builder |
| Mail | sent mail in the memory, an inbox view, drafts for replies | an app registration in Microsoft 365 |
| Sending | mails and Teams messages that you confirm one by one | a second app registration |
| Own models | personal text goes to your Azure OpenAI models instead of Claude | Azure OpenAI |
| Search by meaning | finds what was said in other words, on your PC | Ollama |
| Dictation | speech to text, on your PC | Python and a speech model |
| Telegram | morning report and alerts on your phone | your own bot |
| Backup | an encrypted copy of the memory every day; on as soon as OneDrive is signed in | OneDrive |

The [handbook](docs/handbook.md) explains every setting and every part ([German version](docs/handbuch.md)).

## Plugins

Agents for your own services and projects live in plugins, in your own repository. Copy the template, check it with one command, enter it by hand: [Writing a plugin](docs/plugins.md).

## Security and privacy

- **Local.** The server listens on 127.0.0.1 only. If you pair a phone, a second, read-only door opens in your local network and shows the dashboard numbers. That connection is not encrypted, so use it in your own network only.
- **Web or files, never both.** An agent made on the page can either search the web or read a folder. A web page therefore cannot talk it into sending your files away.
- **You approve.** Posts are approved in exactly the version you saw. Mails and messages are confirmed one by one.
- **Where text goes.** Without your own models, conversations, tasks and notes go to Claude for evaluation. Mail goes to Claude only if you allow it with `mail.claude`. With your own models in Azure, the agents of Stationmaster use only those and never fall back to Claude. Your own sessions, agents you make on the page, and agents that work on code always use Claude.

Know the limits:

- The memory is **not encrypted** on your disk. Use BitLocker or something like it. Passwords and tokens are masked before they are stored, but no filter catches everything.
- Plugins run with all your rights. There is no sandbox. Read their code first.
- The ticket checker closes tickets on its own when it finds them done. Try it on a small project first.
- Nobody has audited this project independently.

Found a hole? See [SECURITY.md](SECURITY.md).

## Status

This is a personal project, built around the way one person works and opened up for others. It runs on Windows only, and things may still change. Ideas, bug reports and pull requests are welcome: [CONTRIBUTING.md](CONTRIBUTING.md).

[MIT licence](LICENSE). Not affiliated with Anthropic or Microsoft.
