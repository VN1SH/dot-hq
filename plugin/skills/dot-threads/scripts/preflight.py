"""Offline check of one batch. Read JSON from stdin; never launch or reserve.
Use anonymous task labels only. No prompts, account data or links.
{
 "intent":"create", "source":"direct-user", "active":true, "limit":2,
 "consumed":[], "busy_writes":[], "free":2,
 "approved":[{"key":"branch-a","target":"Codex","configs":["Astra/High"]}],
 "plan":[{"key":"branch-a","target":"Codex","ready":true,
          "available":["Astra/High"],"writes":["isolated-copy"]}]
}
limit: user's total cap for this batch. consumed: unique keys for accepted,
reserved, unknown or finished items. free: verified concurrent openings after
host constraints, or null if unknown (verify on host). configs: allowed
ordered exact model/effort tuples, encoded as strings. Empty list explicitly
permits platform default. available: configurations selectable at destination.
writes: anonymous shared object keys. A proposal does not prove authorization.
"""
import json
import sys


def strings(xs):
    return (isinstance(xs, list)
            and all(isinstance(x, str) and x and x == x.strip() for x in xs)
            and len(set(xs)) == len(xs))


def check(data):
    if (not isinstance(data, dict) or data.get("source") != "direct-user"
            or data.get("intent") != "create" or data.get("active") is not True):
        return "no-creation"
    limit, free = data.get("limit"), data.get("free")
    if type(limit) is not int or limit <= 0:
        return "clarify-limit"
    if free is not None and (type(free) is not int or free < 0):
        return "invalid-capacity"
    used, busy = data.get("consumed"), data.get("busy_writes")
    approvals, plan = data.get("approved"), data.get("plan")
    if not strings(used) or not strings(busy) or len(used) > limit:
        return "invalid-ledger"
    if not all(isinstance(xs, list) and xs and all(isinstance(x,dict) for x in xs)
               and strings([x.get("key") for x in xs]) for xs in (approvals,plan)):
        return "invalid-branches"
    by_key = {x["key"]: x for x in approvals}
    if not set(used).issubset(by_key):
        return "unknown-consumption"
    locked = set(busy)
    result = []
    for item in plan:
        key, target = item["key"], item.get("target")
        rule = by_key.get(key)
        if not rule or target not in ("ChatGPT","Codex") or target != rule.get("target"):
            return "out-of-scope"
        configs, offered, writes = rule.get("configs"), item.get("available"), item.get("writes")
        if not all(strings(xs) for xs in (configs,offered,writes)):
            return "invalid-config"
        choice = next((c for c in configs if c in offered), None)
        row = {"key":key, "target":target}
        if key in used:
            status = "check-existing"
        elif item.get("ready") is not True:
            status = "environment-unconfirmed"
        elif configs and choice is None:
            status = "model-unavailable"
        elif len(used) >= limit:
            status = "batch-limit"
        elif locked.intersection(writes):
            status = "serialize"
        elif free is None:
            status = "check-host"
        elif free == 0:
            status = "queue"
        else:
            status = "candidate"
            row["config"] = choice or "platform-default"
            used = used + [key]
            locked.update(writes)
            free -= 1
        row["status"] = status
        result.append(row)
    return result


if __name__ == "__main__":
    try:
        outcome = check(json.load(sys.stdin))
    except (ValueError, TypeError, RecursionError):
        outcome = "invalid-input"
    print(json.dumps(outcome, ensure_ascii=False))
    sys.exit(0 if isinstance(outcome, list)
             and all(row["status"] == "candidate" for row in outcome) else 1)
