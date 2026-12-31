# Running a big team (`large`, `mega`)

A big team is not a small team with more people. It works only when the work is many **independent pieces**. If you cannot list at least 8 pieces that share no files, stay at `team`.

## What big teams are good for

| Good | Bad |
| --- | --- |
| 20 levels, 30 items, 12 enemies, each in its own file | One bug, one feel problem, one complicated system |
| Several finished features side by side after the core is stable | The core itself |
| **A bake-off**: 3 to 9 small, separate prototypes of different ideas, the user plays them and picks one | 9 half-finished games that all go on |
| Checking many things that do not depend on each other | "Make it better" |

More agents on one car do not make a better car. They make 20 cars that nobody asked for.

## Growing the team

The guard does this for you. Do not fight it.

1. **3 at once** until the skeleton is merged.
2. **Price stop.** Ask the user to open their AI provider's usage page. Work out with them: cost so far, divided by launches so far, times launches planned. Say it as a range, call it an estimate, and offer the smaller size as a real choice.
3. After that, up to **twice as many agents as parts already merged**, until the size's limit. A team that ships grows; one that does not, stays small.
4. **Check-in** every 40 launches (`large`) or 60 (`mega`). Have a new playable version ready for it.

If the user names a number ("use 50"), say once, in one line, what that means for cost and for their computer. If they still want it: `parallel --to 50 --user-said "..."`. It skips the slow growth. All other stops stay. The ceiling is 16 for `large` and 64 for `mega`; your own tool may allow fewer, and then its limit counts.

## Organising it

- **Waves.** Plan 5 to 10 tasks at a time. After each wave: merge everything, use the product, release, then plan the next wave from what you saw. Never plan 60 tasks in advance.
- **Areas.** Give each area (world, characters, screens, sound) its own folder and its own section in `SWARM.md` with its contracts. Workers read only their section.
- **A pattern first.** Build one level, one enemy, one item completely and have it reviewed. The other 19 copy that pattern. Mistakes in a pattern are cheap; mistakes in 20 copies are not.
- **Exact counts.** "3 cars in this garage", never "some cars". Generated content gets a number, a size and a style reference.
- **Merge as you go.** Merge one part at a time, the moment it passes. If five or more finished parts are waiting, start no builders until they are in.
- **Protect your own memory.** Ask workers for reports of at most 4 lines. Keep facts in `SWARM.md` and the ledger (`status`), not in your head. Do not read code that a reviewer has already read.
- **Reuse nothing by habit.** Close an agent when it returns. An idle one can still cost money.

## Set aside, not stuck

In a big team, exit code **4** means: this one task is frozen, the rest may go on. Tell the user at the next natural moment, together with other parked tasks, and use `approve --task T4 ...` with their answer. At 3 parked tasks (`large`) or 5 (`mega`) everything stops, because something common is probably wrong: a contract, the pattern or the check. Look for that before you ask.

## The user's computer

Every local agent, editor and check uses memory, and every task is a full copy of the project.

- The guard refuses new agents when memory, processor or disk run short. Wait. Never close the user's programs to make room.
- **One open editor, one pair of hands.** Roblox Studio, Unreal, Unity, Blender and similar programs can be driven by only one agent at a time. That agent alone owns the scene. All others prepare things as files: scripts, data, sounds, models.
- Projects with huge files (Unreal, video, 3D): keep the number of worktrees low, often 3 or fewer, even in a big team. Ask before turning on large-file storage that costs money.
- Before a heavy step, make a release, so a crash costs nothing.
