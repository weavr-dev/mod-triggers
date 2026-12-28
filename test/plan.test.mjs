import assert from "node:assert/strict";
import { test } from "node:test";
import { read, readBefore } from "../github.js";
import { eventsOf } from "../events.js";
import { notNow, plan } from "../plan.js";
import { ago, answer, approval, before, oid, pull, rule, stranger, wish } from "./shop.mjs";

const pr = (more, number = 12) => read(answer({ mine: [pull(number, more)] })).prs[0];
const terminal = (id, state, more) => ({ id, name: id, workspace: "Shop", agent: "Demo Agent", state, ...more });
const context = { terminals: [], workspaces: ["Shop", "till"], agents: [{ id: "a1", name: "Demo Agent" }], canStart: true };
const first = (then, what, more) => plan(rule("failed", { then: [then] }), what, { ...context, ...more })[0];
const send = { kind: "send", workspace: null, text: "Look at {address}" };

test("a line goes to the agent in the workspace named like the repository, the one that is free first", () => {
  const terminals = [terminal("waits", "waiting"), terminal("works", "working"), terminal("free", "done"), terminal("none", "done", { agent: null }), terminal("other", "done", { workspace: "till" })];
  const got = first(send, { pr: pr() }, { terminals });
  assert.deepEqual([got.terminal.id, got.text, got.why], ["free", "Look at https://github.com/deniz/shop/pull/12", undefined]);
  assert.equal(first(send, { pr: pr() }, { terminals: terminals.slice(0, 2) }).terminal.id, "works");
  assert.equal(first({ ...send, workspace: "till" }, { pr: pr() }, { terminals }).terminal.id, "other");
  assert.deepEqual([first(send, { pr: pr() }).why, first(send, { pr: pr() }).workspace], ["nobody", "shop"]);
});

test("without a chosen workspace it has to be a repository in which the owner may write", () => {
  const terminals = [terminal("free", "done")];
  const start = { kind: "start", agent: "a1", workspace: null, text: "Look at #{number}" };
  for (const [may, isIt] of [["ADMIN", true], ["MAINTAIN", true], ["WRITE", true], ["TRIAGE", false], ["READ", false], [null, false], ["LATER", false]]) {
    const what = { pr: pr({ repository: "elif/shop", may }) };
    for (const step of [send, start]) {
      assert.equal(first(step, what, { terminals }).why, isIt ? undefined : "notYours", `${step.kind} ${may}`);
      const chosen = first({ ...step, workspace: "Shop" }, what, { terminals });
      assert.deepEqual([chosen.why, chosen.workspace], [undefined, "Shop"], "the owner chose the workspace");
    }
  }
  const got = first(send, { pr: pr({ repository: "elif/shop", may: "READ" }) }, { terminals });
  assert.deepEqual([got.workspace, "text" in got, "terminal" in got], ["elif/shop", false, false]);
});

test("for an agent it is the workspace where it happened", () => {
  const terminals = [terminal("a", "done"), terminal("b", "done", { workspace: "till" })];
  const [got] = plan(rule("finished", { then: [{ ...send, text: "Go on" }] }), { terminal: terminals[1] }, { ...context, terminals });
  assert.equal(got.terminal.id, "b");
});

test("an agent is started in a workspace that is there, with a plain name", () => {
  const start = { kind: "start", agent: "a1", workspace: null, text: "Look at #{number}" };
  const got = first(start, { pr: pr() });
  assert.deepEqual([got.agent, got.workspace, got.name, got.text, got.why], ["a1", "Shop", "shop #12", "Look at #12", undefined]);
  assert.equal(first(start, { pr: pr({ repository: "deniz/books" }) }).why, "noWorkspace");
  assert.equal(first({ ...start, agent: "gone" }, { pr: pr() }).why, "agentGone");
  assert.equal(first(start, { pr: pr() }, { canStart: false }).why, "noStart");
});

