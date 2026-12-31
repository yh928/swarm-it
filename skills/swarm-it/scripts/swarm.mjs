#!/usr/bin/env node
// Swarm It guard: keeps the ledger, the git worktrees, the review loop and the
// spending limits for one project. No dependencies. Needs Node 18+ and git 2.28+.
//
// Exit codes:  0 ok   1 wrong usage   2 not yet, fix something first
//              3 STOP: spending is frozen until the USER decides
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const SIZES = {
  solo: { parallel: 1, launches: 6, tasks: 2, minutes: 60 },
  small: { parallel: 2, launches: 14, tasks: 5, minutes: 120 },
  team: { parallel: 3, launches: 26, tasks: 9, minutes: 180 },
};
const PER_TASK = { rounds: 3, builders: 4, checkFails: 3, conflicts: 2, sameAsk: 3 };
const MAX_PARALLEL = 6; // even with the user's approval
const IDLE_MS = 30 * 60e3; // longer gaps between commands do not count as work
const SEVERITIES = ["blocker", "should", "nit"];
const ROLES = ["builder", "reviewer", "tester", "scout"];

const HELP = `swarm.mjs <command>

  init --goal "..." --size solo|small|team [--save-existing] [--max-tokens N]
  config [--verify "cmd"] [--setup "cmd"]
  task add --id T1 --title "..." --owns "src/a/**,src/b.js" [--deps T0]
  task own --id T1 --add "path"      task drop --id T1 --why "..."
  start --task T1                    make the worktree and branch
  launch --role builder|reviewer|tester|scout [--task T1]
  return --agent A1 --result ok|fail [--tokens N] [--note "..."]
  check --task T1                    sync, file ownership, automatic checks
  review open --task T1
  review add --task T1 --element "file#thing" --aspect "..." --want "..."
             --severity blocker|should|nit --why "..." [--reverses F1]
  review dismiss --id F1 --why "..."
  review close --task T1             review keys
  merge --task T1
  release --note "..."               restore --to v0.1
  approve --decision continue|accept|drop|finish --user-said "..."
  unmute --element "file#thing" --user-said "..."
  parallel --to N --user-said "..."
  finish [--adopt | --keep-separate]  status      report`;

class Exit extends Error {
  constructor(code, msg) { super(msg); this.code = code; }
}
const usage = (m) => { throw new Exit(1, `USAGE: ${m}`); };
const blocked = (m) => { throw new Exit(2, `NOT YET: ${m}`); };

// ---------- arguments ----------
function parse(argv) {
  const pos = [], opt = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) { pos.push(a); continue; }
    const key = a.slice(2), next = argv[i + 1];
    if (next === undefined || next.startsWith("--")) opt[key] = true;
    else { opt[key] = next; i++; }
  }
  return { pos, opt };
}
const need = (opt, ...keys) => keys.map((k) => {
  if (typeof opt[k] !== "string" || !opt[k].trim()) usage(`--${k} is required`);
  return opt[k].trim();
});
const list = (s) => (typeof s === "string" ? s.split(",").map((x) => x.trim()).filter(Boolean) : []);
const count = (v, name) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1) usage(`${name} must be a whole number above 0`);
  return n;
};

// ---------- git ----------
function git(args, cwd, { ok = false } = {}) {
  try {
    return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64e6 }).trimEnd();
  } catch (e) {
    if (e.code === "ENOENT") throw new Exit(2, "NOT YET: git is not installed. Help the user install it first.");
    if (ok) return null;
    throw new Exit(2, `NOT YET: git ${args[0]} failed: ${(e.stderr || e.message).toString().trim()}`);
  }
}
function commitArgs(cwd) {
  const has = git(["config", "user.email"], cwd, { ok: true });
  return has ? [] : ["-c", "user.name=Swarm It", "-c", "user.email=swarm-it@localhost"];
}
const head = (cwd, ref = "HEAD") => git(["rev-parse", ref], cwd);
const dirty = (cwd) => git(["status", "--porcelain"], cwd) !== "";
const isAncestor = (a, b, cwd) => git(["merge-base", "--is-ancestor", a, b], cwd, { ok: true }) !== null;

