// Run with: node --test tests/swarm.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync, spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("../skills/swarm-it/scripts/swarm.mjs", import.meta.url));

function project({ size = "small", existing = false } = {}) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "swarm-")));
  const env = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null" };
  const p = {
    dir,
    git: (args, cwd = dir) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd, encoding: "utf8", env, stdio: "pipe" }).trim(),
    run: (args, want = 0, cwd = dir) => {
      const r = spawnSync("node", [SCRIPT, ...args], { cwd, encoding: "utf8", env });
      assert.equal(r.status, want, `${args.join(" ")}\n${r.stdout}${r.stderr}`);
      return r.stdout;
    },
    wt: (id) => path.join(dir, ".swarm", "worktrees", id),
    write: (id, file, text) => {
      const f = path.join(id ? p.wt(id) : dir, file);
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, text);
      if (id) { p.git(["add", "-A"], p.wt(id)); p.git(["commit", "-m", `edit ${file}`], p.wt(id)); }
    },
    task: (id, owns, deps) => p.run(["task", "add", "--id", id, "--title", id, "--owns", owns, ...(deps ? ["--deps", deps] : [])]),
    find: (id, element, want, { severity = "should", aspect = "height", exit = 0, extra = [] } = {}) =>
      p.run(["review", "add", "--task", id, "--element", element, "--aspect", aspect, "--want", want, "--severity", severity, "--why", "because", ...extra], exit),
    reviewed: (id) => { p.run(["check", "--task", id]); p.run(["review", "open", "--task", id]); p.run(["review", "close", "--task", id]); },
  };
  if (existing) { p.git(["init", "-b", "main"]); p.write(null, "old.txt", "old"); p.git(["add", "-A"]); p.git(["commit", "-m", "old"]); }
  p.run(["init", "--goal", "a game", "--size", size, ...(["large", "mega"].includes(size) ? ["--user-said", "go big"] : [])]);
  p.run(["config", "--verify", 'node -e "process.exit(require(\'fs\').existsSync(\'broken\')?1:0)"']);
  return p;
}

test("a full run: worktree, review, merge, version, restore, finish", () => {
  const p = project();
  p.task("T0", "src/**");
  p.run(["start", "--task", "T0"]);
  p.run(["launch", "--role", "builder", "--task", "T0"]);
  p.write("T0", "src/a.js", "1");
  p.run(["check", "--task", "T0"], 2); // builder has not returned
  p.run(["return", "--agent", "A1", "--result", "ok"]);
  p.run(["merge", "--task", "T0"], 2); // nobody reviewed it
  p.reviewed("T0");
  p.run(["merge", "--task", "T0"]);
  assert.equal(fs.readFileSync(path.join(p.dir, "src/a.js"), "utf8"), "1");
  assert.ok(!fs.existsSync(p.wt("T0")));
  p.run(["release", "--note", "first playable"]);

  p.task("T1", "src/**", "T0");
  p.run(["start", "--task", "T1"]);
  p.write("T1", "src/b.js", "2");
  p.reviewed("T1");
  p.run(["merge", "--task", "T1"]);
  p.run(["release", "--note", "more"]);
  const before = p.git(["rev-parse", "HEAD"]);
  p.run(["restore", "--to", "v0.1"]);
  assert.ok(!fs.existsSync(path.join(p.dir, "src/b.js")));
  p.git(["merge-base", "--is-ancestor", before, "HEAD"]); // nothing erased
  assert.match(p.run(["finish"]), /Built/);
  p.run(["launch", "--role", "scout"], 2);
  p.run(["init", "--goal", "next", "--size", "solo"]); // a new run may follow
});

