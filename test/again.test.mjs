import assert from "node:assert/strict";
import { test } from "node:test";
import { canTry, mark, refused, whatIsKept } from "../again.js";
import { read } from "../github.js";
import { answer, pull, rule, wish } from "./shop.mjs";

const pr = read(answer({ mine: [pull(12, { wishes: [wish("w")] })] })).prs[0];
const event = { key: "changes w", at: 5, isStranger: false };
const send = (text = "Look") => ({ kind: "send", workspace: null, text });
const entry = (of, steps) => ({ kind: of.when.kind, steps, again: whatIsKept(of, { pr, event }) });

test("only a step that was surely not done, for a reason that can be over, can be tried again", () => {
  const of = rule("changes", { then: [send()] });
  const can = (step) => canTry(entry(of, [{ kind: "send", ...step }]), of);
  for (const why of ["notFree", "notOpen", "nobody", "noWorkspace", "agentGone", "noStart", "login", "unasked", "noStore"]) assert.equal(can({ why }), true, why);
  for (const why of ["saidNo", "unsure", "stopped", "over", "gone", "labels", "stranger", "noSuchLabel", "noRuns", "refused", "often", "words", "longText", "branch", "notYours", "app", "later"]) assert.equal(can({ why }), false, why);
  assert.deepEqual([can({ did: "done" }), can({ waits: true }), can({})], [false, false, false]);
});

test("what the app says: a passing reason, one that nobody knows, and all the others", () => {
  const of = rule("changes", { then: [send()] });
  const got = (said) => { const step = refused(said); return [step.why, canTry(entry(of, [{ kind: "send", ...step }]), of)]; };
  for (const said of ["there is no such terminal", "the terminal is gone", "there is no agent in this terminal", "too many lines and starts wait already", "the agent was not started: tool_missing", "there is no such workspace", "no more than 20 lines an hour go without being seen first", "3 agents that mods started are open, and no more may be"]) assert.deepEqual(got(said), ["app", true], said);
  assert.deepEqual(got("nobody knows whether the agent was started"), ["unsure", false]);
  assert.deepEqual(got("the person said no"), ["saidNo", false]);
  assert.deepEqual(got("the agent was not free in time"), ["notFree", true]);
  assert.deepEqual([got("the line is empty"), got("something new")], [["app", false], ["app", false]]);
});

test("what was done counts only for the steps it was done for", () => {
  const of = rule("changes", { then: [{ kind: "tell" }, send()] });
  const half = entry(of, [{ kind: "tell", did: "done" }, { kind: "send", why: "notFree" }]);
  assert.equal(canTry(half, of), true);
  assert.equal(canTry(half, { ...of, then: [send("Other"), send()] }), false);
  // Nothing was done yet: the rule as it is now can run.
  const none = entry(of, [{ kind: "tell" }, { kind: "send", why: "nobody" }]);
  assert.equal(canTry(none, { ...of, then: [send("Other")] }), true);
  assert.equal(canTry(none, { ...of, then: [] }), false);
  for (const more of [{ when: { ...of.when, kind: "comment" } }, { login: "elif" }]) assert.equal(canTry(none, { ...of, ...more }), false);
  assert.equal(canTry(none, undefined), false);
});

test("an entry that lacks what is needed, or is broken, cannot be tried", () => {
  const of = rule("changes", { then: [send()] });
  const { again, ...old } = entry(of, [{ kind: "send", why: "notFree" }]);
  for (const broken of [undefined, null, 5, {}, { ...again, event: null }, { ...again, pr: null }, { ...again, pr: { repository: "x;y", number: 1 } }]) assert.equal(canTry({ ...old, again: broken }, of), false);
  assert.equal(canTry({ ...old, again }, of), true);
});

test("what is kept is small, holds no text, and two orders of steps are not the same", () => {
  const of = rule("changes", { then: [send("x".repeat(3000)), { kind: "tell" }] });
  assert.ok(JSON.stringify(whatIsKept(of, { pr, event })).length < 400);
  assert.doesNotMatch(JSON.stringify(whatIsKept(of, { pr, event })), /xxx|Ignore/);
  assert.notEqual(mark(of.then), mark([...of.then].reverse()));
  assert.equal(mark(of.then), mark(structuredClone(of.then)));
});