// ---------- state: lives inside .git so every worktree shares it and it is never committed ----------
let ROOT, DIR, FILE;
function locate() {
  const common = git(["rev-parse", "--git-common-dir"], process.cwd(), { ok: true });
  if (common === null) return false;
  const abs = path.resolve(process.cwd(), common);
  ROOT = path.dirname(abs);
  DIR = path.join(abs, "swarm-it");
  FILE = path.join(DIR, "state.json");
  return true;
}
function load() {
  if (!locate() || !fs.existsSync(FILE)) blocked("Swarm It has not been set up here. Run `init` first.");
  return JSON.parse(fs.readFileSync(FILE, "utf8"));
}
function save(s) {
  fs.mkdirSync(DIR, { recursive: true });
  const tmp = `${FILE}.${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(s, null, 2));
  fs.renameSync(tmp, FILE);
}
function withLock(fn) {
  fs.mkdirSync(DIR, { recursive: true });
  const lock = path.join(DIR, "lock");
  const until = Date.now() + 15e3;
  for (;;) {
    try { fs.mkdirSync(lock); break; } catch {
      let age = 0;
      try { age = Date.now() - fs.statSync(lock).mtimeMs; } catch { continue; }
      if (age > 15 * 60e3) { fs.rmSync(lock, { recursive: true, force: true }); continue; }
      if (Date.now() > until) blocked("another Swarm It command is still running. Wait and try again.");
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
    }
  }
  try { return fn(); } finally { fs.rmSync(lock, { recursive: true, force: true }); }
}

// ---------- stopping ----------
const OPTIONS = {
  launches: ["continue", "finish"], minutes: ["continue", "finish"], tokens: ["continue", "finish"],
  tasks: ["continue", "finish"], rounds: ["continue", "accept", "drop", "finish"],
  loop: ["accept", "drop", "finish"], same_ask: ["continue", "accept", "drop", "finish"],
  check_fails: ["continue", "drop", "finish"], conflicts: ["continue", "drop", "finish"],
  builders: ["continue", "drop", "finish"], agents_failing: ["continue", "finish"],
};
const MEANING = {
  continue: "keep going, with a small extra allowance (this costs more)",
  accept: "use this part as it is now",
  drop: "leave this part out",
  finish: "stop building and wrap up what already works",
};
function stopText(s) {
  const st = s.stop;
  return [
    `STOP (${st.code}${st.task ? `, ${st.task}` : ""}): ${st.message}`,
    `Used so far: ${usageLine(s)}`,
    "Spending is frozen. Start no agent and no review. Ask the USER, in plain words and in their language, to choose:",
    ...OPTIONS[st.code].map((o) => `  - ${o}: ${MEANING[o]}`),
    'Then wait. Only after their answer: approve --decision <choice> --user-said "<their words>"',
  ].join("\n");
}
function stop(s, code, message, task) {
  s.status = "stopped";
  s.stop = { code, message, task: task || null, at: new Date().toISOString() };
  s.stops.push(s.stop);
  throw new Exit(3, stopText(s));
}
const minutesUsed = (s) => Math.round(s.used.ms / 60e3);
function usageLine(s) {
  const t = s.limits.tokens ? `, ${s.used.tokens}/${s.limits.tokens} reported tokens` : s.used.tokens ? `, ${s.used.tokens} reported tokens` : "";
  return `${s.used.launches}/${s.limits.launches} agent launches, ${minutesUsed(s)}/${s.limits.minutes} working minutes${t}`;
}
function tick(s) {
  const now = Date.now();
  if (s.status === "running" && s.lastTick) s.used.ms += Math.min(now - s.lastTick, IDLE_MS);
  s.lastTick = now;
}
function mayWork(s) {
  if (s.status === "stopped") throw new Exit(3, stopText(s));
  if (s.status === "finished") blocked("this run is finished. Run `init` to begin a new one.");
}
function maySpend(s) {
  mayWork(s);
  if (s.status === "wrapping") blocked("the user chose to wrap up. Merge what passed, then run `finish`.");
  if (minutesUsed(s) >= s.limits.minutes) stop(s, "minutes", `The team has worked for ${minutesUsed(s)} minutes, which is the limit.`);
  if (s.limits.tokens && s.used.tokens >= s.limits.tokens) stop(s, "tokens", "The reported token use has reached the limit.");
}

// ---------- tasks and file ownership ----------
const norm = (p) => p.replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/+$/, "/");
function matches(file, pattern) {
  const p = norm(pattern);
  if (!/[*?]/.test(p)) return file === p || file.startsWith(p.endsWith("/") ? p : `${p}/`);
  const re = p.replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\*\*\/?|\*|\?/g, (m) => (m === "**/" ? "(?:.*/)?" : m === "**" ? ".*" : m === "*" ? "[^/]*" : "[^/]"));
  return new RegExp(`^${re}$`).test(file);
}
const prefix = (pattern) => {
  const p = norm(pattern), i = p.search(/[*?]/);
  return i < 0 ? p : p.slice(0, p.lastIndexOf("/", i) + 1);
};
function overlap(a, b) {
  if (norm(a) === norm(b)) return true;
  if (!/[*?]/.test(a) && matches(norm(a), b)) return true;
  if (!/[*?]/.test(b) && matches(norm(b), a)) return true;
  if (!/[*?]/.test(a) && !/[*?]/.test(b)) return false;
  const pa = prefix(a), pb = prefix(b);
  if (!/[*?]/.test(a)) return pb.startsWith(`${pa.replace(/\/$/, "")}/`); // a is a folder above b
  if (!/[*?]/.test(b)) return pa.startsWith(`${pb.replace(/\/$/, "")}/`);
  return pa.startsWith(pb) || pb.startsWith(pa); // two wildcards: assume the worst
}
function getTask(s, id) {
  const t = s.tasks[id];
  if (!t) usage(`there is no task ${id}`);
  return t;
}
const activeTask = (s, id) => {
  const t = getTask(s, id);
  if (t.state !== "active") blocked(`${id} is ${t.state}, not active.`);
  return t;
};
const outAgents = (s) => s.agents.filter((a) => !a.back);
const busy = (s, id) => outAgents(s).filter((a) => a.task === id);
function ownershipClash(s, id, owns) {
  for (const [other, t] of Object.entries(s.tasks)) {
    if (other === id || t.state !== "active") continue;
    for (const a of owns) for (const b of t.owns) if (overlap(a, b)) return `${a} clashes with ${b}, which ${other} owns`;
  }
  return null;
}

// ---------- automatic checks ----------
function runShell(cmd, cwd) {
  const r = spawnSync(cmd, { cwd, shell: true, encoding: "utf8", timeout: 10 * 60e3, maxBuffer: 64e6, env: { ...process.env, CI: "1" } });
  const out = `${r.stdout || ""}${r.stderr || ""}`.trim();
  const slow = r.error && r.error.code === "ETIMEDOUT" ? "\n(the command did not end within 10 minutes)" : "";
  return { ok: r.status === 0, tail: out.split("\n").slice(-25).join("\n") + slow };
}
function check(s, id) {
  const t = activeTask(s, id), wt = t.dir;
  if (!s.verify) blocked('no automatic check is set. Run: config --verify "<command that ends by itself>"');
  if (dirty(wt)) blocked(`${id} has uncommitted files. The builder must commit them in ${wt}.`);
  if (head(wt) === t.from) blocked(`${id} has no commits yet.`);
  const wasReviewed = t.reviewed && (t.reviewed === head(wt) || (t.resolving && isAncestor(t.reviewed, "HEAD", wt)));

  if (!isAncestor(s.integration, "HEAD", wt)) {
    const merged = git([...commitArgs(wt), "merge", "--no-edit", s.integration], wt, { ok: true });
    if (merged === null) {
      const files = git(["diff", "--name-only", "--diff-filter=U"], wt, { ok: true });
      git(["merge", "--abort"], wt, { ok: true });
      t.conflicts++;
      t.resolving = true;
      if (t.conflicts > PER_TASK.conflicts + t.extra) stop(s, "conflicts", `${id} keeps clashing with work that is already merged (${files}).`, id);
      blocked(`${id} clashes with merged work in: ${files}\nThe same builder runs \`git merge ${s.integration}\` in ${wt}, keeps both intentions, commits, then run check again.`);
    }
  }
  const strays = git(["diff", "--name-only", `${s.integration}...HEAD`], wt).split("\n").filter(Boolean)
    .filter((f) => !t.owns.some((o) => matches(f, o)));
  if (strays.length) blocked(`${id} changed files it does not own: ${strays.join(", ")}\nMove the change out, or run: task own --id ${id} --add <path>`);

  if (t.checked === head(wt) && t.checkedWith === s.verify) return t; // same code, same check
  const r = runShell(s.verify, wt);
  if (dirty(wt)) blocked(`the check left new or changed files in ${wt}. Commit them or add them to .gitignore.`);
  if (!r.ok) {
    t.checkFails++;
    if (t.checkFails >= PER_TASK.checkFails + t.extra) stop(s, "check_fails", `${id} failed its automatic check ${t.checkFails} times in a row.`, id);
    blocked(`the automatic check failed (${t.checkFails}/${PER_TASK.checkFails + t.extra}). Give this output to the builder:\n${r.tail}`);
  }
  t.checkFails = 0;
  t.resolving = false;
  t.checked = head(wt);
  t.checkedWith = s.verify;
  if (wasReviewed) t.reviewed = t.checked; // only already-reviewed work was added by the sync
  return t;
}

