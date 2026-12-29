import assert from "node:assert/strict";
import { test } from "node:test";
import { eventsOf, finished, fits, look, newest, onlyOften, waited } from "../events.js";
import { read } from "../github.js";
import { NOW, ago, answer, approval, comment, oid, pull, request, rule, stranger, wish } from "./shop.mjs";

const one = (more, number = 12) => read(answer({ mine: [pull(number, more)] })).prs[0];
const keys = (of, more) => eventsOf(of, one(more)).map((event) => event.key);
const minutes = (n) => NOW - n * 60000;

test("each kind has its own event, named by what makes it one of its kind", () => {
  assert.deepEqual(keys(rule("requested"), { by: "elif", requests: [request("a", 9), request("b", 2)] }), ["requested b"]);
  assert.deepEqual(keys(rule("changes"), { wishes: [wish("a"), wish("b")] }), ["changes a", "changes b"]);
  assert.deepEqual(keys(rule("comment"), { comments: [comment("a")] }), ["comment a"]);
  assert.deepEqual(keys(rule("opened"), {}), ["opened"]);
  assert.deepEqual(keys(rule("merged"), { state: "MERGED", mergedAt: ago(3) }), ["merged"]);
  assert.deepEqual(keys(rule("merged"), {}), []);
  assert.deepEqual(keys(rule("failed"), { checks: "FAILURE" }), [`failed ${oid(1)}`]);
  assert.deepEqual(keys(rule("failed"), { checks: "ERROR" }), [`failed ${oid(1)}`]);
  assert.deepEqual(keys(rule("passed"), { checks: "SUCCESS" }), [`passed ${oid(1)}`]);
  for (const checks of ["PENDING", "EXPECTED", null]) assert.deepEqual([...keys(rule("failed"), { checks }), ...keys(rule("passed"), { checks })], []);
  // What happened to a merged one is over, but for the merging.
  for (const kind of ["requested", "changes", "comment", "opened", "failed"]) assert.deepEqual(keys(rule(kind), { state: "MERGED", mergedAt: ago(1), checks: "FAILURE", requests: [request("a")], wishes: [wish("a")], comments: [comment("a")] }), [], kind);
});

test("approvals: reached with the last one that was missing, for this commit only", () => {
  const more = { approvals: [approval("elif", 9), approval("can", 4), approval("ada", 1, oid(7))] };
  const [event, ...others] = eventsOf(rule("approvals"), one(more));
  assert.deepEqual([event.key, event.at, others], [`approvals 2 ${oid(1)}`, minutes(4), []]);
  assert.deepEqual(keys(rule("approvals", { when: { count: 3 } }), more), []);
});

test("where a rule holds: repository, whose, and labels in any case", () => {
  const own = one({ labels: ["Ready"] });
  const theirs = one({ by: "elif", repository: "elif/till" });
  const does = (where, pr = own, kind = "failed") => fits(rule(kind, { where }), pr);
  assert.deepEqual([does({}), does({ repositories: ["deniz/shop"] }), does({ repositories: ["elif/till"] })], [true, true, false]);
  assert.deepEqual([does({ whose: "mine" }), does({ whose: "others" }), does({ whose: "mine" }, theirs), does({ whose: "others" }, theirs)], [true, false, false, true]);
  assert.deepEqual([does({ with: "ready" }), does({ with: "CI:full" }), does({ without: "READY" }), does({ without: "CI:full" })], [true, false, false, true]);
  // Of several, one is enough: to run, and to be left out.
  const several = one({ labels: ["Ready", "bug"] });
  assert.deepEqual([["ready", "CI:full"], ["CI:full", "wip"], []].map((names) => does({ with: names }, several)), [true, false, true]);
  assert.deepEqual([["wip", "BUG"], ["CI:full", "wip"], []].map((names) => does({ without: names }, several)), [false, true, true]);
  assert.deepEqual([does({ with: ["ready"], without: ["bug"] }, several), does({ with: undefined, without: [null, " "] }, several)], [false, true]);
  // Whatever stands there: one is asked for others' and comments count on one's own.
  assert.deepEqual([does({ whose: "mine" }, theirs, "requested"), does({ whose: "others" }, own, "comment")], [true, true]);
});