test("reversed advice mutes the element for good, also in later tasks and runs", () => {
  const p = project();
  p.task("T0", "src/**");
  p.run(["start", "--task", "T0"]);
  p.write("T0", "src/p.js", "1");
  p.run(["check", "--task", "T0"]);
  p.run(["review", "open", "--task", "T0"]);
  p.find("T0", "src/p.js#jump", "higher");
  assert.match(p.run(["review", "close", "--task", "T0"]), /needs fixes/);
  p.write("T0", "src/p.js", "2");
  p.run(["check", "--task", "T0"]);
  p.run(["review", "open", "--task", "T0"]);
  assert.match(p.find("T0", "./src/p.js:12#jump", "Lower", { aspect: "Height" }), /FLIP/);
  assert.match(p.find("T0", "src/p.js#jump", "rename it", { aspect: "name", severity: "blocker" }), /IGNORED/);
  assert.match(p.run(["review", "close", "--task", "T0"]), /passed/);
  p.run(["merge", "--task", "T0"]);

  p.task("T1", "src/**");
  p.run(["start", "--task", "T1"]);
  p.write("T1", "src/q.js", "1");
  p.run(["check", "--task", "T1"]);
  p.run(["review", "open", "--task", "T1"]);
  assert.match(p.find("T1", "src/p.js#jump", "higher"), /IGNORED/);
  p.run(["review", "close", "--task", "T1"]);
  p.run(["merge", "--task", "T1"]);
  assert.match(p.run(["finish"]), /reversed themselves/);
  p.run(["init", "--goal", "next", "--size", "solo"]);
  assert.match(p.run(["review", "keys"]), /MUTED[^\n]*\n {2}src\/p\.js#jump/);
  p.run(["unmute", "--element", "src/p.js#jump", "--user-said", "make it higher"]);
  assert.doesNotMatch(p.run(["review", "keys"]), /MUTED[^\n]*\n {2}src\/p\.js#jump/);
});

test("--reverses mutes even when the wording differs; a repeated wish is not a flip", () => {
  const p = project();
  p.task("T0", "src/**");
  p.run(["start", "--task", "T0"]);
  p.write("T0", "src/p.js", "1");
  p.run(["check", "--task", "T0"]);
  p.run(["review", "open", "--task", "T0"]);
  p.find("T0", "src/p.js#jump", "split in two", { aspect: "structure" });
  assert.match(p.find("T0", "src/p.js#jump", "Split in two.", { aspect: "structure" }), /F1 is open/);
  assert.match(p.find("T0", "src/p.js#jump", "one function", { aspect: "size", extra: ["--reverses", "F1"] }), /FLIP/);
  assert.match(p.run(["review", "close", "--task", "T0"]), /passed/);
});

test("the review loop stops at the limit, freezes spending, and needs the user", () => {
  const p = project();
  p.task("T0", "src/**");
  p.run(["start", "--task", "T0"]);
  for (let i = 1; i <= 3; i++) {
    p.write("T0", "src/p.js", String(i));
    p.run(["check", "--task", "T0"]);
    p.run(["review", "open", "--task", "T0"]);
    p.find("T0", `src/p.js#thing${i}`, "x", { severity: "blocker" });
    p.run(["review", "close", "--task", "T0"], i === 3 ? 3 : 0);
  }
  assert.match(p.run(["launch", "--role", "scout"], 3), /STOP \(rounds, T0\)/);
  p.run(["task", "add", "--id", "T9", "--title", "x", "--owns", "x"], 3);
  p.run(["merge", "--task", "T0"], 3);
  p.run(["approve", "--decision", "continue"], 1); // needs the user's words
  p.run(["approve", "--decision", "accept", "--user-said", "fine as it is"]);
  p.run(["merge", "--task", "T0"]);
  assert.match(p.run(["finish"]), /known problems/);
});

test("later rounds only take blockers as new points; nits never hold up a merge", () => {
  const p = project();
  p.task("T0", "src/**");
  p.run(["start", "--task", "T0"]);
  p.write("T0", "src/p.js", "1");
  p.run(["check", "--task", "T0"]);
  p.run(["review", "open", "--task", "T0"]);
  p.find("T0", "src/p.js#a", "x", { severity: "blocker" });
  p.run(["review", "close", "--task", "T0"]);
  p.write("T0", "src/p.js", "2");
  p.run(["check", "--task", "T0"]);
  p.run(["review", "open", "--task", "T0"]);
  assert.match(p.find("T0", "src/p.js#b", "x"), /noted for later/);
  assert.match(p.find("T0", "src/p.js#c", "x", { severity: "nit" }), /noted for later/);
  assert.match(p.run(["review", "close", "--task", "T0"]), /passed/);
});

test("code that returns to an earlier state is a loop; so is the same problem three times", () => {
  const p = project();
  p.task("T0", "src/**");
  p.run(["start", "--task", "T0"]);
  p.write("T0", "src/p.js", "1");
  p.run(["check", "--task", "T0"]);
  p.run(["review", "open", "--task", "T0"]);
  p.find("T0", "src/p.js#a", "x");
  p.run(["review", "close", "--task", "T0"]);
  p.write("T0", "src/p.js", "2");
  p.write("T0", "src/p.js", "1");
  p.run(["check", "--task", "T0"]);
  assert.match(p.run(["review", "open", "--task", "T0"], 3), /circles/);

  const q = project();
  q.task("T0", "src/**");
  q.run(["start", "--task", "T0"]);
  for (let i = 1; i <= 3; i++) {
    q.write("T0", "src/p.js", String(i));
    q.run(["check", "--task", "T0"]);
    q.run(["review", "open", "--task", "T0"]);
    q.find("T0", "src/p.js#a", "x", { exit: i === 3 ? 3 : 0 });
    if (i < 3) q.run(["review", "close", "--task", "T0"]);
  }
});

test("too many agents: waits at the parallel limit, stops at the launch limit", () => {
  const p = project({ size: "solo" });
  p.run(["launch", "--role", "scout"]);
  assert.match(p.run(["launch", "--role", "scout"], 2), /already working/);
  p.run(["return", "--agent", "A1", "--result", "ok"]);
  for (let i = 2; i <= 6; i++) { p.run(["launch", "--role", "scout"]); p.run(["return", "--agent", `A${i}`, "--result", "ok"]); }
  assert.match(p.run(["launch", "--role", "scout"], 3), /all 6 agent launches/);
  p.run(["parallel", "--to", "7", "--user-said", "more"], 1);
  p.run(["approve", "--decision", "continue", "--user-said", "go on"]);
  for (let i = 7; i <= 9; i++) { p.run(["launch", "--role", "scout"]); p.run(["return", "--agent", `A${i}`, "--result", "ok"]); }
  p.run(["launch", "--role", "scout"], 3);
  p.run(["approve", "--decision", "finish", "--user-said", "stop"]);
  p.run(["launch", "--role", "scout"], 2);
  p.run(["finish"]);
});

test("three failing agents, failing checks, a too large plan, time and tokens all stop", () => {
  const p = project();
  for (let i = 1; i <= 3; i++) { p.run(["launch", "--role", "scout"]); p.run(["return", "--agent", `A${i}`, "--result", "fail"], i === 3 ? 3 : 0); }
  p.run(["approve", "--decision", "continue", "--user-said", "try again"]);
  p.run(["launch", "--role", "scout"]);
  p.run(["return", "--agent", "A4", "--result", "fail"]);
  p.task("T0", "**");
  p.run(["start", "--task", "T0"]);
  p.write("T0", "broken", "1");
  p.run(["check", "--task", "T0"], 2);
  p.run(["check", "--task", "T0"], 2);
  p.run(["check", "--task", "T0"], 3);
  p.run(["approve", "--decision", "drop", "--user-said", "leave it"]);
  for (let i = 1; i <= 5; i++) p.task(`P${i}`, `d${i}/`);
  p.run(["task", "add", "--id", "P6", "--title", "x", "--owns", "x"], 3);
  p.run(["approve", "--decision", "continue", "--user-said", "ok"]);

  const file = path.join(p.dir, ".git/swarm-it/state.json");
  const s = JSON.parse(fs.readFileSync(file, "utf8"));
  s.used.ms = 121 * 60e3;
  fs.writeFileSync(file, JSON.stringify(s));
  assert.match(p.run(["launch", "--role", "scout"], 3), /minutes/);
  p.run(["approve", "--decision", "continue", "--user-said", "ok"]);
  p.run(["launch", "--role", "scout"]);

  const q = fs.mkdtempSync(path.join(os.tmpdir(), "swarm-"));
  p.run(["init", "--goal", "g", "--size", "solo", "--max-tokens", "100"], 0, q);
  p.run(["launch", "--role", "scout"], 0, q);
  p.run(["return", "--agent", "A1", "--result", "ok", "--tokens", "150"], 0, q);
  p.run(["launch", "--role", "scout"], 3, q);
});

test("file ownership: no shared files in parallel, no strays, dependencies wait", () => {
  const p = project();
  p.task("T0", "src/player/**,src/index.js");
  p.task("T1", "src/**");
  p.task("T2", "src/enemy/");
  p.task("T3", "docs/*.md", "T0");
  p.run(["start", "--task", "T0"]);
  assert.match(p.run(["start", "--task", "T1"], 2), /clashes/);
  p.run(["start", "--task", "T2"]);
  assert.match(p.run(["start", "--task", "T3"], 2), /waits for T0/);
  p.write("T2", "src/enemy/deep/x.js", "1");
  p.write("T2", "README.md", "1");
  assert.match(p.run(["check", "--task", "T2"], 2), /does not own: README\.md/);
  p.run(["task", "own", "--id", "T2", "--add", "src/player/a.js"], 2);
  p.run(["task", "own", "--id", "T2", "--add", "README.md"]);
  p.run(["check", "--task", "T2"]);
});

test("a clash with merged work goes back to its builder, then merges without a new review round", () => {
  const p = project();
  p.task("T0", "a.txt");
  p.task("T1", "b.txt");
  p.run(["start", "--task", "T0"]);
  p.run(["start", "--task", "T1"]);
  p.write("T1", "b.txt", "one");
  p.reviewed("T1");
  p.write(null, "b.txt", "main"); // the user edits the main folder
  p.git(["add", "-A"]); p.git(["commit", "-m", "user edit"]);
  assert.match(p.run(["merge", "--task", "T1"], 2), /clashes with merged work in: b\.txt/);
  try { p.git(["merge", "main"], p.wt("T1")); } catch { /* expected conflict */ }
  p.write("T1", "b.txt", "both");
  p.run(["merge", "--task", "T1"]);
  assert.equal(fs.readFileSync(path.join(p.dir, "b.txt"), "utf8"), "both");
  p.write(null, "junk.txt", "unsaved");
  p.write("T0", "a.txt", "1");
  p.reviewed("T0");
  assert.match(p.run(["merge", "--task", "T0"], 2), /unsaved/);
  assert.ok(fs.existsSync(path.join(p.dir, "junk.txt")));
});

test("an existing project: the user's branch is untouched until they adopt the result", () => {
  const p = project({ existing: true });
  assert.equal(p.git(["branch", "--show-current"]), "swarm/integration");
  const main = p.git(["rev-parse", "main"]);
  p.task("T0", "new.txt");
  p.run(["start", "--task", "T0"]);
  p.write("T0", "new.txt", "1");
  p.reviewed("T0");
  p.run(["merge", "--task", "T0"]);
  p.run(["finish"]);
  assert.equal(p.git(["rev-parse", "main"]), main);
  p.run(["finish", "--adopt"]);
  assert.equal(p.git(["branch", "--show-current"]), "main");
  assert.ok(fs.existsSync(path.join(p.dir, "new.txt")));

  p.write(null, "draft.txt", "mine");
  p.run(["init", "--goal", "g", "--size", "solo"], 2);
  p.run(["init", "--goal", "g", "--size", "solo", "--save-existing"]);
  assert.ok(fs.existsSync(path.join(p.dir, "draft.txt")));
});

test("commands work from inside a worktree and refuse nonsense", () => {
  const p = project();
  p.task("T0", "a.txt");
  p.run(["start", "--task", "T0"]);
  assert.match(p.run(["status"], 0, p.wt("T0")), /T0 active/);
  p.run(["init", "--goal", "g", "--size", "solo"], 2);
  p.run(["nope"], 1);
  p.run(["constructor"], 1);
  p.run(["launch", "--role", "king"], 1);
  p.run(["launch", "--role", "reviewer", "--task", "T0"], 2);
});

const scouts = (p, n, from) => { for (let i = 0; i < n; i++) p.run(["launch", "--role", "scout"]); return Array.from({ length: n }, (_, i) => `A${from + i}`); };
const back = (p, ids) => ids.forEach((a) => p.run(["return", "--agent", a, "--result", "ok"]));
const ship = (p, id) => { p.task(id, `${id}/`); p.run(["start", "--task", id]); p.write(id, `${id}/x.js`, id); p.reviewed(id); p.run(["merge", "--task", id]); };

test("a big team needs the user's words, starts small, shows the price, then grows with results", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "swarm-"));
  const p = project({ size: "large" });
  p.run(["init", "--goal", "g", "--size", "mega"], 1, dir);
  scouts(p, 3, 1);
  assert.match(p.run(["launch", "--role", "scout"], 2), /grows as parts are merged/);
  back(p, ["A1", "A2", "A3"]);
  ship(p, "T0");
  assert.match(p.run(["launch", "--role", "scout"], 3), /STOP \(price\)/);
  p.run(["approve", "--decision", "continue", "--user-said", "ok"]);
  for (let i = 1; i < 4; i++) ship(p, `T${i}`);
  scouts(p, 8, 4); // 4 merged parts: all 8 may work
  p.run(["launch", "--role", "scout"], 2);
  assert.match(p.run(["status"]), /8 of 8 agents working/);
});