// ---------- commands ----------
const cmd = {};

cmd.init = (_, opt) => {
  const [goal, size] = need(opt, "goal", "size");
  if (!SIZES[size]) usage("--size must be solo, small or team");
  const cwd = process.cwd();
  let fresh = false;
  if (!locate()) { git(["init", "-b", "main"], cwd); locate(); }
  if (path.resolve(git(["rev-parse", "--show-toplevel"], cwd)) !== path.resolve(ROOT)) blocked(`run init from the main folder: ${ROOT}`);
  const old = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, "utf8")) : null;
  if (old && old.status !== "finished") blocked("a run is already open here. Use `status` to resume it.");

  return withLock(() => {
    fresh = git(["rev-parse", "--verify", "HEAD"], ROOT, { ok: true }) === null;
    const exclude = path.join(DIR, "..", "info", "exclude");
    fs.mkdirSync(path.dirname(exclude), { recursive: true });
    const lines = fs.existsSync(exclude) ? fs.readFileSync(exclude, "utf8") : "";
    if (!lines.split("\n").includes("/.swarm/")) fs.appendFileSync(exclude, `${lines && !lines.endsWith("\n") ? "\n" : ""}/.swarm/\n`);

    let base;
    if (fresh) {
      const ignore = path.join(ROOT, ".gitignore");
      if (!fs.existsSync(ignore)) fs.writeFileSync(ignore, "node_modules/\ndist/\nbuild/\n__pycache__/\n.venv/\n.env\n.env.*\n!.env.example\n*.pem\n*.key\n.DS_Store\n");
      base = git(["symbolic-ref", "--short", "HEAD"], ROOT);
      git(["add", "-A"], ROOT);
      git([...commitArgs(ROOT), "commit", "-m", "Start: Swarm It"], ROOT);
    } else {
      base = git(["symbolic-ref", "--short", "HEAD"], ROOT, { ok: true });
      if (!base) blocked("the project is not on a branch. Switch to the user's branch first.");
      if (dirty(ROOT) && !opt["save-existing"]) blocked("the user has unsaved changes. Check that they hold no passwords or keys, then repeat init with --save-existing.");
      if (base === "swarm/integration") base = old ? old.base : base;
      else {
        if (git(["rev-parse", "--verify", "swarm/integration"], ROOT, { ok: true }) !== null) {
          if (!isAncestor("swarm/integration", "HEAD", ROOT)) blocked("branch swarm/integration holds work from an earlier run that was not adopted. Ask the user whether to keep it.");
          git(["branch", "-d", "swarm/integration"], ROOT);
        }
        git(["switch", "-c", "swarm/integration"], ROOT);
      }
      if (dirty(ROOT)) {
        git(["add", "-A"], ROOT);
        git([...commitArgs(ROOT), "commit", "-m", "Save the user's work before Swarm It"], ROOT);
      }
    }
    const s = {
      version: 1, goal, size, status: "running", stop: null, stops: [],
      base, integration: git(["symbolic-ref", "--short", "HEAD"], ROOT),
      limits: { ...SIZES[size], tokens: opt["max-tokens"] ? count(opt["max-tokens"], "--max-tokens") : 0 },
      used: { launches: 0, ms: 0, tokens: 0 }, lastTick: Date.now(),
      agents: [], tasks: {}, findings: old ? old.findings.map((f) => ({ ...f, task: `earlier:${f.task}` })) : [],
      muted: old ? old.muted : {}, approvals: [], versions: old ? old.versions : [],
      verify: old ? old.verify : "", setup: old ? old.setup : "",
    };
    save(s);
    return `Ready. Size ${size}: at most ${s.limits.parallel} agent(s) at once, ${s.limits.launches} launches, ${s.limits.tasks} tasks, ${s.limits.minutes} working minutes, ${PER_TASK.rounds} review rounds per task.\nWork is collected on branch ${s.integration}.`;
  });
};

