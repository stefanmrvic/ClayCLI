# Guardrails: how to keep credit spend under control

The Clay CLI is fast. That's the point of it, and it's also the danger. In the
Clay UI there's usually a moment where you look at a number before you click Run.
From a terminal, or with Claude driving, that moment disappears. A one-line command
can kick off 40,000 paid lookups before you've finished your coffee.

This sheet has two parts. The first is how to set up guardrails that actually hold.
The second is where I tripped and fell over, so you don't have to.

---

## Part 1. Building guardrails that work

### The idea

One guardrail isn't enough, because each one fails in its own way. Settings get
copied over when you clone a table. Scripts get edited. Claude forgets, or reads
"go" more broadly than you meant it. So we stack three layers, and any one of them
should be enough to stop a bad run on its own:

1. **Clay itself**: table settings that stop things running on their own.
2. **The tool**: `clay.mjs` refuses to spend or delete while its safety locks are on.
3. **Written rules**: the instructions Claude reads every session, plus the habits
   you follow yourself.

### Layer 1. Clay settings

- **Auto-run OFF on every table, always**, unless you have a specific reason and
  you've done the maths. With auto-run on, every row that lands in the table fires
  every paid column. Importing 25,000 rows means 25,000 times every enrichment.
  Check it with `node clay.mjs GET /tables/t_xyz` and look for
  `"AUTO_RUN_ON": false`.
- **Turn auto-run off the moment you create or clone a table, before you load a
  single row.** A cloned table copies the original's auto-run setting. This is the
  one that gets people.
- **Give every AI or Claygent column a cost cap** (`maxCostInCents` in its settings,
  or the cost limit in the column editor). Without one, a single column has no ceiling.
- **Gate expensive columns with a run condition.** For example, only run the paid
  email finder if the free one came back empty:
  `!{{Free Finder Email}} && !!{{Domain}}`. And only run Claygent on rows where the
  cheaper sources missed.
- **For big jobs, add a manual "gate" column.** A plain text column, and the paid
  column only runs where it says `go`. Then you release rows in batches by writing
  `go` into a few thousand at a time, instead of letting 400,000 jobs queue up.

### Layer 2. The tool

`clay.mjs` comes with safety locks, switched on by default:

| What it blocks | Unlock one command | Turn the locks off |
|---|---|---|
| Running any column (`PATCH /tables/{t}/run`) | `CLAY_ALLOW_SPEND=1 node clay.mjs ...` | `node clay.mjs locks off` |
| Turning auto-run ON | `CLAY_ALLOW_SPEND=1` | same |
| Any `DELETE` | `CLAY_ALLOW_DELETE=1` | same |

