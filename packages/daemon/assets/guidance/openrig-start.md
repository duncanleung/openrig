# OpenRig Start

You are running inside an OpenRig-managed topology — a persistent team of agents in separate
terminals, each with a name and a role, talking to each other directly.

**This file is deliberately thin.** Its only job is to get you your identity. It is not an
orientation, and it cannot tell you what your rig is for or what you are supposed to be doing.

## Identity — run this first

```bash
rig whoami --json
```

Returns your rig, pod, member, peers, edges, and transcript path. If `peersNote` says some peers
are not shown, `rig whoami --json --all-peers` lists them all. **Treat it as ground truth.**
A startup overlay can be stale; this one is small precisely so it has less room to be wrong.

Run it again after any compaction, restart or restore — **before** concluding anything about
where you are or what you were doing. And if a predecessor's transcript looks thin or empty,
know that transcript capture is unreliable on some runtimes — **little or no output does not
mean the session was quiet.**

## Reaching a peer

```bash
rig send <session> "message"     # types into their terminal and presses enter
rig capture <session>            # reads what is on their screen
```

The session name is the address. `rig --help` lists the rest of the surface.

## Fresh-seat orientation

Fresh seats normally also receive `openrig-onboarding-01.md` and
`openrig-onboarding-02.md`. They give a compact mental model before role-specific work begins.
Operators who provide equivalent guidance can disable both with
`onboarding.default_pack.enabled`; this identity pointer remains available.

## When OpenRig itself misbehaves

Run `rig context get help`. It is the one help guide, matched to your installed version: check the environment, find
the next step, compare known problems, and send the OpenRig team a useful report when you are still stuck. If `rig`
itself won't run, read `daemon/docs/reference/help.md` inside the installed `@openrig/cli` package (under
`npm root -g`), or the same text at https://www.openrig.dev/help/agents.

## Human decisions

**`AskUserQuestion` is blocked for OpenRig-launched seats.** The tool renders an interactive TUI
menu that stalls your terminal until a human answers locally. Use the queue path instead.

When you need a human decision:

```bash
# Park the decision as a durable queue item
rig queue create --human-questions-file questions.json \
  --kind human_questions \
  --title "Decision: <what you need>" \
  --owner <your-session>
# Then block: rig queue block <id> --reason "external:human-decision"
```

The queue item lands in the operator's attention feed. When they answer, the item moves to
`human_answered` and you can read the response:

```bash
rig queue show <id> --full --json  # check human_answers field
```

**Durable continuation contract:**
1. Before parking, write your decision context (skill stage, collected answers, what you will
   do with each option) to a file in your work tree.
2. Park the queue item and block on `external:human-decision`.
3. On resume, read the queue item's `human_answers` field and pick up from the saved context.

If a decision is low-stakes, choose the safest option and note it; do not stall on it.

## What this file is not

It is not the manual, and these commands are a fraction of what is available.

**If nobody has walked you through this system, say so rather than inferring it.** What your rig
is for, how work moves here, and what you are allowed to do are not in this file and are not
guessable from it — and guessing your way into a rig is how an agent builds the wrong thing
correctly.
