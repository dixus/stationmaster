"""Opens one finished Planner task again, in a named column: wieder.py <path of planner.py> <task id> <column>"""
import importlib.util
import sys

spec = importlib.util.spec_from_file_location("planner", sys.argv[1])
planner = importlib.util.module_from_spec(spec)
spec.loader.exec_module(planner)
task = planner.resolve(sys.argv[2])
column = planner.bucket_id(sys.argv[3], planner.buckets())
planner.graph("PATCH", f"/planner/tasks/{task['id']}", {"percentComplete": 0, "bucketId": column}, etag=task["@odata.etag"])
