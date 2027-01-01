#!/usr/bin/env python3
"""Say which captures of the measurement have arrived, and what M1 to M3 found.

    python3 report.py --dir DIR            the checklist; exits 1 while a capture is missing
    python3 report.py --dir DIR --facts    the checklist, then the findings

The findings are key names, attribute names, counts, sizes, times, versions and the values of three attributes
(`type`, `model`, `query_source`). No prompt, path, address, identifier or other attribute value is printed.
"""
import argparse
import json
import re
import sys
from datetime import datetime
from pathlib import Path

import kit

SHOWN_VALUES = ("type", "model", "query_source")
TOKEN_KEY = re.compile(r"token|cost|usage", re.I)


def lines(path):
    return [json.loads(row) for row in path.read_text(encoding="utf-8").splitlines()] if path.exists() else []


def payloads(path):
    """Each captured payload as (time, name, payload)."""
    return [(datetime.fromisoformat(row["_at"]).timestamp(), row["_hook"], json.loads(row["_raw"]))
            for row in lines(path)]


def key_paths(value, prefix=""):
    """Every key path in a payload: names only."""
    if isinstance(value, dict):
        found = set()
        for key, inner in value.items():
            found |= {prefix + key} | key_paths(inner, f"{prefix}{key}.")
        return found
    if isinstance(value, list):
        return set().union(*(key_paths(inner, prefix[:-1] + "[].") for inner in value))
    return set()


def metric_points(body):
    """(metric name, temporality, attributes, point) for each data point of an OTLP/JSON body."""
    for resource in body.get("resourceMetrics", []):
        for scope in resource.get("scopeMetrics", []):
            for metric in scope.get("metrics", []):
                for data in metric.values():
                    if isinstance(data, dict):
                        for point in data.get("dataPoints", []):
                            attributes = {a["key"]: next(iter(a["value"].values()))
                                          for a in point.get("attributes", [])}
                            yield metric["name"], data.get("aggregationTemporality"), attributes, point


def resource_attributes(body):
    return {a["key"] for r in body.get("resourceMetrics", []) for a in r.get("resource", {}).get("attributes", [])}


class Captured:
    def __init__(self, directory):
        self.status = payloads(directory / "statusline.jsonl")
        self.hooks = payloads(directory / "hooks.jsonl")
        rows = lines(directory / "otlp" / "requests.jsonl")
        self.requests = [r for r in rows if "action" in r]
        self.abandoned = {r["n"]: r["abandoned_after_s"] for r in rows if "abandoned_after_s" in r}
        self.helper_calls = lines(directory / "otlp" / "helper-calls.jsonl")
        self.bodies, self.unread = {}, []
        for r in self.requests:
            try:
                self.bodies[r["n"]] = json.loads((directory / "otlp" / f"{r['n']:04d}.body").read_bytes())
            except ValueError:
                self.unread.append(r["n"])

    def count(self, name, **wanted):
        return sum(1 for _, hook, p in self.hooks if hook == name and all(p.get(k) == v for k, v in wanted.items()))

    def dispatches(self, status):
        return [p for _, hook, p in self.hooks if hook == "PostToolUse" and p.get("tool_name") == "Agent"
                and isinstance(p.get("tool_response"), dict) and p["tool_response"].get("status") == status]

    def finished(self, status):
        """Whether a helper dispatched with this status has also stopped."""
        stopped = {p.get("agent_id") for _, hook, p in self.hooks if hook == "SubagentStop"}
        return any(p["tool_response"].get("agentId") in stopped for p in self.dispatches(status))

    def resends(self, n):
        """Later requests that carry a data point request `n` already carried."""
        def points(number):
            return {json.dumps([name, point], sort_keys=True)
                    for name, _, _, point in metric_points(self.bodies.get(number, {}))}
        mine = points(n)
        return [r["n"] for r in self.requests if r["n"] > n and mine & points(r["n"])]


def checklist(c):
    tools = [p for _, hook, p in c.hooks if hook == "PostToolUse" and p.get("tool_name") != "Agent"
             and "agent_id" not in p]
    names = {name for body in c.bodies.values() for name, *_ in metric_points(body)}
    return [
        ("status-line payloads", bool(c.status)),
        ("first prompt answered", c.count("Stop") > 0),
        ("turn with tools", bool(tools)),
        ("background helper, started and stopped", c.finished("async_launched")),
        ("foreground helper, started and stopped", c.finished("completed")),
        ("/compact", c.count("PostCompact") > 0),
        ("three /clear", c.count("SessionStart", source="clear") >= 3),
        ("resume", c.count("SessionStart", source="resume") > 0),
        ("telemetry requests, each readable as JSON", bool(c.bodies) and not c.unread),
        ("token counts in the telemetry", "claude_code.token.usage" in names),
        ("one request refused with 503", any(r["action"] == "refused" for r in c.requests)),
        ("one request held until its sender gave up", bool(c.abandoned)),
        ("a request after the held one", any(r["n"] > n for n in c.abandoned for r in c.requests)),
        ("headers helper called twice or more", len(c.helper_calls) >= 2),
    ]