cmd.config = (s, opt) => {
  if (typeof opt.verify === "string") s.verify = opt.verify;
  if (typeof opt.setup === "string") s.setup = opt.setup;
  return `verify: ${s.verify || "(not set)"}\nsetup: ${s.setup || "(none)"}`;
};

cmd.task = (s, opt, [, action]) => {
  const [id] = need(opt, "id");
  if (action === "add") {
    maySpend(s);
    const [title, owns] = need(opt, "title", "owns");
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,30}$/.test(id)) usage("--id may hold letters, digits, - and _");
    if (s.tasks[id]) usage(`${id} already exists`);
    const deps = list(opt.deps);
    deps.forEach((d) => getTask(s, d));
    const alive = Object.values(s.tasks).filter((t) => t.state !== "dropped").length;
    if (alive >= s.limits.tasks) stop(s, "tasks", `The plan needs more than ${s.limits.tasks} parts, so it will cost more than agreed.`);
    s.tasks[id] = {
      title, owns: list(owns).map(norm), deps, state: "planned", branch: `swarm/${id}`, dir: path.join(ROOT, ".swarm", "worktrees", id),
      rounds: [], builders: 0, checkFails: 0, conflicts: 0, extra: 0, checked: null, reviewed: null, resolving: false,
    };
    return `Added ${id}: ${title}`;
  }
  const t = getTask(s, id);
  if (action === "own") {
    const add = list(need(opt, "add")[0]).map(norm);
    const clash = ownershipClash(s, id, add);
    if (clash) blocked(clash);
    t.owns.push(...add);
    return `${id} now owns: ${t.owns.join(", ")}`;
  }
  if (action === "drop") {
    const [why] = need(opt, "why");
    if (busy(s, id).length) blocked(`${busy(s, id).map((a) => a.id).join(", ")} is still working on ${id}.`);
    if (t.state === "merged") blocked(`${id} is already merged.`);
    t.state = "dropped";
    t.dropped = why;
    return `Dropped ${id}. Its branch ${t.branch} is kept.`;
  }
  usage("task add | own | drop");
};

cmd.start = (s, opt) => {
  maySpend(s);
  const [id] = need(opt, "task");
  const t = getTask(s, id);
  if (t.state !== "planned") blocked(`${id} is already ${t.state}.`);
  const waiting = t.deps.filter((d) => s.tasks[d].state !== "merged");
  if (waiting.length) blocked(`${id} waits for ${waiting.join(", ")}.`);
  const clash = ownershipClash(s, id, t.owns);
  if (clash) blocked(`${clash}. Run them one after the other, or split the files differently.`);
  git(["worktree", "add", "-b", t.branch, t.dir, s.integration], ROOT);
  t.from = head(t.dir);
  t.state = "active";
  let extra = "";
  if (s.setup) {
    const r = runShell(s.setup, t.dir);
    if (!r.ok) extra = `\nWARNING: the setup command failed:\n${r.tail}`;
  }
  return `${id} is ready.\nfolder: ${t.dir}\nbranch: ${t.branch}\nowns: ${t.owns.join(", ")}${extra}`;
};

