# Why these rules

What each rule rests on, and how far that goes. Most of these are recent preprints, measured on certain models and benchmarks. The exact limits in this skill are judgement calls informed by them, not numbers that a study proved.

## Team size

- **Google and MIT, 180 set-ups** ([2512.08296](https://arxiv.org/html/2512.08296v2)). A coordinated team did about 81% better on work that splits well. On step-by-step planning, every team did 39 to 70% *worse* than one agent. Independent agents multiplied errors 17.2 times, a central coordinator 4.4 times. Extra messages and tokens against one agent: 285% with a coordinator. It tested up to 4 agents, and not software building as such. -> *Smallest size first; one coordinator; `solo` for chains.*
- **CAID, Carnegie Mellon** ([2603.21489](https://arxiv.org/html/2603.21489v1)). On one benchmark, 4 engineers beat 2, and 8 did worse. On another, more than 2 added cost and little else. The team scored higher than one agent, cost about 3 to 4 times as much with the same model, and was not faster. -> *2 or 3 at once by default.*
- **CooperBench, Stanford** ([2601.13295](https://www.arxiv.org/abs/2601.13295)). Two agents that talk to each other as equals succeeded about 30% less often than one agent that did both jobs. -> *Written contracts and a coordinator, not chat between workers.*

- **Glite ARF** ([2606.27416](https://arxiv.org/pdf/2606.27416)). Up to 12 agent sessions ran at the same time on separate research tasks, each in its own worktree with automatic gates, and no clash reached the main branch. -> *Bigger teams are possible when the tasks really are separate.*

**`large` and `mega` go beyond what these studies support.** No study here shows that 20 agents build better software than 3. These sizes exist because some users want them and some work (many levels, many prototypes) is truly independent. Their slow growth, price stop, check-ins and parking are precautions, not tested results.

CAID also argues *against* trying one agent first and adding a team only when that fails, since you pay twice. This skill therefore chooses the size once, up front.

## Worktrees and file ownership

- **CAID**: real worktree isolation scored 63.3, against 55.5 for only telling agents to stay apart and 57.2 for one agent (PaperBench, one model). The author of a clash resolves it. -> *Worktrees are made by script; the builder resolves clashes.*
- **33,596 agent pull requests** ([2607.04697](https://arxiv.org/pdf/2607.04697)). Of the pairs open at the same time and tested, 19.8% clashed when they came from the same kind of agent, and 41.7% across kinds. Most clashes were in source code. -> *No two running tasks may own the same file.*
- **STORM** ([2605.20563](https://arxiv.org/pdf/2605.20563)) shows the limit of worktrees: they only postpone clashes until the merge, and a system that manages shared state did better. -> *Ownership and contracts are settled before work starts, and each task syncs before review.*

## Checks and roles

- **MAST, UC Berkeley** ([2503.13657](https://arxiv.org/html/2503.13657v3)), 1,642 runs of 7 systems. Common failures: repeating steps (15.7%), acting against one's own reasoning (13.2%), not knowing when to stop (12.4%), ignoring the task description (11.8%). Adding a check against the overall goal raised success by 15.6% in one system; clearer roles gave 9.4%. -> *"Done when" in every brief, limits counted by a script, a final check of every must-have.*

## Review loop

- **Where the money goes** ([2601.14470](https://arxiv.org/abs/2601.14470v1)). In 30 projects built with ChatDev, review used 59.4% of all tokens. -> *The review loop has the tightest limits.*
- **Repair rounds.** One study found 76 to 95% of the possible gain within two rounds ([2604.10508](https://arxiv.org/html/2604.10508v1)), another found most of it within three to four ([2607.05197](https://arxiv.org/html/2607.05197)). -> *Three rounds.*
- **More rounds, more noise** ([2603.16244](https://arxiv.org/html/2603.16244v1)). A second review round found more real errors, but raised false alarms by about 62% and lowered overall quality. A separate, fresh reviewer beat self-review. Small: 30 texts, one model, errors planted on purpose. -> *A fresh reviewer; later rounds only check fixes.*
- **Invented faults** ([ICLR 2026 workshop paper](https://iclr.cc/virtual/2026/10014641)). Critics reported flaws in correct code, and the fixes added real bugs. -> *Show the problem or it is a nit; findings can be dismissed.*
- **Unstable opinions** ([2502.20747](https://arxiv.org/abs/2502.20747v1)). The same model reviewing the same code gives varying answers, even at the lowest temperature.

**The mute rule** (reversed advice silences that element) is a design decision by the project's owner. The last three findings make it plausible, but none of them tested it. Its price is that a correct later opinion can be ignored. That is why failed checks still count and why every mute is listed in the final report.

## Lessons from the streams

The phrase comes from xQc's live game building in December 2026. These moments shaped rules here. Most were reported by blogs and fan clips, so treat details with care.

| Seen on stream | Rule here |
| --- | --- |
| Up to 53 agents at once, with crashes of his PC reported ([DataCamp](https://www.datacamp.com/blog/lessons-from-xqc-vibe-coding-sessions), [Virtual Uncle](https://virtualuncle.com/xqc-vibe-coding-roblox-claude/)) | 1 to 3 at once by default; big teams grow step by step and wait when the computer is overloaded |
| A usage meter showing US$8,215.37 extra; how much he paid himself is unknown ([DataCamp](https://www.datacamp.com/blog/lessons-from-xqc-vibe-coding-sessions), [Service Road](https://serviceroad.ca/blog/xqc-ai-agents-cost-and-lessons/)) | Spending freezes at a limit until the user decides |
| Agents working on old versions until he learned about Git ([DataCamp](https://www.datacamp.com/blog/lessons-from-xqc-vibe-coding-sessions)) | Every task syncs with merged work before review |
| Reporting a bug while running an old build ([Learn Vibe Coding From xQc](https://vibecodelikexqc.com/lessons)) | The app shows its version; check it first |
| 52 cars in a garage meant for 3 (same page) | Must-haves with exact numbers |
| A helper dismissed and brought back mid-job (same page) | One order at a time per worker |
| A first map that was too large (DataCamp, Virtual Uncle) | Small playable skeleton first |
| An agent picking up suggestions from viewer chat, reported by Dexerto according to Virtual Uncle | Only the user gives orders |
