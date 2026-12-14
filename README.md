# The Lab

A decision engine for reading a situation and choosing one action — and a coach
that runs it.

## Core equation

```
Shot Possibility = Height × Time × Balance
```

A product, not a sum. Any factor at zero is a zero. Defending means collapsing
the cheapest factor; attacking means buying the one you're short of.

## Pipeline

```
Context → See → Read(H×T×B + Orientation + Certainty)
→ State(Defensive / Neutral / Offensive; Scramble = condition layer, not a 4th state)
→ Need(Survive → Recover → Stabilize → Build → Pressure → Finish)
→ Solve(Risk / Consequence / Cost / Target)
→ Predict → Organize(Move / Cover / Recover) → Reassess → Adapt
```

## Outer layers

Tempo · Initiative · Recovery Debt · Threat · Pattern Memory ·
Error Classification · Cost · Pace · Pressure

Reference lenses for explaining *why* a sound solve still failed. Not pipeline
stages — don't force them into the order.

## Vocabulary

Used exactly, never paraphrased:

Respect the X · The Triangle (speedup → counter → exit) · Own space not lines ·
Go Stay Go · Hip Pocket Over · Cover Cover Sit · Oh Slide Go

## Using the coach

The coach ships as a Claude Code skill. Describe a situation and it returns four
parts, nothing more:

```
1. Read       — H/T/B assessment
2. State + Need
3. Action     — one specific action, in the vocabulary above
4. Why        — one line
```

Invoke it with `/lab-coach`, or just describe a rep and let it trigger.

Describe something you keep seeing in practice instead, and it answers from the
decision index: the smallest useful comparison, one activity, the result that
would send you elsewhere and a later check, with the source cited.

## Platform

`supabase/` holds the database behind the Studio: the method, the coaching
record and accounts, each protected by row-level security. `docs/platform.md`
explains the layers, the roles and how to set it up. Until `public/config.js`
points at a project, the Studio keeps everything on the device.

## Coach tools

The engine reads a moment in play. The coach tools start earlier, from what you
saw in practice. They are static pages in `public/`, with no server and no
tracking.

| Page | What it does |
|---|---|
| `studio.html` | Everything below in one page, plus in-browser editing of any situation and a mentor view. Opened as a Claude artifact it also keeps a shared record, answers in conversation and takes dictation. |
| `decision-index.html` | 204 coaching situations in seven families. Each gives a first comparison, an activity, a sign to switch and a later check, cited to its source path and locator. Every entry is marked proposed. |
| `catalogue.html` | 156 games and drills, 645 library names and 71 projects, filterable by sport, type, basis and ID. |
| `session-builder.html` | Builds an editable 5, 8 and 13 minute session from a situation or a training focus. |
| `record.html` | Courtside capture, athlete timelines, later checks and a proposed-versus-observed table. Records stay in the browser, with JSON export and import. |
| `field-cards.html` | One printable page per situation: coach card on top, athlete sheet below. `field-cards.pdf` holds the common six. |
| `school.html` | Scenario practice, four pathways through the master, source search with citations and a proposed outline of coach levels. |
| `method.html` | Draft ethos, logos and pathos copy. Paste-ready text is in `docs/site-copy.md`. |

### Where the content comes from

The pages are generated from the Transcending Performance compact edition, a
private export that is not in this repository.

```
python3 tools/build_data.py /path/to/TP-Compact     # regenerate public/data and the skill reference
node tools/make_pdf.js                              # regenerate the field cards PDF
python3 tools/check_links.py /path/to/TP-Compact    # check the Command Center links
```

`tools/situations.json` is the source of truth for the decision index. The
build fails if a situation cites a passage that does not exist or names an
activity that is not in the catalogue.

This repository is public, so the build leaves out every link to an original
file, the internal pricing playbook, the Command Center inventory and the raw
drive drafts. `docs/command-center-link-check.md` explains the state of the
link check.

## Layout

| Path | What's in it |
|---|---|
| `.claude/skills/lab-coach/SKILL.md` | The coach: equation, pipeline, output contract |
| `.claude/skills/lab-coach/reference/pipeline.md` | Each stage in depth |
| `.claude/skills/lab-coach/reference/outer-layers.md` | The nine lenses, incl. Error Classification table |
| `.claude/skills/lab-coach/reference/vocabulary.md` | When each call is legal — state, Need rung, layer |
| `.claude/skills/lab-coach/reference/examples.md` | Four worked situations, pipeline trace + output |
| `.claude/skills/lab-coach/reference/situations.md` | The 204 practice situations, generated from `tools/situations.json` |
| `.claude/skills/lab-coach/reference/sources.md` | How to cite, how strong a claim is, and the limits the sources set |

## A note on the vocabulary file

`vocabulary.md` records **when each call is legal** — which Read, State, and Need
rung it belongs to. Where a note reads as a mechanical gloss of the call itself,
it's an inference from the framework's structure, not doctrine. Correct those in
place; the calls and the situations they fit are the durable part.