test("a big team checks in after every instalment", () => {
  const p = project({ size: "large" });
  for (let i = 1; i <= 40; i++) back(p, scouts(p, 1, i));
  assert.match(p.run(["launch", "--role", "scout"], 3), /STOP \(checkpoint\)/);
  p.run(["approve", "--decision", "continue", "--user-said", "ok"]);
  for (let i = 41; i <= 80; i++) back(p, scouts(p, 1, i));
  assert.match(p.run(["launch", "--role", "scout"], 3), /STOP \(launches\)/);
});

test("in a big team a stuck task is parked while others go on; several stuck tasks stop everything", () => {
  const p = project({ size: "large" });
  for (const id of ["T1", "T2", "T3", "T4"]) { p.task(id, `${id}/`); }
  p.run(["config", "--verify", 'node -e "process.exit(require(\'fs\').existsSync(\'T4\')?0:1)"']);
  const fail = (id, last) => {
    p.run(["start", "--task", id]);
    p.write(id, `${id}/x.js`, "1");
    p.run(["check", "--task", id], 2); p.run(["check", "--task", id], 2); p.run(["check", "--task", id], last);
  };
  fail("T1", 4);
  assert.match(p.run(["launch", "--role", "builder", "--task", "T1"], 4), /PARKED/);
  p.run(["start", "--task", "T4"]); p.write("T4", "T4/x.js", "1"); p.reviewed("T4"); // others go on
  fail("T2", 4);
  assert.match(p.run(["status"]), /Waiting for the user/);
  fail("T3", 3);
  p.run(["merge", "--task", "T4"], 3);
  p.run(["approve", "--task", "T1", "--decision", "finish", "--user-said", "x"], 1);
  p.run(["approve", "--task", "T1", "--decision", "drop", "--user-said", "leave it out"]);
  p.run(["merge", "--task", "T4"]);
  p.run(["approve", "--task", "T2", "--decision", "continue", "--user-said", "try again"]);
  p.run(["check", "--task", "T2"]); // T4 brought what was missing
  p.run(["finish"], 2);
  p.run(["task", "drop", "--id", "T2", "--why", "x"]);
  p.run(["task", "drop", "--id", "T3", "--why", "x"]);
  p.run(["finish"]);
});