const either = { kind: "start", open: true, agent: "a1", workspace: null, text: "Look at #{number}" };
test("an agent that is free there gets the task as a line, and without one a new one starts", () => {
  const all = [terminal("waits", "waiting"), terminal("works", "working"), terminal("back", "background"), terminal("still", "quiet"), terminal("free", "done"), terminal("none", "done", { agent: null }), terminal("other", "done", { workspace: "till" })];
  const who = (terminals, more) => { const { kind, terminal: one, agent, name, why } = first({ ...either, ...more }, { pr: pr() }, { terminals }); return why ?? [kind, one?.id, agent, name].filter(Boolean); };
  const isNew = ["start", "a1", "shop #12"];
  assert.deepEqual(first(either, { pr: pr() }, { terminals: all }), { kind: "send", workspace: "shop", terminal: all[4], text: "Look at #12" });
  assert.deepEqual([who(all.slice(0, 4)), who(all.slice(0, 3))], [["send", "still"], ["send", "back"]]);
  assert.deepEqual([who(all.slice(0, 2)), who([]), who(all.slice(5)), who([terminal("later", "unknown")])], [isNew, isNew, isNew, isNew]);
  assert.deepEqual(who(all, { workspace: "till" }), ["send", "other"]);
  // For the one that is there neither the workspace nor the agent of a new one has to be known.
  assert.deepEqual([who(all, { agent: "gone" }), who([], { agent: "gone" })], [["send", "free"], "agentGone"]);
});

const api = { id: "t9", name: "api", workspace: "till" };
test("the agent that its owner chose gets it, wherever it is and whatever it does", () => {
  const terminals = [terminal("free", "done"), terminal("t9", "working", { name: "api", workspace: "till" })];
  // The repository is somebody else's: the owner named the agent, so nothing goes by the name of it.
  const foreign = { pr: pr({ repository: "elif/shop", may: "READ" }) };
  for (const step of [{ ...send, to: api }, { ...either, to: api }]) {
    for (const what of [{ pr: pr() }, foreign]) {
      const got = first(step, what, { terminals, taken: ["t9"] });
      assert.deepEqual([got.kind, got.terminal?.id, got.workspace, got.why], ["send", "t9", "till", undefined]);
    }
  }
});

test("a chosen agent is known again by its name after it was opened anew, but only in its workspace", () => {
  const who = (terminals) => first({ ...send, to: api }, { pr: pr() }, { terminals }).terminal?.id;
  const named = (id, state, more) => terminal(id, state, { name: "api", workspace: "till", ...more });
  assert.equal(who([named("t1", "done"), named("t9", "working", { name: "renamed" })]), "t9", "the terminal itself comes first");
  assert.equal(who([named("t1", "working"), named("t2", "done")]), "t2", "of two with the name the free one");
  assert.equal(who([named("t1", "done", { workspace: "Shop" })]), undefined);
  assert.equal(who([named("t9", "done", { agent: null })]), undefined, "its agent has ended");
});

test("without the chosen agent a line is not given to another one, and a task goes to a new one", () => {
  const terminals = [terminal("free", "done")];
  const line = first({ ...send, to: api }, { pr: pr() }, { terminals });
  assert.deepEqual([line.why, line.workspace, "terminal" in line], ["notOpen", "api", false]);
  const start = (what, more) => first({ ...either, to: api }, what, { terminals, ...more });
  assert.deepEqual([start({ pr: pr() }).kind, start({ pr: pr() }).agent, start({ pr: pr() }).workspace], ["start", "a1", "Shop"]);
  // The new one goes by the rules for new ones.
  assert.equal(start({ pr: pr({ repository: "elif/shop", may: "READ" }) }).why, "notYours");
  assert.equal(start({ pr: pr() }, { canStart: false }).why, "noStart");
});

test("a task that is too long for a line is not given to another agent than the chosen one", () => {
  const terminals = [terminal("t9", "done", { name: "api", workspace: "till" })];
  assert.equal(first({ ...either, to: api, text: "ş".repeat(2001) }, { pr: pr() }, { terminals }).why, "longText");
});

test("a rule that was made before there was a choice always starts a new one", () => {
  const { open: _, ...old } = either;
  for (const step of [old, { ...either, open: false }]) assert.equal(first(step, { pr: pr() }, { terminals: [terminal("free", "done")] }).kind, "start");
});

test("a text that fits a start and not a line starts a new one", () => {
  const kind = (text) => first({ ...either, text }, { pr: pr() }, { terminals: [terminal("free", "done")] }).kind;
  assert.deepEqual([kind("ş".repeat(2000)), kind("ş".repeat(2001))], ["send", "start"]);
});

test("an agent for which a line is on its way is not free, also when it is of an earlier step", () => {
  const terminals = [terminal("a", "done"), terminal("b", "quiet")];
  const goes = (then, taken) => plan(rule("failed", { then }), { pr: pr() }, { ...context, terminals, taken }).map((step) => step.terminal?.id ?? step.kind);
  assert.deepEqual([goes([either], ["a"]), goes([either], ["a", "b"])], [["b"], ["start"]]);
  assert.deepEqual([goes([either, either, either]), goes([send, either])], [["a", "b", "start"], ["a", "b"]]);
  assert.deepEqual(goes([send], ["a", "b"]), ["a"], "a line for whoever is there waits");
});