def timeline(c):
    """Hook events, telemetry requests, and each status line whose figures differ from the one before it."""
    sessions, rows, last = {}, [], None
    for at, name, p in c.hooks:
        session = sessions.setdefault(p.get("session_id"), f"s{len(sessions) + 1}")
        note = p.get("source") or p.get("reason") or p.get("tool_name") or ""
        rows.append((at, f"{session} {name} {note}{' (in a helper)' if 'agent_id' in p else ''}"))
    for at, _, p in c.status:
        session = sessions.setdefault(p.get("session_id"), f"s{len(sessions) + 1}")
        window, cost, cache = (p.get(k) or {} for k in ("context_window", "cost", "prompt_cache"))
        text = (f"{session} status: in={window.get('total_input_tokens')} out={window.get('total_output_tokens')} "
                f"cost={cost.get('total_cost_usd')} api_ms={cost.get('total_api_duration_ms')} "
                f"cache_requests={cache.get('requests')} cache_write={cache.get('cache_write_tokens')}")
        if text != last:
            rows.append((at, text))
        last = text
    rows += [(r["at"], f"   telemetry request {r['n']}: {r['bytes']} bytes, {r['action']}") for r in c.requests]
    rows += [(r["at"], f"   headers helper call {i}") for i, r in enumerate(c.helper_calls, 1)]
    return sorted(rows)


def print_keys(title, found):
    names = sorted(set().union(*(key_paths(p) for p in found)))
    print(f"\n{title} ({len(found)} captured)")
    print("  keys: " + ", ".join(names))
    print("  naming a token, a cost or usage: " + (", ".join(k for k in names if TOKEN_KEY.search(k)) or "none"))


def print_telemetry(c):
    metrics, resources = {}, set()
    for body in c.bodies.values():
        resources |= resource_attributes(body)
        for name, temporality, attributes, _ in metric_points(body):
            m = metrics.setdefault(name, {"temporality": set(), "attributes": set(), "values": set()})
            m["temporality"].add(temporality)
            m["attributes"] |= set(attributes)
            m["values"] |= {f"{k}={attributes[k]}" for k in SHOWN_VALUES if k in attributes}
    print("\nM3, telemetry (aggregationTemporality 1 is delta, 2 is cumulative)")
    print("  resource attributes: " + ", ".join(sorted(resources)))
    for name, m in sorted(metrics.items()):
        print(f"  {name}: temporality {sorted(m['temporality'], key=str)}")
        print("    attributes: " + ", ".join(sorted(m["attributes"])))
        if name in ("claude_code.token.usage", "claude_code.cost.usage"):
            print("    values: " + ", ".join(sorted(m["values"])))
    print("  requests:")
    shas = {r["n"]: r["sha256"] for r in c.requests}
    for r in c.requests:
        again = [f"{n}{' (same bytes)' if shas[n] == r['sha256'] else ''}" for n in c.resends(r["n"])]
        gave_up = f", sender gave up after {c.abandoned[r['n']]} s" if r["n"] in c.abandoned else ""
        print(f"    {r['n']}: {r['action']}{gave_up}, {r['bytes']} bytes, header from helper call {r['helper_call']}, "
              f"points sent again in: {', '.join(again) or 'none'}")


def print_facts(c):
    versions = sorted({str(p.get("version")) for _, _, p in c.status})
    print(f"\nHarness version: {', '.join(versions)}")
    print_keys("M1, status line", [p for _, _, p in c.status])
    for name in ("SubagentStop", "Stop"):
        print_keys(f"M2, {name}", [p for _, hook, p in c.hooks if hook == name])
    print_keys("M2, PostToolUse of a foreground dispatch", c.dispatches("completed"))
    print_keys("M2, PostToolUse of a background dispatch", c.dispatches("async_launched"))
    print_telemetry(c)
    print("\nTimeline")
    for at, text in timeline(c):
        print(f"  {datetime.fromtimestamp(at):%H:%M:%S} {text}")


def main():
    p = argparse.ArgumentParser(description="Say what the token-usage measurement has captured.")
    p.add_argument("--dir", required=True)
    p.add_argument("--facts", action="store_true")
    a = p.parse_args()
    directory, _ = kit.read_kit(a.dir)
    captured = Captured(directory)
    items = checklist(captured)
    for label, done in items:
        print(f"{'captured' if done else 'MISSING ':8}  {label}")
    if a.facts:
        print_facts(captured)
    sys.exit(0 if all(done for _, done in items) else 1)


if __name__ == "__main__":
    main()