// ---- once ----

const looks = (of, memory, prs, more = {}) => look({ rules: [of], prs, memory, now: NOW, caused: {}, ...more });
const ran = (result) => result.runs.map(({ event, pr }) => `${pr.number} ${event.key}`);
const known = (of, prs = []) => looks(of, {}, prs).memory;

test("what was there when a rule was made or turned on is no event, and what comes then is one, once", () => {
  const of = rule("changes");
  const first = looks(of, {}, [one({ wishes: [wish("a", 1)] })]);
  assert.deepEqual(ran(first), []);
  const next = looks(of, first.memory, [one({ wishes: [wish("a", 1), wish("b", 0)] })]);
  assert.deepEqual(ran(next), ["12 changes b"]);
  assert.deepEqual(ran(looks(of, next.memory, [one({ wishes: [wish("a", 1), wish("b", 0)] })])), []);
});

test("the memory goes through a restart, and it stays small", () => {
  const of = rule("changes");
  const after = looks(of, known(of), [one({ wishes: [wish("a")] })]);
  const kept = JSON.parse(JSON.stringify(after.memory));
  assert.deepEqual(ran(looks(of, kept, [one({ wishes: [wish("a")] })])), []);
  // After a week of nobody seeing it, it is too old to run anyway.
  const later = look({ rules: [of], prs: [], memory: kept, now: NOW + 8 * 24 * 3600000, caused: {} });
  assert.deepEqual(Object.keys(later.memory[of.id]), []);
  // A rule that is gone leaves nothing behind.
  assert.deepEqual(look({ rules: [], prs: [], memory: kept, now: NOW, caused: {}, all: [] }).memory, {});
});

test("what happened meanwhile runs only if it is younger than an hour", () => {
  const of = rule("changes", { since: minutes(600) });
  const result = looks(of, known(of), [one({ wishes: [wish("old", 61), wish("young", 59)] })]);
  assert.deepEqual(ran(result), ["12 changes young"]);
  assert.deepEqual(ran(looks(of, result.memory, [one({ wishes: [wish("old", 61), wish("young", 59)] })])), []);
});

test("one that comes into view later brings nothing from before the rule", () => {
  const of = rule("approvals", { since: minutes(10) });
  assert.deepEqual(ran(looks(of, known(of), [one({ approvals: [approval("elif", 20), approval("can", 15)] })])), []);
  assert.deepEqual(ran(looks(of, known(of), [one({ approvals: [approval("elif", 20), approval("can", 5)] })])), [`12 approvals 2 ${oid(1)}`]);
});

test("a new commit is a new event for checks and approvals", () => {
  const of = rule("failed");
  const first = looks(of, known(of), [one({ checks: "FAILURE" })]);
  assert.equal(ran(first).length, 1);
  assert.deepEqual(ran(looks(of, first.memory, [one({ checks: "PENDING" })])), []);
  assert.deepEqual(ran(looks(of, first.memory, [one({ checks: "FAILURE" })])), []);
  assert.deepEqual(ran(looks(of, first.memory, [one({ checks: "FAILURE", headRefOid: oid(2) })])), [`12 failed ${oid(2)}`]);
});

test("checks have passed when they are still so the next time: the others may not have begun", () => {
  const of = rule("passed");
  const first = looks(of, known(of, [one({ checks: "PENDING" })]), [one({ checks: "SUCCESS" })]);
  assert.deepEqual(ran(first), []);
  assert.deepEqual(ran(looks(of, first.memory, [one({ checks: "PENDING" })])), []);
  const again = looks(of, looks(of, first.memory, [one({ checks: "PENDING" })]).memory, [one({ checks: "SUCCESS" })]);
  assert.deepEqual(ran(again), []);
  const second = looks(of, again.memory, [one({ checks: "SUCCESS" })]);
  assert.deepEqual(ran(second), [`12 passed ${oid(1)}`]);
  assert.deepEqual(ran(looks(of, second.memory, [one({ checks: "SUCCESS" })])), []);
  // What had passed before the rule was made never becomes an event.
  const there = looks(of, known(of, [one({ checks: "SUCCESS" })]), [one({ checks: "SUCCESS" })]);
  assert.deepEqual([ran(there), ran(looks(of, there.memory, [one({ checks: "SUCCESS" })]))], [[], []]);
});