cmd.launch = (s, opt) => {
  maySpend(s);
  const [role] = need(opt, "role");
  if (!ROLES.includes(role)) usage(`--role must be one of ${ROLES.join(", ")}`);
  const id = typeof opt.task === "string" ? opt.task : null;
  if ((role === "builder" || role === "reviewer") && !id) usage(`a ${role} needs --task`);
  const t = id ? activeTask(s, id) : null;
  if (outAgents(s).length >= s.limits.parallel) blocked(`${s.limits.parallel} agent(s) are already working, which is the limit. Wait for one to return. Do not raise the limit yourself.`);
  if (t && busy(s, id).length) blocked(`${busy(s, id)[0].id} is still working on ${id}. One agent per worktree.`);
  if (role === "reviewer" && !(t.rounds.length && t.rounds.at(-1).state === "open")) blocked(`open the round first: review open --task ${id}`);
  if (s.used.launches >= s.limits.launches) stop(s, "launches", `The team has used all ${s.limits.launches} agent launches.`);
  if (role === "builder" && t.builders >= PER_TASK.builders + t.extra) stop(s, "builders", `${id} was handed to a builder ${t.builders} times and is still not done.`, id);
  if (role === "builder") t.builders++;
  s.used.launches++;
  const a = { id: `A${s.agents.length + 1}`, role, task: id, at: new Date().toISOString(), back: null, result: null };
  s.agents.push(a);
  const warn = s.used.launches >= s.limits.launches * 0.8 ? `\nWARNING: ${s.limits.launches - s.used.launches} launches left. Finish the must-haves first.` : "";
  return `${a.id} may start: ${role}${id ? ` on ${id} in ${t.dir}` : ""}.\n${usageLine(s)}${warn}`;
};

cmd.return = (s, opt) => {
  const [aid, result] = need(opt, "agent", "result");
  const a = s.agents.find((x) => x.id === aid);
  if (!a) usage(`there is no agent ${aid}`);
  if (a.back) usage(`${aid} has already returned`);
  if (!["ok", "fail"].includes(result)) usage("--result must be ok or fail");
  a.back = new Date().toISOString();
  a.result = result;
  if (typeof opt.note === "string") a.note = opt.note;
  if (opt.tokens !== undefined) s.used.tokens += count(opt.tokens, "--tokens");
  const done = s.agents.filter((x) => x.back && !x.forgiven).sort((x, y) => (x.back < y.back ? -1 : 1)).slice(-3);
  if (s.status === "running" && done.length === 3 && done.every((x) => x.result === "fail")) stop(s, "agents_failing", "Three agents in a row came back without a usable result.");
  return `${aid} returned (${result}). ${usageLine(s)}`;
};

cmd.check = (s, opt) => {
  mayWork(s);
  const [id] = need(opt, "task");
  if (busy(s, id).length) blocked(`${busy(s, id)[0].id} is still working on ${id}. Record its return first.`);
  check(s, id);
  return `${id} passed the automatic check.`;
};

