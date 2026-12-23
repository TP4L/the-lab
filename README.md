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

## Coach Studio

`public/coach-studio/` is the coaching app, served at `/coach-studio/`. No build
step, works offline, saves on the device.

| Tab | What it does |
|---|---|
| Playbook | Every drill, pattern, phase and call; tap a cell to see what goes there; left-handed mirror |
| Fix it | Say what you heard, get one change to test, send the player a picture |
| Board | Draw a play on the court, step it, play it back |
| Freeze | Stop a clip on a frame, mark it up, lay the 15-cell grid on the court, compare two |
| Calls | Numbered call sheet, wristband inserts, tap-to-call with a success count |
| Cards | Cue card decks to print or flip through |
| Studio | Guides, one-pagers and posters |
| Sessions | Practice plan with a court clock |

**This repository is public, so the drills and photos are not in it.** They live in
a content pack in `public/coach-studio/content/`, which git ignores. Build it from
the LAB App Package, then load it once in the app (Home, "Load my content pack"):

    python3 tools/build_coach_pack.py path/to/LAB_App_Package
    python3 tools/add_fixit.py path/to/framework_files   # adds the Fix it situations

Check it with `node tests/coach-studio.cjs` (needs Playwright and ffmpeg).

## Layout

| Path | What's in it |
|---|---|
| `.claude/skills/lab-coach/SKILL.md` | The coach: equation, pipeline, output contract |
| `.claude/skills/lab-coach/reference/pipeline.md` | Each stage in depth |
| `.claude/skills/lab-coach/reference/outer-layers.md` | The nine lenses, incl. Error Classification table |
| `.claude/skills/lab-coach/reference/vocabulary.md` | When each call is legal — state, Need rung, layer |
| `.claude/skills/lab-coach/reference/examples.md` | Four worked situations, pipeline trace + output |
| `public/coach-studio/` | Coach Studio app |
| `tools/build_coach_pack.py` | Turns the LAB App Package into a content pack |
| `tools/add_fixit.py` | Adds the Fix it situations to that pack |

## A note on the vocabulary file

`vocabulary.md` records **when each call is legal** — which Read, State, and Need
rung it belongs to. Where a note reads as a mechanical gloss of the call itself,
it's an inference from the framework's structure, not doctrine. Correct those in
place; the calls and the situations they fit are the durable part.
