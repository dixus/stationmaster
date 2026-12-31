"""Prints the note of one Planner task, or all tasks with their notes as JSON, and changes nothing: notiz.py <path of planner.py> [task id]"""
import importlib.util
import json
import sys

spec = importlib.util.spec_from_file_location("planner", sys.argv[1])
planner = importlib.util.module_from_spec(spec)
spec.loader.exec_module(planner)
if len(sys.argv) > 2:
    print(planner.graph("GET", f"/planner/tasks/{planner.resolve(sys.argv[2])['id']}/details").get("description") or "")
else:
    names = planner.buckets()
    tasks = planner.graph("GET", f"/planner/plans/{planner.PLAN_ID}/tasks?$expand=details")["value"]
    print(json.dumps([{
        "id": t["id"][:8], "title": t["title"], "due": planner.due_date(t), "bucket": names.get(t["bucketId"], "?"),
        "done": t.get("percentComplete", 0) >= 100, "made": t["createdDateTime"], "closed": t.get("completedDateTime"),
        "note": (t.get("details") or {}).get("description") or "",
    } for t in tasks]))
