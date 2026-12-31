# Swarm It

**English** | [한국어](README.ko.md)

Say **"Swarm It"** and a team of AI coding agents builds your game, app, website or tool. You do not need to know anything about code.

> **Unofficial fan-named project.** "Swarm It" is a catchphrase that streamer xQc (Félix Lengyel) coined and made famous while building games with AI on stream in December 2026. This repository was **not made, sponsored, approved or reviewed by xQc**, his team, or any AI company. It borrows the phrase, nothing else, and is not connected to other projects with a similar name.

## Install

You need [Node.js](https://nodejs.org) 18 or newer and [git](https://git-scm.com). Then paste this into a terminal:

```bash
npx skills add yh928/swarm-it -g
```

It finds the coding agents on your computer and asks where to install. This uses [`skills`](https://github.com/vercel-labs/skills), the open source installer by Vercel Labs, which supports Claude Code, Codex, Cursor, OpenCode and dozens more from one skill file.

| You want | Command |
| --- | --- |
| Certain agents only | `npx skills add yh928/swarm-it -g -a claude-code -a codex` |
| Every supported agent, no questions | `npx skills add yh928/swarm-it -g --all` |
| Update | `npx skills update swarm-it -g` |
| Remove | `npx skills remove swarm-it -g` |

The installer sends anonymous usage data. Add `--no-telemetry` to turn that off.

## Use

Open your coding agent in an empty folder and say:

> Swarm It: a game where a cat runs a night-time convenience store

At most three simple questions, then it starts. "Go back to the last version" and "stop here" work too.

While it works, it tells you what is going on in pictures you can follow, for example: *"Two cooks, two separate kitchens. Nobody can salt the other one's soup."* Then it says what that really means. Costs, problems and choices always come in plain words and numbers.

## What it does for you

| | |
| --- | --- |
| **Coordinator** | One lead plans, hands out work, combines it and talks to you |
| **Roles** | Builders, an independent reviewer, a tester. Each builder owns certain files, so they do not overwrite each other |
| **Git worktrees** | Every task gets its own copy of the project, made and removed automatically |
| **Versions** | Every playable step is saved as v0.1, v0.2 and so on. Going back never erases anything |
| **Review loop** | Automatic check first, then a fresh reviewer, at most 3 rounds |
| **Flip = mute** | If advice about something turns into its opposite, that thing is never discussed again |
| **Spending stops** | At a limit everything freezes and you choose: go on, keep it, leave it out, or finish |

### When it stops and asks you

| | Solo | Small | Team | Large | Mega |
| --- | --- | --- | --- | --- | --- |
| Agents at once | 1 | 2 | 3 | up to 8 | up to 20 |
| Agent runs in total | 6 | 14 | 26 | 80 | 240 |
| Working time | 60 min | 120 min | 180 min | 300 min | 480 min |
| Tasks | 2 | 5 | 9 | 24 | 60 |

It picks the smallest size that fits. **Large and Mega start only if you ask for them** ("use a big team", "zerg it") and say yes to the cost.

It also stops when one task has had 3 review rounds, 4 builders, 3 failed checks in a row or 3 clashes; when the code goes in circles; when the same problem comes back 3 times; and when 3 agents in a row, or half of the last 10, fail.

### Big teams

A big team is good at many separate things: 20 levels, 30 items, or several small prototypes to choose from. It is bad at one hard problem, and no study we found shows that 20 agents build better software than 3. So a big team

- starts with 3 agents and grows only as parts are finished,
- stops after the first part so you can look at the real price, then checks in every 40 or 60 runs,
- sets a stuck task aside and lets the others go on,
- starts no more agents when your computer is short of memory, processor or disk space.

You can name a number, up to 16 for Large and 64 for Mega. Your coding tool may allow fewer.

**This is a safety net, not a hard cap on your bill.** Most agents do not report their real cost, so the skill counts runs and time. The script refuses to go past a limit, but it depends on your agent using it and on the agent not answering the question for you. Set a spending limit with your AI provider as well.

## What went wrong on stream, and what this does about it

The streams were great entertainment and a fine stress test. These are reported by articles and fan clips, not confirmed by xQc.

| On stream | Here |
| --- | --- |
| As many as 53 agents ran at once, with PC crashes reported. [DataCamp](https://www.datacamp.com/blog/lessons-from-xqc-vibe-coding-sessions), [Virtual Uncle](https://virtualuncle.com/xqc-vibe-coding-roblox-claude/) | 1 to 3 at once by default. Bigger teams grow step by step and wait when the computer is overloaded |
| A Claude usage meter showed US$8,215.37 in extra spending. How much he paid himself is unknown. [Service Road](https://serviceroad.ca/blog/xqc-ai-agents-cost-and-lessons/) | Everything freezes at the limit until you decide |
| Some agents worked on old versions of the game, until he learned about Git. [DataCamp](https://www.datacamp.com/blog/lessons-from-xqc-vibe-coding-sessions) | Every part is brought up to date before review |
| He was describing a bug, then noticed he was running the old build. [Learn Vibe Coding From xQc](https://vibecodelikexqc.com/lessons) | The app shows its version number |
| A garage meant for 3 cars held 52. [Same page](https://vibecodelikexqc.com/lessons) | Wishes become exact numbers that get checked |
| The first map was too big. [DataCamp](https://www.datacamp.com/blog/lessons-from-xqc-vibe-coding-sessions) | A small playable version comes first |

## Is this based on research?

Yes, with limits. [evidence.md](skills/swarm-it/references/evidence.md) lists each study, what it found and what it does not show. In short: teams help when work splits cleanly and hurt when it does not, a handful of agents is usually enough, review eats the most tokens, and most of the gain comes in the first rounds. The mute rule is a design choice that no study has tested directly.

## Inside

```
skills/swarm-it/
  SKILL.md              what the coordinator follows
  scripts/swarm.mjs     limits, worktrees, review ledger, versions (no dependencies)
  references/           story, briefs, ready splits, big teams, evidence
tests/swarm.test.mjs    node --test tests/swarm.test.mjs
```

The script works only on your computer and sends nothing anywhere. It never pushes, publishes or deletes your work.

MIT license.
