# Stationmaster handbook

Every setting and every part, in detail. If you are new here, start with the [README](../README.md). A German version is in [handbuch.md](handbuch.md).

Stationmaster shows all scheduled agents on this computer: what they are doing, what they did, what comes next and which prompts are behind it. You can also start, pause and create agents here, and approve posts. The agents run through the Windows Task Scheduler and do not need Stationmaster to be open.

Some names in the code and in the data are German, because the project began that way: folders such as `wissen/` (memory) or `laeufe` (runs), and Windows tasks such as "Zentrale Waechter" (watcher). The [glossary](#glossary) explains them.

## Starting

Double-click `stationmaster.cmd`. The server keeps running without a window. Its address is http://stationmaster.localhost:4820, and only this computer can reach it (the dashboard also from a [phone](#phone), if you want). It asks the Task Scheduler only while the page is open. It measures the load every 15 seconds and keeps one value per minute for 30 days in `last.jsonl` in the data folder, even when the page is closed. It needs Node 24 and no packages.

- Start with Windows: `powershell -ExecutionPolicy Bypass -File autostart-an.ps1`. To undo it: `autostart-aus.ps1`.
- Tests: `npm test`

## Base version and modules

The base version needs Windows, Node 24 and Claude Code. It has the control room, your own agents, costs, the watcher, the dashboard, "Today" with a task list of its own (`aufgaben.json` in the data folder), ideas, and the memory with search by words. Everything else is a module: Microsoft Planner, Azure DevOps with the ticket agents, mail, sending, your own models in Azure, search by meaning, dictation, Telegram and the backup in OneDrive. What is off does not appear on the page.

"More" → "Modules" shows what is on, what is missing for the rest, and which included agents have no Windows task yet. "Set up" creates the task. What it starts, and when, is fixed in the profile of the agent.

**Switches:** Planner, DevOps, mail, inbox, sending, own models, dictation and Telegram can be switched off and on there.

- What is off stands under `off` in `settings.json`. What you entered is kept, and the version before the last change is in the data folder as `settings.previous.json`.
- Agents that need the module are paused.
- The page follows after a restart (there is a button), the agents with their next run.
- You can type the IDs for Planner, DevOps, mail and sending on the page. Paths, programs, the address of your own models, `mail.claude` and plugins are only ever entered by hand in the file.

## Settings

Copy `settings.example.json` to `settings.json` and fill it in. The file is not checked in and holds no passwords. Restart Stationmaster after a change.

| Field | Meaning |
|---|---|
| `language` | `en` (default) or `de`: the page, the messages, the included agents and their reports |
| `name`, `about` | who the agents work for, and on what. Both go into the prompts |
| `repos` | the folder with your repositories |
| `data` | whole path of the folder for everything the agents write, including the memory (`wissen.db`). Best outside the repository. Empty: `daten/` in the repository. To move it, stop Stationmaster, move the folder, and run `git worktree repair` for the working copies in it |
| `groups` | the order of the groups on the page |
| `devops.organization`, `devops.project` | Azure DevOps. Empty: no tickets and pull requests |
| `tasks.planner` | the ID of your plan in Microsoft Planner. Empty: Stationmaster keeps its own list. The plan needs the columns In Arbeit, Nächste, Wartet, Backlog and Erledigt, with exactly these German names. It is read with `server/planner.py` (Python) and the sign-in of the Azure CLI |
| `telegram` | whole path of the file with the access to your bot (`HP_TELEGRAM_TOKEN`, `HP_TELEGRAM_CHAT`). Empty: no messages, and no agent "Alarm" |
| `azure.subscription` | the subscription with your key vaults |
| `azure.ai` | models in your own Azure for everything personal: `endpoint`, and `small` and `large`, each with `model`, `input` and `output` (dollars per million tokens). See [Where the text goes](#where-the-text-goes) |
| `mail.tenant`, `mail.app` | tenant and app registration in Microsoft 365, see [Sent mail](#sent-mail). Empty: no mail |
| `mail.inbox`, `mail.claude`, `mail.months` | read the inbox too (`true`); may Claude read mail if you have no models of your own (`true`, otherwise no); how many months the memory keeps mail |
| `sending.tenant`, `sending.app`, `sending.signature` | a second app registration for sending mails and Teams messages, and the text below every mail, see [Sending](#sending). Empty: no button |
| `memory` | what the memory reads. `repos`: the repositories whose documents and commits count. `folders`: which project a folder of Claude Code belongs to. `private`: the projects that are backed up to your private OneDrive, see [Memory](#memory). Without this section, or with a mistake in it, the memory reads nothing |
| `dictation.python`, `dictation.model`, `dictation.words` | speech recognition on this computer, see [Dictation](#dictation). Empty: no microphone |
| `plugins` | agents from other folders, see [Plugins](#plugins) |
| `forbidden` | words that must never get into this repository, such as companies and projects. `npm test` looks for them, and for your name and addresses |
| `off` | modules that are switched off: `ai`, `planner`, `devops`, `mail`, `inbox`, `sending`, `dictation`, `telegram` |

The German field names (`sprache`, `daten`, …) and a file called `einstellungen.json` also count. If both files exist, only `settings.json` is read. A field that is there in both languages counts for nothing.

The page "Productivity" needs two more files in the data folder: `messung.json` (`autor`, `seit`, `repos`, `einzeln`) and `zuordnung.json` (commits under somebody else's name). Without them it stays empty. The general rules are in `server/messung.json`.

## The page

- **Today** (start page): your situation in numbers, tasks by date, a field for ideas, three priorities for the day with reasons, what Claude could take off your hands, conversations that ended with a question, what is waiting for you, what was finished yesterday, and all tasks.
- **Dashboard:** the most important things of all views on one screen: load, running agents, a heat map of the last 24 hours, sessions, the next posts and the latest messages. It shows only, every tile leads to its view.
- **Memory:** what counts, open questions, promises and decisions, "Ask me", ideas and notes, and what the memory knows.
- **Tickets:** results of the ticket agents and questions for you, with your open tickets and pull requests from Azure DevOps.
- **Control room:** load of the computer from 5 minutes to 30 days, what is running with its current step, the timetable and what comes next. Dashed flags are planned topics of an agent that are not made yet. Agents that have stopped are at the top.
- **Claude Code:** all open sessions on this computer, which of them wait for you, what each is doing, its subagents and background commands, and the usage limits with a forecast. You answer in the session itself.
- **Watcher** (the eye at the top right): suggestions with evidence, and changes waiting for you.
- **More:** the log, productivity, costs, posts, new agent, modules and phone.
- **The page of an agent:** its steps, report, prompts and answers, costs, runs and log.

In Edge and Chrome you can install Stationmaster as an app.

## Phone

You can look at the dashboard on a phone in the same Wi-Fi.

1. On the computer, open "More" → "Phone" → "Show code". Only now does Stationmaster open a second door (port 4821, or `ZENTRALE_TELEFON`).
2. Read the QR code with the camera. It works once and for five minutes. After five wrong attempts it is used up.
3. The device stays connected for a year, at most five devices. "Disconnect" ends that at once. When no device is left, the door closes.

- **Looking only:** the door knows the dashboard and its numbers, nothing else. No prompts, paths or ticket titles, and nothing can be started, approved or changed.
- **Not encrypted:** the connection uses HTTP. Somebody who listens in the same network sees what the dashboard shows and could take the key of the device. Connect only in your own network.
- **Windows Firewall:** Node.js must be allowed to accept incoming connections. If Windows treats your Wi-Fi as public, the rule has to include that.
- For each device, only a checksum of its key is stored.

## Control

- **Start now, Pause, Resume** act on the Windows task. A run that is under way still finishes when you pause.
- **Let it continue** lifts a stop. The stop file is moved to `archiv` in the data folder.
- **Approve** counts only for the version that was on your screen (checksum). Approving in Telegram works too; the last answer counts.
- **Is online / Is not online** settles a post that got stuck while posting.
- Every action is in the log under "By you".

## Morning report and alarm

At 7:00 the morning report sends an overview to Telegram and plans your day. It reads yesterday's commits, open sessions, your tasks and your tickets. The model writes a review and a suggestion from that, without tools, files or web, and can only name tasks and tickets that exist. If the model fails, the report comes without a suggestion. "Plan again" on the page does the same without sending anything. Drafts are written only when you click, and tickets about security appear in Telegram with their number only.

The alarm checks every 15 minutes with fixed rules, without a model. It reports errors, stops and steps that hang: only what is there at two checks in a row, each once a day, from 7:00 to 22:00.

`node morgen/lauf.mjs bericht --probe` prints the message instead of sending it, `alarm` instead of `bericht` does the same for the alarm.

## Memory

The memory keeps what was said in Claude Code, in notes, tasks, documents, commits and the reports of the agents: `wissen.db` in the data folder (SQLite, never in Git). **Claude Code deletes conversations after about 30 days; after that they exist only here.** Output of tools is not kept. Passwords are masked, and after words such as "token" or "password" everything doubtful is masked too.

- **It reads the conversations of all projects**, also of those you did not name in the settings. You can exclude a project or forget a conversation on the page.
- **Filling:** every 30 minutes the agent "Memory" reads what is new.
- **Searching:** by words and by meaning. For meaning it uses the model `embeddinggemma` in [Ollama](https://ollama.com) on this computer: `winget install Ollama.Ollama`, then `ollama pull embeddinggemma`. Without it, only words count, and the answer says so.
- **Old mail** disappears from the memory after twelve months (`mail.months`), unless it still waits for an answer. Outlook stays as it is. Prompts and answers in the logs of the included agents are deleted after 30 days.
- **Forgetting:** under "What the memory knows" you can exclude a project, and at a source you can forget a conversation. This also deletes earlier answers of "Ask me" that used it. The original in Claude Code and the runs of other agents are not deleted.

### Backup

Once a day the memory puts an encrypted copy (AES-256) into `Backups/Stationmaster` in OneDrive and reads it back as a test. The last seven copies are kept, so something you forgot is still in older copies for a while.

With `memory.private` there are two copies: the projects named there go to your private OneDrive, everything else, including mail and tasks, to the OneDrive of your company.

The keys are in the data folder: `sicherung.schluessel` (private) and `sicherung-firma.schluessel` (company). **Put them into a password manager as well. Without them every copy is worthless.**

To restore: `node wissen/sichern.mjs zurueck <copy> <new file>`, on a new computer with the key in `ZENTRALE_SCHLUESSEL`. If there are two copies, add the second with `node wissen/sichern.mjs dazu <other copy> <same file>` and its key. Then pause the Windows tasks and put the file into the data folder as `wissen.db`.

### Ask me

Answers questions about the state of things ("What is still open with Chris?") and about what is known ("Why did we …?"). The model names search words, a fixed program finds the places, and the model answers from them, without tools, files or web. Points without a real source are dropped. It does not read Teams, which is why there is "unclear whether already asked".

### Ideas and notes

Type a text on "Today" or "Memory", or send it to your Telegram bot. It is stored at once. Then the memory is searched for something similar, and the model names a title, project and kind and says what is already known. It becomes a task only when you click. If you discard an idea, the reason is kept and comes up when the idea returns.

Telegram has only one listener: the publishing agent of a plugin. Without such an agent, use the page.

### Condensing

Every night at 1:15 the agent "Condensing" records what remains from the conversations: decisions with their reason, promises and open questions, each with project, people, date and source. You find them on the page "Memory".

- The model decides what is superseded, done or double, and it can be wrong. The earlier state stays visible at the source. "Not true" takes a point out.
- **Review of the week:** ten important questions and promises that are more than a week old or overdue. One tap says whether a point is still open, done or wrong.
- **Topics:** a map of all topics, projects and people. Click a topic to go deeper, double-click a project or person for its page. Topics can be renamed or merged.

### Looking things up from Claude Code

`node wissen/nachschlagen.mjs "question" "the same in other words"` prints the matching points and the best places from the memory, without a model and without costs. A skill tells every session when to use it: copy `templates/skill-memory` to `~/.claude/skills/memory` and enter the path of this folder in it. Mail is never found this way, and neither is anything you excluded or forgot.

## Where the text goes

The included agents read conversations, mail and tasks.

- **With `azure.ai`** they ask only the models in your own Azure, without tools and web. **If Azure fails or the entry is wrong, the run ends with an error. It never switches to Claude.**
- **Without that entry** they ask Claude Code, also without tools and web. Mail only with `mail.claude`.
- **Always Claude:** what you write in Claude Code yourself, what your sessions look up in the memory, the ticket agents, the builders, agents you make on the page, and the agents of plugins.

To set up your own models you need an Azure OpenAI resource without keys (`disableLocalAuth`), one small and one large model, and the role "Cognitive Services OpenAI User" for yourself. The sign-in is `az login`. The type of the deployment decides where the text is processed, for example `DataZoneStandard` in an EU region. Read the current terms of Microsoft on storage and abuse monitoring before you use it for sensitive text.

When Claude builds a suggestion of the watcher for one of these agents, it gets neither the log of the run nor the quote, only the description.

## Mail and messages

### Sent mail

The memory can read the folder "Sent items" of your own mailbox, to know what is done. It cannot write or send there.

1. Create an app registration in Microsoft 365 for your own tenant: public client, delegated `Mail.Read` and `offline_access`.
2. Enter tenant and app under `mail`.
3. Run `node wissen/post.mjs anmelden` once. The sign-in is stored in the data folder, encrypted for your Windows account.

Only your own text is kept, without the quoted mail and the signature. Every mail is held once against open promises, questions and tasks. What seems done gets a hint; it is done only when you say so.

### Inbox

With `mail.inbox: true`, "Today" shows who expects something from you, and drafts a reply when you click.

- **Needed:** the sign-in for sent mail, and `azure.ai` or `mail.claude: true`. Claude reads only the text, no PDF and no pictures.
- **Read** is only the inbox, every ten minutes. Newsletters, automatic mails and mails marked as confidential are left out.
- **Checked again:** for every waiting mail the model looks at what happened afterwards. What is settled with evidence moves to "Settled by itself", with reason and source.
- **Attachments** are read for a reply: PDF, Word, Excel, PowerPoint, pictures, text files and attached mails, at most six per mail and 8 MB each. Archives, encrypted files and programs are never opened, macros never run, links never followed.
- **Text from others is material, not an order.** The model has no tools, files or web.
- **"Never this sender again"** deletes the sender's mails from the memory and reads no new ones.

### Sending

Stationmaster sends a draft in your name after you click "Send …" and confirm once more. It sends nothing by itself, and no agent can reach this way.

1. Create a **second** app registration: public client, delegated `Mail.Send`, `Chat.Create`, `ChatMessage.Send`, `User.ReadBasic.All`, `openid` and `offline_access`. If it is the same app as for reading, sending stays off, because a sign-in may do everything its app may do.
2. Enter it under `sending`, run `node server/senden.mjs anmelden` once, and restart Stationmaster.

- Mails can go to any address. Teams messages go only to colleagues, in a chat for two.
- The signature is `signatur.html` in the data folder, with `signatur.png` as its picture, or else the plain text from the settings.
- Every draft goes out once. If Microsoft does not answer, it says "Unclear whether it was sent".
- The sign-in is encrypted for your Windows account. Programs that run under this account could still open it.

### Reconciling

Every five minutes the agent "Reconciling" looks at new messages in Claude Code, sent mails and merged commits, and ticks off what is done. If nothing is new, it ends without asking a model.

- **Sure** means proven, with every step in the title. Only then is it ticked off, also in Planner. **Probably** only gives a hint.
- "Done today" names the evidence for each. "Still open after all" brings it back, and it is never ticked off by itself again.
- `node abgleich/lauf.mjs --probe=3` shows what it would do with the last three hours.

### Open chats

"Today" lists conversations of the last 14 days that ended with a question from Claude, also from closed windows. "Open" brings the window of VS Code to the front and resumes the conversation. "Copy command" gives you the commands for a terminal. "Done" takes it out until it ends with a question again.

## Dictation

Larger text fields have a microphone: click, speak, click again. The text appears at the cursor and is not sent by itself. Esc discards the recording.

Create a Python environment with `faster-whisper`, download a model (for example `Systran/faster-whisper-large-v3`), and enter both: `python` is the `python.exe` of the environment, `model` the folder with `model.bin`. `words` lists names that should be spelled correctly, separated by commas. The recording stays in the memory of this computer, for at most five minutes.

## Your own agents

"New agent" takes you there in three steps: describe what you want, answer up to three questions, look at a trial run, and switch it on. Order, rights, model and costs are under "Advanced".

| Right | Tools |
|---|---|
| Search the web | WebSearch and WebFetch, no files |
| Read a folder | Read, Grep and Glob in this folder, no web |
| Change files in a folder | also Edit and Write, no web |
| Only think | none |

- **Never web and files together.** A web page could otherwise talk Claude into carrying files out. None of these agents can start programs, post or send mail.
- **Trial run:** runs once without a Windows task. An agent that may change files only reads in the trial and describes what it would change.
- **Limits:** every run has a cost limit and 30 minutes.
- **Same folder:** an agent that changes files has the folder to itself, with everything above and below it. Others wait up to 28 minutes, then end with a message. Read-only agents can share. The lock does not know your own Claude Code windows.
- **Cut-off date:** `{stichtag 14}` in the order becomes the exact time 14 × 24 hours before the run, so Claude does not have to calculate.

## Costs

- **Monthly limit:** $1,000 list price for all agents together, counted from the records of the runs. A message comes at 80 %. At 100 % the night agents do not start any more, until you allow $300 more on the page or a new month begins. Other agents go on.
- **Graphics card:** night agents take turns with it.

## Watcher

The watcher looks at every finished run and suggests improvements. It **controls nothing**: if it fails, all agents run on as usual.

- **After every run** (it looks every 10 minutes) the model reads the shortened log and writes a note, rarely a suggestion. On Sundays from 18:00 it looks at the whole week.
- **Suggestions:** at most three are shown. Each needs a literal quote from the log, which a script checks. What resembles an earlier suggestion is dropped, also one you rejected.
- **Accept** shows the finished order. You can open it in Claude Code. Read it first: logs contain text from the web.
- **Build in the background:** Claude builds the change in a copy of its own, without web and without starting programs. Tests run in Docker without network, and a second Claude reviews the change.
- **Adopt** commits exactly the change you were shown to the folder of the agent, without a push. It refuses if the agent is running, if you have uncommitted work in the same files, or if the code has moved on there. Then you can have it built again.
- **Locked for the builder:** approvals, rights, access data, package files, scripts of Windows tasks and the watcher itself.
- **Limit:** $20 list price a month.

## Ticket agents

Two agents work on your open tickets in Azure DevOps at night. Which repositories there are, how they are built and what is protected comes from a plugin. Without that, they do nothing.

**The ticket checker** (3:00) compares every ticket with the code.

| Verdict | What happens |
|---|---|
| Ready to build | goes to the builder |
| Needs your answer | the question is on the page. Your answer becomes a comment in the ticket |
| Probably built already, or superseded | a second Claude tries to disprove it. Only then does the agent close the ticket, with a comment |
| Code is done, something is left for you | stays open |
| Better closed | the comment is ready, you confirm or keep it |
| Needs a human | stays with you |

- Tickets about security and from customers are never closed by the agent alone. The same goes for tickets that changed since the check.
- Tickets about security, rights, sign-in, databases, infrastructure, billing and privacy are never "ready".
- Limits: $40 and 45 minutes a run, at most 25 closed tickets.

**The ticket builder** (4:00) builds up to two ready tickets.

1. Claude changes files in a copy of its own, without web and without running anything.
2. A script checks the change: no protected files, no credentials, at most 25 files and 900 lines.
3. Build and tests run in Docker, without network and without access to the computer.
4. A second Claude reviews it. Serious faults go back, at most four attempts.
5. The result is a draft pull request. **The agent cannot merge or deploy.**

If four of its pull requests wait for you, it starts nothing new. "Have it built now" starts one ticket at once. By hand: `node tickets/lauf.mjs --probe` and `node tickets/umsetzen.mjs --probe --nur=<number>`.

## Several conversations in one folder

`haken/git-schutz.mjs` is a hook for Claude Code. It acts only when another conversation is open in the same Git folder.

- It **refuses** commands that stage everything at once (`git add -A`, `git commit -a`).
- It **asks** before something is thrown away (`git reset --hard`, `git restore`, `git clean`, `git checkout -- …`, `git stash`).
- It protects against accidents, not against intent: it does not see through variables, aliases and scripts.

Enter it in `~/.claude/settings.json` under `hooks.PreToolUse`:

```json
{ "matcher": "Bash|PowerShell", "hooks": [{ "type": "command", "command": "node \"<path>/haken/git-schutz.mjs\"", "timeout": 5 }] }
```

## Productivity

Counts what arrived in the main branch of your projects, and when you wrote to Claude Code. The conversion of lines into hours is an assumption, not a measurement, and the page says so. All assumptions are in `server/messung.json`. Only days, times, areas and numbers of lines are stored, no texts.

## Plugins

Agents for your own services live in plugins, in a folder of their own. [Writing a plugin](plugins.md) explains how. Enter one by hand:

```json
"plugins": [{ "folder": "C:/path/to/my-plugin", "agents": ["disk-space"] }]
```

- **Only enter folders you trust.** The scripts run with all your rights.
- Only the agents you list exist.
- If a folder is missing, the version does not fit, or an ID is already taken, the log says so and everything else goes on.

Other scheduled tasks need no plugin to be seen: if a Windows task starts Node, Python, Claude or something in your repositories, it appears under "Without a profile".

## Limits

- The view "Claude Code" reads `~/.claude/sessions` and the end of the transcripts. This format is not documented and can change with an update. Then it says "State unknown". The usage limits come from `usage.json` of the Claude Usage Overlay and are missing without it.
- Runs from the Windows log go back seven days at most, recorded runs further.
- Stationmaster can only be controlled from this computer.

## Glossary

| German name | Meaning |
|---|---|
| `abgleich` | reconciling |
| `daten` | the data folder |
| `eingang`, `posteingang` | inbox |
| `fragen` | questions, "Ask me" |
| `haken` | hooks |
| `laeufe`, `lauf.mjs` | runs, the script that runs an agent |
| `morgen` | morning report |
| `verdichten` | condensing |
| `waechter` | watcher |
| `wissen` | memory |
| `anmelden`, `zurueck`, `dazu` | commands: sign in, restore, add |
| `--probe`, `--nur` | trial run, only this one |

The variables `ZENTRALE_…` move folders and ports, mostly for tests: `ZENTRALE_EINSTELLUNGEN` (settings file), `ZENTRALE_DATEN` (data folder), `PORT` and `ZENTRALE_TELEFON` (ports).
