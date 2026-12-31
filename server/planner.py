#!/usr/bin/env python3
"""The user's plan in Microsoft Planner, for server/planner.mjs.

Through Microsoft Graph, with the login of the Azure CLI (az login). Which plan
and which Azure DevOps project come from the settings, through the environment.

  planner.py list | sync
  planner.py add "Title" [--note "text"] [--bucket "Nächste"]
  planner.py done <task id> | move <task id> --bucket "In Arbeit"

sync completes tasks whose note carries a line "Erledigt wenn: <kind>:<id>"
that is met in Azure DevOps: pr (completed or abandoned), build (finished),
wi (Closed, Done, Resolved or Removed). Nothing here can delete a task.
"""
import argparse
import datetime as dt
import json
import os
import re
import shutil
import subprocess
import sys
import urllib.error
import urllib.request

PLAN_ID = os.environ["ZENTRALE_PLAN"]
GRAPH = "https://graph.microsoft.com/v1.0"
DEFAULT_BUCKET = "Nächste"
DONE_BUCKET = "Erledigt"
# Kanban board: Backlog -> Nächste -> In Arbeit -> Wartet -> Erledigt.
# Listing order puts what is being worked on first; buckets not named here come last.
BUCKET_ORDER = ["In Arbeit", "Nächste", "Wartet", "Backlog", "Erledigt"]

ADO = os.environ.get("ZENTRALE_ADO")
ADO_RESOURCE = "499b84ac-1321-427f-aa17-267ca6975798"
WHEN_RE = re.compile(r"Erledigt wenn:\s*(pr|build|wi):(\d+)", re.IGNORECASE)
WI_DONE_STATES = {"closed", "done", "resolved", "removed"}

sys.stdout.reconfigure(encoding="utf-8")
sys.stderr.reconfigure(encoding="utf-8")

_tokens = {}


def token(resource="https://graph.microsoft.com"):
    if resource in _tokens:
        return _tokens[resource]
    az = shutil.which("az")
    if not az:
        raise RuntimeError("Azure CLI (az) nicht gefunden.")
    r = subprocess.run(
        [az, "account", "get-access-token", "--resource", resource,
         "--query", "accessToken", "-o", "tsv"],
        capture_output=True, text=True, encoding="utf-8", errors="replace",
    )
    if r.returncode != 0 or not r.stdout.strip():
        detail = (r.stderr or "").strip().splitlines()
        raise RuntimeError("Anmeldung mit `az login` nötig. " + (detail[-1] if detail else ""))
    _tokens[resource] = r.stdout.strip()
    return _tokens[resource]


def ado(path):
    if not ADO:
        raise RuntimeError("Azure DevOps ist nicht eingerichtet.")
    req = urllib.request.Request(f"{ADO}{path}?api-version=7.1")
    req.add_header("Authorization", "Bearer " + token(ADO_RESOURCE))
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            return json.loads(resp.read())
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"ADO {path}: HTTP {e.code}")


def graph(method, path, body=None, etag=None):
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req = urllib.request.Request(GRAPH + path, data=data, method=method)
    req.add_header("Authorization", "Bearer " + token())
    req.add_header("Accept", "application/json")
    if data is not None:
        req.add_header("Content-Type", "application/json")
    if etag:
        req.add_header("If-Match", etag)
    if method == "PATCH":
        req.add_header("Prefer", "return=representation")
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            raw = resp.read()
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as e:
        text = e.read().decode("utf-8", "replace")[:300]
        raise RuntimeError(f"Graph {method} {path}: HTTP {e.code} {text}")
    except urllib.error.URLError as e:
        raise RuntimeError(f"Graph nicht erreichbar: {e.reason}")


def buckets():
    items = graph("GET", f"/planner/plans/{PLAN_ID}/buckets")["value"]
    return {b["id"]: b["name"] for b in items}


def bucket_id(name, by_id):
    wanted = name.strip().casefold()
    for bid, bname in by_id.items():
        if bname.casefold() == wanted:
            return bid
    raise RuntimeError(f"Bucket '{name}' nicht gefunden. Vorhanden: {', '.join(by_id.values())}")


def tasks():
    return graph("GET", f"/planner/plans/{PLAN_ID}/tasks")["value"]


def resolve(task_ref):
    matches = [t for t in tasks() if t["id"].startswith(task_ref)]
    if len(matches) != 1:
        raise RuntimeError(f"Aufgabe '{task_ref}' ist nicht eindeutig ({len(matches)} Treffer).")
    return matches[0]


def due_date(task):
    value = task.get("dueDateTime")
    return value[:10] if value else None


def condition_met(kind, number):
    """Return a short reason when the condition holds, else None."""
    if kind == "pr":
        pr = ado(f"/git/pullrequests/{number}")
        return f"PR {number} {pr['status']}" if pr["status"] in ("completed", "abandoned") else None
    if kind == "build":
        b = ado(f"/build/builds/{number}")
        return f"Lauf {number} beendet ({b.get('result')})" if b["status"] == "completed" else None
    state = ado(f"/wit/workitems/{number}")["fields"]["System.State"]
    return f"#{number} {state}" if state.casefold() in WI_DONE_STATES else None


def complete(task, by_id):
    patch = {"percentComplete": 100}
    for bid, name in by_id.items():
        if name == DONE_BUCKET:
            patch["bucketId"] = bid
    graph("PATCH", f"/planner/tasks/{task['id']}", patch, etag=task["@odata.etag"])


