# THE LAB · Pickleball Basketball

Courtside scoring, captain lineups and a live scoreboard for the five-game format.
Rules: [docs/RULEBOOK.md](docs/RULEBOOK.md).

## Try it now

Open `dist/the-lab-match.html` in a browser. No server or sign-in. The match is saved
in that browser only, so it also works as the courtside fallback if the network drops
(it does not sync back to the server).

## Run the shared version

```sh
npm install
cp .env.example .env    # set OWNER_SETUP_SECRET
node --env-file=.env src/server.mjs
```

Production: apply `render.yaml`, then read the generated `OWNER_SETUP_SECRET` from the
service's environment page. That is the host code. Without `DATABASE_URL` the match is
kept in memory, which the server refuses in production.

## Match day

1. **Setup**: name the event, create the Blue captain, Red captain and co-host links.
2. **Lineups**: each captain enters ratings, picks pairs (or shuffles) and locks.
3. **Game plan**: in Setup, set each game's court, who serves first and who chooses
   the side (or alternate them from game 1 in one tap). Game and match times are recorded
   automatically; there is no time limit.
4. **Score**: pick who serves, then tap whoever won each rally. Points, second server
   and side-outs are automatic. Keys: `B`, `R`, `U` (undo).
5. **Big screen**: on the Live tab. Turn on public viewing in Setup so a TV or
   spectators can watch without signing in.
6. **Result sheet**: appears on the Live tab at the end, with awards. Copy or print it.
7. Download a backup from Setup when the match ends.

Keep a paper score sheet as a backup.

## What the app enforces

- Two starts per player, lineups frozen at the first serve and hidden from the other
  captain until then.
- Side-out scoring, 11 win by two, +5 per game win, Showdown order and 3-point rotation.
- Taps made while the scoring device is offline stay on screen and save in order when
  the connection returns. Keep that tab open until it says Live again.
- A finished game's score can be corrected from the Score tab.
- Three tactical subs (only once a team reaches 6, at a side-out or timeout) and two
  30-second timeouts per team, with a countdown.
- Injury subs are allowed at any score and do not use up a tactical sub.
- The rating type (singles or doubles DUPR) is fixed once a lineup is locked.

## Changes from version 1

- Invite links are tied to a role, so no email addresses are needed.
- Undo removes the last scoring event on the shared match instead of restoring a
  device's old copy.
- New database tables and backup format. Version 1 data and backups do not carry over.
- DUPR ratings are still typed in by hand; nothing is submitted to DUPR.

## Develop

`npm test` (set `TEST_DATABASE_URL` to include the PostgreSQL run) and `npm run build`
after changing anything in `public/`.