test("growing a running team, naming a number, and the ceiling of each size", () => {
  const p = project({ size: "solo" });
  p.run(["resize", "--size", "large"], 1);
  p.run(["resize", "--size", "large", "--user-said", "bigger"]);
  p.run(["resize", "--size", "small", "--user-said", "x"], 1);
  p.run(["parallel", "--to", "17", "--user-said", "x"], 1);
  p.run(["parallel", "--to", "12", "--user-said", "12 please"]);
  scouts(p, 12, 1); // no slow start when the user named a number
  p.run(["launch", "--role", "scout"], 2);
  assert.match(p.run(["report"]), /resize: large \("bigger"\)/);
});

test("an overloaded computer gets no more agents, but never blocks a small team", () => {
  process.env.SWARM_TEST_FREE_MEMORY = "5";
  try {
    const q = project({ size: "large" });
    q.run(["parallel", "--to", "10", "--user-said", "10"]);
    scouts(q, 3, 1);
    assert.match(q.run(["launch", "--role", "scout"], 2), /memory is free/);
  } finally { delete process.env.SWARM_TEST_FREE_MEMORY; }
});

test("half of the last ten agents failing stops the team", () => {
  const p = project({ size: "large" });
  for (let i = 1; i <= 10; i++) { p.run(["launch", "--role", "scout"]); p.run(["return", "--agent", `A${i}`, "--result", i % 2 ? "ok" : "fail"], i === 10 ? 3 : 0); }
});

test("a slow check does not hold up other tasks, and its own task is protected meanwhile", async () => {
  const p = project({ size: "team" });
  p.task("T1", "a/"); p.task("T2", "b/");
  p.run(["start", "--task", "T1"]); p.run(["start", "--task", "T2"]);
  p.write("T1", "a/x", "1"); p.write("T2", "b/x", "1");
  p.run(["config", "--verify", 'node -e "setTimeout(()=>{},3000)"']);
  const env = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null" };
  const slow = ["T1", "T2"].map((id) => new Promise((done) => spawn("node", [SCRIPT, "check", "--task", id], { cwd: p.dir, env }).on("close", done)));
  await new Promise((r) => setTimeout(r, 1200));
  const t0 = Date.now();
  p.run(["launch", "--role", "scout"]);
  assert.match(p.run(["launch", "--role", "builder", "--task", "T1"], 2), /still running/);
  assert.ok(Date.now() - t0 < 1500);
  assert.deepEqual(await Promise.all(slow), [0, 0]);
});