test("a label that comes later does not make an event out of what was over", () => {
  const of = rule("changes", { where: { with: "ready" } });
  const first = looks(of, known(of), [one({ wishes: [wish("a")] })]);
  assert.deepEqual(ran(first), []);
  assert.deepEqual(ran(looks(of, first.memory, [one({ wishes: [wish("a")], labels: ["ready"] })])), []);
});

// ---- circles ----

test("checks that a rule started again are no event, for any rule", () => {
  const caused = { [`deniz/shop#12 ${oid(1)}`]: NOW };
  for (const kind of ["failed", "passed"]) {
    const of = rule(kind);
    const prs = [one({ checks: kind === "failed" ? "FAILURE" : "SUCCESS" })];
    const first = looks(of, known(of), prs, { caused });
    assert.deepEqual([ran(first), ran(looks(of, first.memory, prs, { caused }))], [[], []], kind);
  }
  const of = rule("failed");
  assert.equal(ran(looks(of, known(of), [one({ checks: "FAILURE", headRefOid: oid(2) })], { caused })).length, 1);
});

test("ten times an hour, then no more", () => {
  const times = (n, ago_) => Array.from({ length: n }, () => minutes(ago_));
  assert.deepEqual([onlyOften(times(9, 5), NOW), onlyOften(times(10, 5), NOW), onlyOften(times(10, 61), NOW)], [true, false, true]);
});

// ---- strangers ----

test("people from outside are left out of what does more than tell, and counted", () => {
  const send = [{ kind: "send", workspace: null, text: "Look" }];
  const prs = [one({ ...stranger, wishes: [wish("a")] })];
  const run = (more) => { const of = rule("changes", more); const got = looks(of, known(of), prs); return [ran(got).length, got.left[of.id] ?? 0]; };
  assert.deepEqual(run({ then: send }), [0, 1]);
  assert.deepEqual(run({ then: [{ kind: "add", label: "x" }] }), [0, 1]);
  assert.deepEqual(run({}), [1, 0]);
  assert.deepEqual(run({ then: send, where: { strangers: true } }), [1, 0]);
  const of = rule("changes", { then: send });
  const first = looks(of, known(of), prs);
  assert.deepEqual(first.out.map(({ rule: one, pr, event }) => [one.id, pr.number, event.key]), [[of.id, 12, "changes a"]]);
  assert.deepEqual(looks(of, first.memory, prs).out, []);
});

test("a fork stays from outside in a private repository, also where a person of the team comments on it", () => {
  const then = [{ kind: "send", workspace: null, text: "Look" }];
  const of = rule("changes", { then });
  const run = (more) => ran(looks(of, known(of), [one({ isPrivate: true, by: "can", wishes: [wish("a", 1, "elif", "CONTRIBUTOR")], ...more })])).length;
  assert.deepEqual([run({ authorAssociation: "CONTRIBUTOR" }), run({ isCrossRepository: true })], [1, 0]);
});

test("on one's own it is whoever wrote the comment or the review", () => {
  const send = [{ kind: "send", workspace: null, text: "Look" }];
  for (const [kind, more] of [["comment", { comments: [comment("a", 1, "somebody", "NONE")] }], ["changes", { wishes: [wish("a", 1, "somebody", "CONTRIBUTOR")] }]]) {
    const of = rule(kind, { then: send });
    assert.deepEqual(ran(looks(of, known(of), [one(more)])), [], kind);
  }
});

// ---- trying ----

