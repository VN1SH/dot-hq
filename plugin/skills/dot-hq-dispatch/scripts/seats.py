"""Read an anonymous point-in-time capacity snapshot. No side effects."""
import json
import sys

SLOTS = {"dots" + str(i) for i in range(1, 7)}

def check(data):
    if not isinstance(data, dict) or data.get("known") is not True:
        return "unknown"
    if any(type(data.get(k)) is not int or data[k] < 0
           for k in ("limit", "free", "legacy")):
        return "unknown"
    held, new = data.get("held"), data.get("request")
    for slots in (held, new):
        if (not isinstance(slots, list) or
            any(not isinstance(s, str) or s not in SLOTS for s in slots)
            or len(set(slots)) != len(slots)):
            return "invalid"
    if not new or set(new).intersection(held):
        return "conflict"
    if "dots1" not in held and new != ["dots1"]:
        return "supervisor-first"
    purpose = data.get("purpose", "general")
    if purpose not in ("general", "improvement"):
        return "invalid"
    if "dots6" in new or purpose == "improvement":
        if new != ["dots6"] or purpose != "improvement" or "dots1" not in held:
            return "reserved"
    used = len(held) + data["legacy"]
    if len(new) > min(data["free"], min(6, data["limit"]) - used):
        return "queue"
    return "within-limit"

if __name__ == "__main__":
    try:
        result = check(json.load(sys.stdin))
    except (ValueError, TypeError, RecursionError):
        result = "invalid"
    print(result)
    sys.exit(0 if result == "within-limit" else 1)
