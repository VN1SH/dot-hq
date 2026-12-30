"""Read an anonymous point-in-time capacity snapshot. No side effects."""
import json
import sys
import re

def slot_valid(s):
    return isinstance(s, str) and re.fullmatch(r"dots[1-9][0-9]{0,23}", s) is not None

def capacity(data):
    # Only pass overrides from the owner's verified instruction for this task.
    # This offline check cannot authenticate the source of a policy.
    if "policy" not in data:
        return 6
    policy = data["policy"]
    if (not isinstance(policy, dict) or set(policy) != {"approved", "cap"}
            or policy["approved"] is not True):
        return None
    cap = policy["cap"]
    if cap == "host":
        return max(6, data["limit"])
    if type(cap) is int and cap >= 6:
        return cap
    return None


def check(data):
    if not isinstance(data, dict) or data.get("known") is not True:
        return "unknown"
    if any(type(data.get(k)) is not int or data[k] < 0
           for k in ("limit", "free", "legacy")):
        return "unknown"
    held, new = data.get("held"), data.get("request")
    for slots in (held, new):
        if (not isinstance(slots, list) or
            any(not slot_valid(s) for s in slots)
            or len(set(slots)) != len(slots)):
            return "invalid"
    cap = capacity(data)
    if cap is None:
        return "invalid-policy"
    if any(int(s[4:]) > cap for s in new):
        return "outside-policy"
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
    if len(new) > min(data["free"], min(cap, data["limit"]) - used):
        return "queue"
    return "within-limit"

if __name__ == "__main__":
    try:
        result = check(json.load(sys.stdin))
    except (ValueError, TypeError, RecursionError):
        result = "invalid"
    print(result)
    sys.exit(0 if result == "within-limit" else 1)
