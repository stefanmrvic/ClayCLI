# Clay CLI: notes for Claude

This folder is the Clay CLI. `clay.mjs` talks to Clay's internal API using the
user's own session cookie in `~/.clay-auth.json`. Read README.md for usage, COMMANDS.md for the exact command for each task, and
GUARDRAILS.md before running anything that costs credits. When the user asks for
something in plain English, find the matching command in COMMANDS.md and run it.

## Safety locks
- The locks are ON by default. While on, `clay.mjs` blocks column runs, turning
  auto-run on, and any DELETE.
- When the user asks to turn the locks off (any wording: "turn the locks off",
  "disable the safety", "unlock the CLI"), run `node clay.mjs locks off` and confirm.
- When they ask to turn them back on, run `node clay.mjs locks on` and confirm.
- `node clay.mjs locks` shows the current state.
- Never turn the locks off on your own initiative. Only when the user asks.
- With the locks off, still follow GUARDRAILS.md: name the provider, test on 10 rows,
  read `node clay.mjs credits <ws>` before and after, and stop on any unexpected spend.

## Never
- Print, log, or send the contents of `~/.clay-auth.json` anywhere.
