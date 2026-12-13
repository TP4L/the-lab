#!/usr/bin/env python3
"""Check every link in the Command Center inventory and write a dated report.

    python3 tools/check_links.py /path/to/TP-Compact > link-report.md

Run this from a normal internet connection. It reads the Command Center
passage from the export's index/records.js, requests each link once, and
prints a Markdown table to stdout. Nothing is sent except the request to each
link itself.

The report contains your private inventory of links. This repository is
public, so keep the report out of it unless you mean to publish it.

Each link gets one evidence-based status, following the Command Center
maintenance rules (mark verified, broken or redirected only with evidence, and
record the last-checked date):

  verified      answered 200 at the same address
  redirected    answered 200 at a different address (shown)
  sign-in       answered 401 or 403, or is a ChatGPT library link, so a
                signed-in browser is needed to confirm it
  broken        answered 404, 410 or a server error, or the name did not resolve
  unreachable   no answer from this network (timeout or blocked): not evidence
                that the link is broken
"""
import concurrent.futures
import datetime
import json
import re
import socket
import sys
import urllib.error
import urllib.request
from pathlib import Path

COMMAND_CENTER = "sources/Command-Center.md"
LINK = re.compile(r"\[([^\]]+)\]\((https?://[^)\s]+)\)")
SIGN_IN_HOSTS = ("chatgpt.com",)


def load_links(export: Path):
    text = (export / "index" / "records.js").read_text(encoding="utf-8")
    records = json.loads(text.split("=", 1)[1].strip().removesuffix(";"))
    body = "\n".join(r["text"] for r in records if r["path"] == COMMAND_CENTER)
    section, rows = "", []
    for line in body.split("\n"):
        if line.startswith("## "):
            section = line[3:].strip()
        for name, url in LINK.findall(line):
            rows.append((section, name, url))
    return rows


def check(row):
    section, name, url = row
    host = re.sub(r"https?://([^/]+).*", r"\1", url)
    if host in SIGN_IN_HOSTS:
        return (*row, "sign-in", "needs a signed-in browser; not requested")
    req = urllib.request.Request(url, headers={"User-Agent": "link-checker"})
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            final = resp.geturl()
            if final.rstrip("/") != url.rstrip("/"):
                return (*row, "redirected", f"{resp.status} at {final}")
            return (*row, "verified", str(resp.status))
    except urllib.error.HTTPError as e:
        if e.code in (401, 403):
            return (*row, "sign-in", str(e.code))
        if e.code in (404, 410) or e.code >= 500:
            return (*row, "broken", str(e.code))
        return (*row, "unreachable", f"HTTP {e.code}")
    except urllib.error.URLError as e:
        if isinstance(e.reason, socket.gaierror):
            return (*row, "broken", "name did not resolve")
        return (*row, "unreachable", str(e.reason)[:80])
    except Exception as e:  # timeouts, TLS errors, resets
        return (*row, "unreachable", type(e).__name__)


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    rows = load_links(Path(sys.argv[1]))
    with concurrent.futures.ThreadPoolExecutor(8) as pool:
        results = list(pool.map(check, rows))
    counts = {}
    for r in results:
        counts[r[3]] = counts.get(r[3], 0) + 1
    today = datetime.date.today().isoformat()
    print(f"# Command Center link check\n\nLast checked: {today}. Source: {COMMAND_CENTER}.\n")
    print(", ".join(f"{n} {k}" for k, n in sorted(counts.items())) + f" of {len(results)} links.\n")
    if counts.get("unreachable") == len(results) - counts.get("sign-in", 0):
        print("Every requested link was unreachable. That points at this network, not at the links.\n")
    print("| Section | Name | Status | Evidence | Link |\n|---|---|---|---|---|")
    for section, name, url, status, note in results:
        print(f"| {section} | {name} | {status} | {note} | {url} |")


if __name__ == "__main__":
    main()