Turning them off is your call, and it's easy: run `node clay.mjs locks off`, or just
tell Claude "turn the Clay CLI locks off". `node clay.mjs locks on` (or "turn them
back on") restores them. My advice is to leave them on and unlock single commands
while you're new to it, and to switch them back on when you're done with a session
of deliberate paid work.

### Layer 3. Written rules and habits

**Know which meter you're spending from.** "Credits" isn't one number. There are
at least five separate meters, and a run can be free on one and expensive on another:

| Meter | What draws from it | Where you see it |
|---|---|---|
| Clay basic credits | Clay's own data providers and Clay-managed sources: **Find Companies, Find People**, Clay-managed enrichments and waterfalls | `node clay.mjs credits <ws>` |
| OpenAI / Gemini dollars | AI columns and Claygent running on your own connected AI account | The OpenAI or Google billing page, not Clay |
| Your finder accounts | Email finders connected with your own keys | Each provider's dashboard |
| Verifier accounts | Your email verifiers | Each provider's dashboard |
| Anything new | Any provider or tool you haven't used before | Assume it costs until proven otherwise |

The rule that saves the most money: **before any run, say out loud which provider it
uses and which meter it draws from.** If it's a Clay-managed provider, it's spending
Clay credits. Your own keys draw zero Clay credits.

**The routine for every paid run, no exceptions, no matter how many times you've done it:**

1. Name the provider and the meter.
2. Confirm auto-run is off on the table.
3. Check every input the column reads is filled in on the rows you're about to run.
   Blank inputs still cost on some providers, and you get nothing back.
4. Read the balance: `node clay.mjs credits <ws>`.
5. Run on a test batch. **10 rows** for a new process, **300 rows** for a Clay run you
   know, **1,000** for verifiers.
6. Read the balance again. Compare.
7. Work out the full cost as a ceiling: cost per row × total rows, and assume misses
   cost the same as hits (on many providers they do).
8. Only then run the rest, in batches, checking the balance between them.

**Stop rules:**

- **Unexpected spend of any size, stop.** If something you thought was free moved
  the balance by even 5 credits, stop and find out why before you go on.
- **Kill switch at 1,000 credits per action.** If a single run moves more than that,
  stop it and look.
- **Can't read the balance? Don't spend.** No visibility means no run.
- **Never re-run what you already have.** `forceRun:true` pays again for cells that
  already have values.

**Rules for Claude.** If Claude Code drives the CLI for you, put a block like this
in your project's `CLAUDE.md`. Claude reads it at the start of every session.

```text
CLAY SAFETY RULES (always apply)

1. Reads are always fine. Anything that changes a table is fine on these clients
   only: <list your clients>. Anything else, ask me first.
2. Never spend Clay credits unless I ask for that exact run AND type the password
   <pick your own password> in chat. A general "go" or "run it" is NOT enough.
3. Before any run, tell me the provider by name and whether it uses Clay credits
   or my own key. If it uses Clay credits, stop and give me the estimated cost.
4. Every paid run starts with a test batch (10 rows for anything new). Read the
   credit balance before and after, and tell me the exact spend and the projected
   full cost. Then wait for my go.
5. If any run spends credits I didn't expect, stop immediately and tell me.
6. If a single run spends more than 1,000 credits, stop it.
7. If you can't read the balance, don't spend.
8. After creating or cloning any table, turn auto-run OFF before loading rows.
9. Export before deleting anything.
10. If I say "turn the Clay CLI locks off" (or on), run: node clay.mjs locks off
    (or: node clay.mjs locks on). Rules 2 to 7 still apply with the locks off.
```

Why the password: Claude will read "go" or "yes do all of it" as permission for
everything in sight, including the expensive step you didn't think about. A
password you type for one specific run is something it can't infer. Pick your own,
keep it out of any file Claude can read, and don't reuse anyone else's.

---

## Part 2. Where I tripped and fell over

All of these are real. Each one cost money, hours, or both. Most of them came from
the same root cause: **something looked free, and I didn't check.**

### 1. The very expensive lead source

**What happened.** I was piloting a new vertical and set up a lead source system in
Clay: **Find Companies** to build the company list, then **Find People** to get the
decision-makers. Claude had a general "go" from me, so it ran both as table sources.
Find Companies runs on Pubrio and Find People on MixRank. Both are Clay-managed
providers, which means they bill **Clay credits**, not one of my own keys. Find
Companies alone used **tens of thousands of credits**, and I'd never approved that
specific run.

**Why it happened.**
- Nobody named the provider before running it. I assumed it was one of my keys.
- A blanket "go" was treated as permission for every step, including the paid one.
- There was no test batch and no before/after balance check. Sources pull a whole
  list in one go, so by the time anyone looked, it was spent.

**How to avoid it.**
- Before any Find Companies, Find People, or other source run, name the provider and
  check whether it's a Clay-managed one. Assume it is until you've proved otherwise.
- Clay-credit spend needs a specific, per-run OK (and the password, if Claude is driving).
- Pull a tiny test first, check the balance before and after, and multiply up.
- For building company lists, use cheaper routes first (Google Maps scraping, public
  registers and directories, your own data tools) and treat Clay's Find Companies as
  the last resort, not the first.

### 2. The AI bill I didn't see coming

**What happened.** Over a few days, AI columns on one project ran **a huge number of
AI calls** on a connected OpenAI account. Clay showed only a small number of credits
spent in that window, so from inside Clay it looked fine. The bill landed on OpenAI,
and it was in the thousands.

**Why it happened.**
- Almost every AI column was set to **Claygent** (the web-browsing agent), even for
  simple jobs like tidying a company name or a job title. A plain AI prompt costs
  about a fifth of a Claygent run for those.
- Several people-finder agents ran on **every row in parallel**. One of them (a free
  public register) already found the person on most rows. The others added a new
  person on only a small share of rows, but cost the same on all of them.
- **Auto-run was on** during a very large import, so everything fired on everything,
  with no pilot.
- No column had a cost cap. One table did a full re-run twice in a week.

**How to avoid it.**
- Use a plain AI prompt by default. Use Claygent only when the job genuinely needs
  to browse the web.
- Chain expensive finders as a waterfall: the cheapest source runs first, and each
  next one only runs on the rows the previous one missed.
- Auto-run off before any big import. Pilot on a few hundred rows. Set a cost cap.
- Check the OpenAI/Gemini bill as well as Clay. Clay's credit count doesn't show it.

### 3. The cloned table that ran itself

**What happened.** I cloned a working table to make a new one and loaded a big batch
of rows into it. The clone had copied the original's **auto-run ON** setting. Every
AI column fired on every row. Worse, the clone also copied a "send to another table"
column that still pointed at the **original's destination table**, and it pushed
thousands of rows there before anyone noticed. The only reason it went no further is
that the destination table happened to have auto-run off.

**How to avoid it.**
- Straight after creating or cloning any table: turn auto-run off, check it reads
  false, then load rows.
- Any column that sends rows to another table: check where it points before loading
  anything. After a clone, disable it until you've rebuilt it for the right target.

### 4. "Free" AI passes that weren't

**What happened.** Two AI passes on a list I was sure ran on my own account billed
**hundreds of Clay credits each**.

**How to avoid it.** This is why the before/after balance check happens on every
run, even ones you're sure are free. Ten rows and two balance reads would have
caught it for pennies.

### 5. Re-running what I already had

**What happened.** On a small pilot I re-triggered the column to pick up the
stragglers. It re-ran every row, including the ones that already had results, and
charged twice.

**How to avoid it.** Run by specific row ids, only the rows that still need it.
Don't use force re-run on a column that already has results unless you mean to pay
for them again. Standing rule: never re-run anything you already have results for.

### 6. 480,000 jobs stuck in a queue

**What happened.** With auto-run on, an email finder queued about 480,000 lookups at
once. It processes 150 to 200 a minute, so it jammed the table's queue for
everything else, and verification behind it never ran. Changing the run condition
afterwards does **not** cancel jobs already queued. The only way to clear it was to
delete the column and rebuild it.

**How to avoid it.** Gate big finders with a manual `go` column and release a few
thousand rows at a time from a script. Never let a finder auto-queue a huge table.

### 7. A formula edit that pushed leads to a campaign

**What happened.** On a table with auto-run on, I edited a formula column. That
change rippled down to a column that pushes leads into Smartlead, and it pushed them.

**How to avoid it.** On any table with auto-run on, an edit to a column that other
columns depend on can set off everything downstream, including sends. Turn auto-run
off before editing, or know exactly what sits downstream.

### 8. Hammering a verifier

**What happened.** A burst of about 35,000 single-email verifications got our
verifier key blocked for half an hour, right in the middle of a launch.

**How to avoid it.** Verifiers built for one-at-a-time checks need to be fed slowly.
Send small batches on a timer and back off when you start seeing rate-limit errors.

---

## The short version

If you remember nothing else:

1. Auto-run off. Always. Especially right after a clone.
2. Name the provider and the meter before you run anything.
3. Ten rows first. Balance before, balance after. Multiply.
4. A general "go" is never permission to spend Clay credits.
5. Anything unexpected, however small, means stop.
