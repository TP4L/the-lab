# Command Center link check

**Status on 2026-12-13: not verified.** The Command Center inventory holds 83
links across 27 hosts. None could be checked from the cloud session that built
this repository, because its network allows only a short list of hosts and
refused every one of these. That is a limit of the session, not evidence about
any link. The inventory's own note still stands: "URLs not yet independently
checked."

## What is in the inventory

| Kind of link | Links | Can a script check it? |
|---|---|---|
| ChatGPT library files and pages | 36 | No. They need a signed-in browser. |
| ChatGPT Sites (15 separate sites) | 20 | Partly. Private sites answer with a sign-in page. |
| Own domains (trainwiththelab.com, transcendingperformance.net and others) | 18 | Yes |
| Render apps | 8 | Yes |
| Netlify, Substack and two external sites | 5 | Yes |

By section: 19 builds without confirmed public URLs, 15 resources and
operations, 11 movement and training products, 9 events and competitions, 8
athlete and coaching, 7 core platforms, 7 Field Notes and padel, 6 business and
pricing, and one in the change log. (The two tables count the same 83 links
differently and need not match row for row.)

The links themselves are not listed here. This repository is public and the
inventory is a private working document.

## How to run the check yourself

From any ordinary internet connection, with the unzipped compact edition:

```
python3 tools/check_links.py /path/to/TP-Compact > link-report.md
```

It requests each link once and writes a dated table with one status per link:
verified, redirected (with the new address), sign-in, broken or unreachable.
That matches the Command Center maintenance rules: mark a link verified, broken
or redirected only with evidence, and record the last-checked date. Keep the
report out of this repository unless you mean to publish it.

The 36 ChatGPT library links have to be opened by hand while signed in.