// ---------- review ----------
const text = (v) => v.toLowerCase().normalize("NFC").replace(/[\s_\-.,!"'`]+/g, " ").trim();
const elementKey = (v) => norm(v.trim()).replace(/:\d+(-\d+)?(?=$|#)/g, "").replace(/\s+/g, " ");
const openFindings = (s, id) => s.findings.filter((f) => f.task === id && f.status === "open" && f.severity !== "nit");
const showFinding = (f) => `  ${f.id} [${f.severity}] ${f.element} / ${f.aspect} -> ${f.want}  (${f.why})`;

function mute(s, element, reason, ids) {
  s.muted[element] = { reason, ids, at: new Date().toISOString() };
  for (const f of s.findings) if (f.element === element && ["open", "deferred"].includes(f.status)) f.status = "muted";
}

cmd.review = (s, opt, [, action]) => {
  if (action === "keys") {
    const seen = new Map();
    for (const f of s.findings) seen.set(`${f.element} / ${f.aspect}`, `${f.want}  (${f.id}, ${f.status})`);
    return [
      "MUTED, do not report anything about these:", ...(Object.keys(s.muted).map((m) => `  ${m}`)),
      "Already reported. Reuse the same element, aspect and want when you mean the same thing:",
      ...[...seen].map(([k, v]) => `  ${k} -> ${v}`),
    ].join("\n");
  }
  if (action === "dismiss") {
    mayWork(s);
    const [fid, why] = need(opt, "id", "why");
    const f = s.findings.find((x) => x.id === fid);
    if (!f) usage(`there is no finding ${fid}`);
    f.status = "dismissed";
    f.dismissed = why;
    return `${fid} dismissed. It will be shown in the final report.`;
  }
  const [id] = need(opt, "task");
  const t = activeTask(s, id);
  const round = t.rounds.at(-1);
  const maxRounds = PER_TASK.rounds + t.extra;

  if (action === "open") {
    maySpend(s);
    if (round && round.state === "open") blocked(`round ${round.n} of ${id} is already open.`);
    if (t.checked !== head(t.dir) || dirty(t.dir)) blocked(`run check --task ${id} first. Reviewers only look at work that passes the automatic check.`);
    if (t.reviewed === t.checked) blocked(`${id} already passed review. Merge it.`);
    const tree = head(t.dir, "HEAD^{tree}");
    const same = t.rounds.find((r) => r.tree === tree);
    if (same) stop(s, "loop", `${id} is back to exactly the same code as in review round ${same.n}. The loop is going in circles.`, id);
    if (t.rounds.length >= maxRounds) stop(s, "rounds", `${id} has had ${t.rounds.length} review rounds, which is the limit.`, id);
    const r = { n: t.rounds.length + 1, commit: head(t.dir), tree, state: "open" };
    const since = round ? round.commit : t.from;
    t.rounds.push(r);
    return [
      `Round ${r.n} of ${maxRounds} for ${id} is open.`,
      r.n === 1 ? `Review the whole change: git diff ${s.integration}...HEAD` : `Only check the fixes: git diff ${since}..HEAD\nNew points now count only if they are blockers.`,
      ...(openFindings(s, id).length ? ["Still to confirm:", ...openFindings(s, id).map(showFinding)] : []),
    ].join("\n");
  }

  if (action === "add") {
    mayWork(s);
    if (!round || round.state !== "open") blocked(`no review round is open for ${id}.`);
    const [rawEl, aspect, want, severity, why] = need(opt, "element", "aspect", "want", "severity", "why");
    if (!SEVERITIES.includes(severity)) usage("--severity must be blocker, should or nit");
    const element = elementKey(rawEl);
    if (!element.includes("#")) usage('--element must look like "file#thing", for example "src/player.js#jump"');
    if (s.muted[element]) return `IGNORED: ${element} is muted because reviewers reversed themselves on it. Do not act on this.`;

    const reversed = typeof opt.reverses === "string" ? s.findings.find((f) => f.id === opt.reverses) : null;
    if (typeof opt.reverses === "string" && !reversed) usage(`there is no finding ${opt.reverses}`);
    const before = s.findings.filter((f) => f.element === element && text(f.aspect) === text(aspect));
    const opposite = reversed || before.findLast((f) => text(f.want) !== text(want));
    const f = { id: `F${s.findings.length + 1}`, task: id, round: round.n, element, aspect, want, severity, why, status: "open", asked: 1 };

    if (opposite) {
      s.findings.push(f);
      f.status = "muted";
      const reason = `${opposite.id} wanted "${opposite.want}", ${f.id} wants "${want}"`;
      mute(s, element, reason, [opposite.id, f.id]);
      if (reversed && reversed.element !== element) mute(s, reversed.element, reason, [opposite.id, f.id]);
      return `FLIP: ${reason}.\n${element} is muted from now on. Leave the code as it is and do not act on either point.`;
    }
    const again = before.findLast((x) => x.task === id && text(x.want) === text(want));
    if (again) {
      if (again.status === "dismissed") return `IGNORED: ${again.id} was already dismissed (${again.dismissed}).`;
      if (again.round !== round.n) again.asked++;
      again.round = round.n;
      if (again.status === "fixed") again.status = "open";
      if (again.asked >= PER_TASK.sameAsk + t.extra) stop(s, "same_ask", `The same problem in ${id} was reported ${again.asked} times and is still not solved: ${element}, ${aspect}.`, id);
      return `${again.id} is ${again.status}, reported ${again.asked} time(s).`;
    }
    if (severity === "nit" || (round.n > 1 && severity !== "blocker")) f.status = "deferred";
    s.findings.push(f);
    return f.status === "deferred" ? `${f.id} noted for later. It does not hold up the merge.` : `${f.id} recorded.`;
  }

  if (action === "close") {
    mayWork(s);
    if (!round) blocked(`no review round exists for ${id}.`);
    if (busy(s, id).length) blocked(`${busy(s, id)[0].id} has not returned yet.`);
    if (head(t.dir) !== round.commit) blocked(`the code changed after round ${round.n} opened. Run check, then open the next round.`);
    for (const f of openFindings(s, id)) if (f.round < round.n) f.status = "fixed";
    const left = openFindings(s, id);
    if (!left.length) {
      round.state = "passed";
      t.reviewed = round.commit;
      return `${id} passed review in round ${round.n}. Next: merge --task ${id}`;
    }
    round.state = "failed";
    if (round.n >= maxRounds) stop(s, "rounds", `${id} still has ${left.length} open problem(s) after ${round.n} review rounds:\n${left.map(showFinding).join("\n")}`, id);
    return `${id} needs fixes. Send all of these to the builder at once:\n${left.map(showFinding).join("\n")}`;
  }
  usage("review open | add | dismiss | close | keys");
};

// ---------- merging and versions ----------
cmd.merge = (s, opt) => {
  mayWork(s);
  const [id] = need(opt, "task");
  const t = activeTask(s, id);
  if (busy(s, id).length) blocked(`${busy(s, id)[0].id} is still working on ${id}.`);
  if (git(["symbolic-ref", "--short", "HEAD"], ROOT, { ok: true }) !== s.integration) blocked(`the main folder is not on ${s.integration}.`);
  if (dirty(ROOT)) blocked(`the main folder has unsaved changes. Commit them or ask the user. Never throw them away.`);
  check(s, id);
  if (t.reviewed !== t.checked) blocked(`${id} has changes that no reviewer has passed. Run: review open --task ${id}`);
  git([...commitArgs(ROOT), "merge", "--no-ff", "-m", `${id}: ${t.title}`, t.branch], ROOT);
  t.state = "merged";
  t.merge = head(ROOT);
  const gone = git(["worktree", "remove", t.dir], ROOT, { ok: true }) !== null;
  if (gone) git(["branch", "-d", t.branch], ROOT, { ok: true });
  return `${id} is merged.${gone ? "" : ` Its folder ${t.dir} could not be removed and was left in place.`}`;
};

cmd.release = (s, opt) => {
  mayWork(s);
  const [note] = need(opt, "note");
  if (dirty(ROOT)) blocked("the main folder has unsaved changes.");
  const last = s.versions.at(-1);
  if (last && last.commit === head(ROOT)) blocked(`nothing changed since ${last.name}.`);
  let n = s.versions.length + 1;
  while (git(["rev-parse", "--verify", `refs/tags/v0.${n}`], ROOT, { ok: true }) !== null) n++;
  const name = `v0.${n}`;
  git([...commitArgs(ROOT), "tag", "-a", name, "-m", note], ROOT);
  s.versions.push({ name, note, commit: head(ROOT), at: new Date().toISOString() });
  return `Saved version ${name}: ${note}`;
};

cmd.restore = (s, opt) => {
  const [to] = need(opt, "to");
  if (!s.versions.some((v) => v.name === to)) usage(`known versions: ${s.versions.map((v) => v.name).join(", ") || "none"}`);
  if (dirty(ROOT)) blocked("the main folder has unsaved changes. Commit them first so nothing is lost.");
  if (head(ROOT, `${to}^{tree}`) === head(ROOT, "HEAD^{tree}")) return `The project already matches ${to}.`;
  // A new commit with the old content: nothing is erased from history.
  const c = git([...commitArgs(ROOT), "commit-tree", `${to}^{tree}`, "-p", "HEAD", "-m", `Go back to ${to}`], ROOT);
  git(["merge", "--ff-only", c], ROOT);
  return `The project is back to ${to}. The newer work is still in the history.`;
};

// ---------- the user's decisions ----------
cmd.approve = (s, opt) => {
  const [decision, said] = need(opt, "decision", "user-said");
  if (s.status !== "stopped") blocked("nothing is waiting for a decision.");
  const { code, task } = s.stop;
  if (!OPTIONS[code].includes(decision)) usage(`for this stop the user can choose: ${OPTIONS[code].join(", ")}`);
  const t = task ? s.tasks[task] : null;
  if (decision === "drop" && busy(s, task).length) blocked(`${busy(s, task)[0].id} is still working on ${task}. Record its return first.`);
  s.approvals.push({ code, task, decision, said, at: new Date().toISOString() });
  s.stop = null;
  s.status = decision === "finish" ? "wrapping" : "running";
  s.lastTick = Date.now();
  const base = SIZES[s.size];
  if (decision === "continue") {
    if (code === "launches") s.limits.launches += Math.ceil(base.launches / 2);
    if (code === "minutes") s.limits.minutes = minutesUsed(s) + base.minutes / 2;
    if (code === "tokens") s.limits.tokens = s.used.tokens + Math.ceil(s.limits.tokens / 2);
    if (code === "tasks") s.limits.tasks += 2;
    if (code === "agents_failing") s.agents.forEach((a) => { a.forgiven = true; });
    if (t) t.extra++;
  }
  if (decision === "accept") {
    openFindings(s, task).forEach((f) => { f.status = "accepted"; });
    if (t.rounds.at(-1)) t.rounds.at(-1).state = "accepted";
    t.reviewed = head(t.dir);
  }
  if (decision === "drop") { t.state = "dropped"; t.dropped = `user: ${said}`; }
  return `Recorded: ${decision}. ${s.status === "wrapping" ? "Merge what already passed, drop the rest, then run finish." : "Work may go on."}\n${usageLine(s)}`;
};

cmd.unmute = (s, opt) => {
  const [raw, said] = need(opt, "element", "user-said");
  const element = elementKey(raw);
  if (!s.muted[element]) usage(`${element} is not muted`);
  delete s.muted[element];
  s.findings.forEach((f) => { if (f.element === element) f.element = `${element} (before the user decided)`; });
  s.approvals.push({ code: "unmute", element, said, at: new Date().toISOString() });
  return `${element} can be reviewed again.`;
};

cmd.parallel = (s, opt) => {
  const [to, said] = need(opt, "to", "user-said");
  const n = count(to, "--to");
  if (n > MAX_PARALLEL) usage(`more than ${MAX_PARALLEL} agents at once is not supported: results get worse and cost goes up`);
  s.limits.parallel = n;
  s.approvals.push({ code: "parallel", decision: String(n), said, at: new Date().toISOString() });
  return `Up to ${n} agent(s) may work at once.`;
};

cmd.finish = (s, opt) => {
  mayWork(s);
  if (outAgents(s).length) blocked(`${outAgents(s).map((a) => a.id).join(", ")} is still working.`);
  if (s.status === "wrapping") for (const t of Object.values(s.tasks)) if (t.state === "planned") { t.state = "dropped"; t.dropped = "not started before wrapping up"; }
  const open = Object.entries(s.tasks).filter(([, t]) => ["active", "planned"].includes(t.state)).map(([id]) => id);
  if (open.length) blocked(`merge or drop these first: ${open.join(", ")}`);
  if (dirty(ROOT)) blocked("the main folder has unsaved changes.");
  let where = `The result is on branch ${s.integration}.`;
  if (s.base !== s.integration) {
    if (opt.adopt) {
      git(["switch", s.base], ROOT);
      if (git([...commitArgs(ROOT), "merge", "--no-ff", "-m", `Swarm It: ${s.goal}`, s.integration], ROOT, { ok: true }) === null) {
        git(["merge", "--abort"], ROOT, { ok: true });
        git(["switch", s.integration], ROOT);
        blocked(`${s.base} changed in the meantime and clashes with the new work.`);
      }
      git(["branch", "-d", s.integration], ROOT, { ok: true });
      where = `The result is now on the user's branch ${s.base}.`;
    } else where += ` The user's branch ${s.base} is unchanged. Ask whether they want the result there: finish --adopt, or finish --keep-separate.`;
  }
  s.status = s.base === s.integration || opt.adopt || opt["keep-separate"] ? "finished" : "wrapping";
  return `${where}\n\n${cmd.report(s)}`;
};

cmd.status = (s) => {
  const out = [`Goal: ${s.goal}`, `State: ${s.status}, size ${s.size}`, `Used: ${usageLine(s)}`, `Check command: ${s.verify || "(not set)"}`];
  for (const [id, t] of Object.entries(s.tasks)) {
    const who = busy(s, id).map((a) => `${a.id} ${a.role}`).join(", ");
    const r = t.rounds.at(-1);
    out.push(`  ${id} ${t.state}: ${t.title}${r ? `, review ${r.n} ${r.state}` : ""}${who ? `, ${who} working` : ""}`);
  }
  if (Object.keys(s.muted).length) out.push(`Muted: ${Object.keys(s.muted).join(", ")}`);
  if (s.status === "stopped") out.push("", stopText(s));
  return out.join("\n");
};

cmd.report = (s) => {
  const by = (st) => Object.entries(s.tasks).filter(([, t]) => t.state === st);
  const f = (st) => s.findings.filter((x) => x.status === st && !x.task.startsWith("earlier:"));
  const block = (name, rows) => (rows.length ? [`${name}:`, ...rows.map((r) => `  ${r}`)] : []);
  return [
    `Goal: ${s.goal}`, `Used: ${usageLine(s)}`,
    ...block("Built", by("merged").map(([id, t]) => `${id} ${t.title}`)),
    ...block("Left out", by("dropped").map(([id, t]) => `${id} ${t.title} (${t.dropped})`)),
    ...block("Versions", s.versions.map((v) => `${v.name} ${v.note}`)),
    ...block("Ignored because reviewers reversed themselves", Object.entries(s.muted).map(([e, m]) => `${e}: ${m.reason}`)),
    ...block("Accepted by the user with known problems", f("accepted").map((x) => showFinding(x).trim())),
    ...block("Dismissed by the coordinator", f("dismissed").map((x) => `${x.id} ${x.element}: ${x.dismissed}`)),
    ...block("Ideas for later", f("deferred").map((x) => `${x.element}: ${x.want}`)),
    ...block("Stops and decisions", s.approvals.map((a) => `${a.code}: ${a.decision || a.element} ("${a.said}")`)),
  ].join("\n");
};

// ---------- main ----------
function main() {
  const { pos, opt } = parse(process.argv.slice(2));
  const name = pos[0];
  if (!name || name === "help" || opt.help) { console.log(HELP); return 0; }
  if (!Object.hasOwn(cmd, name)) usage(`unknown command ${name}. Try: help`);
  if (name === "init") { console.log(cmd.init(null, opt)); return 0; }
  if (!locate()) blocked("Swarm It has not been set up here. Run `init` first.");
  return withLock(() => {
    const s = load();
    tick(s);
    try { console.log(cmd[name](s, opt, pos)); return 0; } finally { save(s); }
  });
}
try { process.exitCode = main(); } catch (e) {
  if (!(e instanceof Exit)) throw e;
  console.log(e.message);
  process.exitCode = e.code;
}