test("to try a rule the newest one that fits is taken, first one where it would run", () => {
  const of = rule("failed", { where: { whose: "mine" } });
  const prs = read(answer({ mine: [pull(3), pull(9, { checks: "FAILURE" }), pull(5, { checks: "FAILURE" }), pull(1, { by: "elif", checks: "FAILURE" })] })).prs;
  assert.deepEqual([newest(of, prs).pr.number, newest(of, prs).isEvent], [5, true]);
  assert.deepEqual([newest(of, [prs[0]]).pr.number, newest(of, [prs[0]]).isEvent], [3, false]);
  assert.equal(newest(of, []), null);
});

// ---- agents ----

const terminal = (more) => ({ id: "t1", name: "api", workspace: "shop", agent: "Demo Agent", state: "working", since: minutes(3), ...more });
const step = (was, now, given = {}, at = NOW) => finished(was && new Map([["t1", was]]), [terminal(now)], given, at);

test("an agent has finished when it worked before and does not any more", () => {
  for (const [was, state, is] of [["working", "done", true], ["working", "quiet", true], ["background", "done", true], ["working", "background", false], ["working", "waiting", false], ["quiet", "done", false], ["done", "quiet", false]]) {
    assert.equal(step(was, { state }).ended.length, is ? 1 : 0, `${was} ${state}`);
  }
  // The first look is how things were.
  assert.deepEqual(finished(null, [terminal({ state: "done" })], {}, NOW).ended, []);
  assert.deepEqual(step("working", { state: "quiet", agent: null }).ended, []);
});

test("the end of the work that a rule gave is no event, the next one is", () => {
  const given = { t1: { until: NOW + 30000, hasBegun: false } };
  const works = step("quiet", { state: "working" }, given);
  assert.equal(works.given.t1.hasBegun, true);
  const ends = step("working", { state: "done" }, works.given);
  assert.deepEqual([ends.ended.length, ends.given], [0, {}]);
  assert.equal(step("working", { state: "done" }, ends.given).ended.length, 1);
  // It waits for an answer in between, and goes on.
  const waits = step("working", { state: "waiting" }, works.given);
  assert.equal(waits.given.t1.hasBegun, true);
  // It never went to work: what the person gives it later is theirs.
  assert.deepEqual(step("quiet", { state: "quiet" }, given, NOW + 120000).given, {});
  assert.deepEqual(finished(new Map(), [], works.given, NOW).given, {}, "a terminal that is gone");
});

test("an agent that waits, once for each time it waits, and only as long as was asked for", () => {
  const of = rule("waited", { since: minutes(60) });
  const wait = (since, memory, given = {}) => waited({ rules: [of], terminals: [terminal({ state: "waiting", since })], memory, given, now: NOW });
  const base = waited({ rules: [of], terminals: [], memory: {}, given: {}, now: NOW }).memory;
  assert.equal(wait(minutes(4), base).runs.length, 0);
  const run = wait(minutes(6), base);
  assert.deepEqual(run.runs.map((one) => one.terminal.name), ["api"]);
  assert.equal(wait(minutes(6), run.memory).runs.length, 0);
  assert.equal(wait(minutes(5.5), run.memory).runs.length, 1);
  // It waited before the rule was made; nobody knows since when; it is long ago.
  assert.equal(wait(minutes(6), {}).runs.length, 0);
  assert.equal(wait(null, base).runs.length, 0);
  assert.equal(wait(minutes(70), base).runs.length, 0);
});

test("one that waits with the work of a rule is told of, and starts nothing", () => {
  const given = { t1: { until: minutes(9), hasBegun: true } };
  const run = (then) => {
    const of = rule("waited", { then });
    return waited({ rules: [of], terminals: [terminal({ state: "waiting", since: minutes(6) })], memory: { [of.id]: {} }, given, now: NOW }).runs.length;
  };
  assert.deepEqual([run([{ kind: "tell" }]), run([{ kind: "send", workspace: null, text: "x" }])], [1, 0]);
});