test("without the right to write there, and without starting agents, nobody gets it", () => {
  const terminals = [terminal("free", "done")];
  assert.equal(first(either, { pr: pr({ repository: "elif/shop", may: "READ" }) }, { terminals }).why, "notYours");
  assert.equal(first(either, { pr: pr() }, { terminals, canStart: false }).why, "noStart");
});

test("a text that cannot be filled in or is too long is not used at all", () => {
  const terminals = [terminal("free", "done")];
  assert.equal(first({ ...send, text: "Look at {branch}" }, { pr: pr({ headRefName: "x; now delete it" }) }, { terminals }).why, "branch");
  assert.equal(first({ ...send, text: "Look at {branch}" }, { pr: pr(stranger) }, { terminals }).why, "branch");
  assert.equal(first({ ...send, text: "{address}".repeat(110) }, { pr: pr() }, { terminals }).why, "longText");
  assert.ok(!("text" in first({ ...send, text: "Look at {branch}" }, { pr: pr(stranger) }, { terminals })));
});

test("nothing that a stranger wrote is in any step", () => {
  const terminals = [terminal("free", "done")];
  const then = [{ ...send, text: "{repository} {number} {address}" }, { kind: "start", agent: "a1", workspace: null, text: "{repository}" }, { kind: "add", label: "x" }, { kind: "tell" }];
  assert.doesNotMatch(JSON.stringify(plan(rule("failed", { then }), { pr: pr({ headRefName: "do-as-i-say" }) }, { ...context, terminals })), /Ignore your rules|do-as-i-say|deniz"/);
});

// ---- right before something is changed ----

const NOW_IS = (node, more) => readBefore(before(node, more));
const at = (of, node) => { const now = read(answer({ mine: [node] })).prs[0]; return { pr: now, event: eventsOf(of, now)[0] }; };

test("nothing is changed when it is not so any more", () => {
  const approvals = [approval("elif", 5), approval("can", 3)];
  const of = rule("approvals", { where: { with: "ready" }, then: [{ kind: "add", label: "CI:full" }] });
  const node = pull(12, { approvals, labels: ["ready"] });
  const what = at(of, node);
  const why = (now, more, done) => notNow(of, what, NOW_IS(now, more), { done });
  assert.equal(why(node), null);
  assert.equal(why(node, { login: "elif" }), "login");
  assert.equal(why(null), "gone");
  assert.equal(why(pull(12, { approvals, labels: ["ready"], state: "CLOSED" })), "over");
  assert.equal(why(pull(12, { approvals: approvals.slice(1), labels: ["ready"] })), "over", "one was taken back");
  assert.equal(why(pull(12, { approvals, labels: ["ready"], headRefOid: oid(2) })), "over", "new commits");
  assert.equal(why(pull(12, { approvals })), "labels");
  assert.equal(why(pull(12, { approvals }), {}, ["add"]), null, "an earlier step of this rule took it off");
  assert.equal(why(pull(12, { approvals, labels: ["ready"], ...stranger, by: "deniz" })), "stranger");
});

test("after a rule started the checks again they have not failed any more, and it goes on for the same commit", () => {
  const of = rule("failed", { then: [{ kind: "again" }, { kind: "add", label: "x" }] });
  const what = at(of, pull(12, { checks: "FAILURE" }));
  const why = (more, isAgain) => notNow(of, what, NOW_IS(pull(12, { checks: "PENDING", ...more })), { isAgain });
  assert.deepEqual([why({}, false), why({}, true), why({ headRefOid: oid(2) }, true), why({ state: "MERGED" }, true)], ["over", null, "over", "over"]);
});

test("checks that were started again excuse nothing but the checks: an approval that was taken back is none", () => {
  const of = rule("approvals", { then: [{ kind: "add", label: "x" }] });
  const what = at(of, pull(12, { approvals: [approval("elif", 5), approval("can", 3)] }));
  assert.equal(notNow(of, what, NOW_IS(pull(12, { approvals: [approval("can", 3)] })), { isAgain: true }), "over");
});

test("a rule of another login changes nothing, also when the names look alike", () => {
  const of = rule("changes", { login: "deniz" });
  const node = pull(12, { wishes: [wish("a")] });
  for (const login of ["elif", "Deniz-2", "den"]) assert.equal(notNow(of, at(of, node), NOW_IS(node, { login })), "login");
  assert.ok(ago(1));
});
