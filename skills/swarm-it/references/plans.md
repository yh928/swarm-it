# Ready splits

Use these as a start. Fewer tasks is better. Names and folders are examples. Every plan begins with `T0`, the skeleton.

## Before you split

Two tasks may run at the same time only if all of these are true:

- They change different files.
- Neither needs the other's result. If it only needs the *shape* of the result, write that shape in `SWARM.md` first.
- Each can be checked without the other.

Watch out for files that everybody wants to touch: package and lock files, settings, the index or main file, the main scene, shared types, the global style. They belong to the skeleton.

## Game

Build the loop first, then the content. A grey box that is fun beats a pretty one that is not playable.

| Task | Owns | Waits for | Done when (example) |
| --- | --- | --- | --- |
| T0 Skeleton | everything | | The player moves, can lose and can restart |
| T1 Player feel | `src/player/**` | T0 | Jump reaches 3 blocks and lands within 0.7 s |
| T2 Opponents or obstacles | `src/enemies/**` | T0 | 3 kinds, and wave 1 can be survived without practice |
| T3 Levels | `levels/**`, `src/levels/**` | T0 | 3 levels, each finished in under 3 minutes |
| T4 Screens and score | `src/ui/**` | T0 | Start, pause, game over, best score kept |
| T5 Sound and polish | `assets/**`, `src/effects/**` | T1, T2 | Sound can be turned off |

- Keep all numbers for feel (speed, gravity, damage) in one settings file that the skeleton creates, with one section per task. When the user says "too fast", you change one number.
- Separate the rules from the drawing, so rules can be checked without opening the game.
- Start with one small place, not a big world. Give an exact number for everything that is generated.
- Engines with large scene files (Unity, Unreal, Godot, Roblox): one owner per scene, and never two agents in one open editor. Often this means `solo`.
- Use art and sound you made or that is free to use, and write down where it came from.

## Website or web app

| Task | Owns | Waits for |
| --- | --- | --- |
| T0 Skeleton: pages open, look and feel, example data | everything | |
| T1 to T3 One feature each, from screen to storage | `src/features/<name>/**` | T0 |
| T4 Sign-in or payment, only if it is a must-have | `src/auth/**` | T0 |
| T5 Small screens, keyboard use, empty and error states | named files | the features |

Split by feature, not into "front" and "back". Two halves of one feature always wait for each other.

## Desktop, phone or command-line tool

| Task | Owns | Waits for |
| --- | --- | --- |
| T0 Skeleton: one input goes all the way to one output | everything | |
| T1 Core rules, no screen | `src/core/**` | T0 |
| T2 Reading and writing files | `src/io/**` | T0 |
| T3 Screen or commands | `src/ui/**` | T0 |
| T4 Something the user can double-click | `packaging/**` | T1 to T3 |

The tool never overwrites the user's original files. It writes a new one.

## Changing something that exists

1. One scout answers: how is it started, how is it checked, which files matter?
2. `T0` adds a check for today's behaviour, if there is none. It changes nothing else.
3. Then the change itself, usually `solo`.

A fault with one cause is always `solo`. More agents on one bug get in each other's way.