def cmd_sync(args):
    by_id = buckets()
    items = graph("GET", f"/planner/plans/{PLAN_ID}/tasks?$expand=details")["value"]
    for t in items:
        if t.get("percentComplete", 0) >= 100:
            continue
        m = WHEN_RE.search((t.get("details") or {}).get("description") or "")
        if not m:
            continue
        try:
            reason = condition_met(m.group(1).lower(), m.group(2))
        except RuntimeError as e:
            print(f"Abgleich übersprungen: {t['id'][:8]} {t['title']} ({e})")
            continue
        if reason:
            complete(t, by_id)
            print(f"Automatisch erledigt: {t['id'][:8]} {t['title']} – {reason}")


def cmd_list(args):
    if args.sync:
        cmd_sync(args)
    by_id = buckets()
    today = dt.date.today().isoformat()
    items = tasks()
    if not args.all:
        items = [t for t in items if t.get("percentComplete", 0) < 100]

    def order(name):
        return BUCKET_ORDER.index(name) if name in BUCKET_ORDER else len(BUCKET_ORDER)

    grouped = {}
    for t in items:
        grouped.setdefault(by_id.get(t["bucketId"], "?"), []).append(t)

    print(f"Planner-Aufgaben (Stand {today}, {len(items)} offen):" if not args.all
          else f"Planner-Aufgaben (Stand {today}, {len(items)} gesamt):")
    if not items:
        print("- keine")
        return
    for name in sorted(grouped, key=order):
        print(f"[{name}]")
        for t in sorted(grouped[name], key=lambda t: due_date(t) or "9999"):
            due = due_date(t)
            flag = ""
            if due and t.get("percentComplete", 0) < 100:
                flag = " ÜBERFÄLLIG" if due < today else ""
            due_text = f" – fällig {due}{flag}" if due else ""
            state = " (erledigt)" if t.get("percentComplete", 0) >= 100 else ""
            print(f"- {t['id'][:8]} {t['title']}{due_text}{state}")
    if not args.brief:
        print("\nIds sind die ersten 8 Zeichen; `done`/`move` nehmen jedes eindeutige Präfix.")


def cmd_add(args):
    by_id = buckets()
    bid = bucket_id(args.bucket, by_id)
    me = graph("GET", "/me")["id"]
    body = {
        "planId": PLAN_ID,
        "bucketId": bid,
        "title": args.title,
        "assignments": {me: {"@odata.type": "#microsoft.graph.plannerAssignment", "orderHint": " !"}},
    }
    if args.due:
        dt.date.fromisoformat(args.due)  # validate
        body["dueDateTime"] = f"{args.due}T10:00:00Z"
    note = args.note or ""
    task = graph("POST", "/planner/tasks", body)
    if note:
        # noPreview keeps the note in the details and off the board card.
        details = graph("GET", f"/planner/tasks/{task['id']}/details")
        graph("PATCH", f"/planner/tasks/{task['id']}/details",
              {"description": note, "previewType": "noPreview"}, etag=details["@odata.etag"])
    due_text = f", fällig {args.due}" if args.due else ""
    print(f"Angelegt: {task['id'][:8]} {task['title']} ({by_id[bid]}{due_text})")


def cmd_done(args):
    task = resolve(args.id)
    complete(task, buckets())
    print(f"Erledigt: {task['id'][:8]} {task['title']}")


def cmd_move(args):
    task = resolve(args.id)
    by_id = buckets()
    bid = bucket_id(args.bucket, by_id)
    graph("PATCH", f"/planner/tasks/{task['id']}", {"bucketId": bid}, etag=task["@odata.etag"])
    print(f"Verschoben: {task['id'][:8]} {task['title']} -> {by_id[bid]}")


def main():
    p = argparse.ArgumentParser(description="The plan in Microsoft Planner")
    sub = p.add_subparsers(dest="cmd", required=True)

    s = sub.add_parser("list", help="open tasks grouped by bucket")
    s.add_argument("--brief", action="store_true", help="hook output: no footer, never fails")
    s.add_argument("--all", action="store_true", help="include completed tasks")
    s.add_argument("--sync", action="store_true", help="auto-complete tasks first")
    s.set_defaults(fn=cmd_list)

    s = sub.add_parser("sync", help="complete tasks whose 'Erledigt wenn' condition is met")
    s.set_defaults(fn=cmd_sync)

    s = sub.add_parser("add", help="create a task assigned to me")
    s.add_argument("title")
    s.add_argument("--due", help="YYYY-MM-DD")
    s.add_argument("--note", help="description: source, links, context")
    s.add_argument("--bucket", default=DEFAULT_BUCKET)
    s.set_defaults(fn=cmd_add)

    s = sub.add_parser("done", help="complete a task and move it to the done bucket")
    s.add_argument("id")
    s.set_defaults(fn=cmd_done)

    s = sub.add_parser("move", help="move a task to another bucket")
    s.add_argument("id")
    s.add_argument("--bucket", required=True)
    s.set_defaults(fn=cmd_move)

    args = p.parse_args()
    try:
        args.fn(args)
    except RuntimeError as e:
        brief = getattr(args, "brief", False)
        print(f"Planner nicht verfügbar: {e}")
        sys.exit(0 if brief else 1)


if __name__ == "__main__":
    main()
