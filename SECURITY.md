# Security

## Reporting a vulnerability

Please do not open a public issue. Use **Security → Report a vulnerability** in this repository. The report stays private until there is a fix.

Say what an attacker needs, what they get, and how to repeat it. Use invented data: no real mails, logs, names or keys.

This is a personal project. There is no guaranteed response time and no bounty. Only the current state of `main` gets fixes.

## What counts

- Something from outside (a web page, a mail, a ticket, a log, the answer of a model) makes Stationmaster or an agent do something the user did not approve.
- Somebody without access to the PC reads or changes anything, for example through the browser, the local network or the door for telephones.
- An agent gets more rights than the page shows, or web access and files at the same time.
- Personal text goes somewhere the settings do not allow.
- Keys, tokens or passwords end up in the memory, in logs or on the page.

## Known and accepted

- Plugins run with all the rights of the user. They are entered by hand for that reason.
- Whoever is signed in to the PC as the user can read everything, including the memory, which is not encrypted on disk.
- The connection to a paired telephone is plain HTTP in the local network and shows only the dashboard.
