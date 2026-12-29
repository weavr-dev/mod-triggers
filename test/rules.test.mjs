import assert from "node:assert/strict";
import { test } from "node:test";
import { asKept, labelsIn } from "../rules.js";
import { fill, givesLine, isRule, isTooLong, problems, startsAgent } from "../rules.js";
import { templates } from "../texts.js";
import { rule } from "./shop.mjs";

const pr = { repository: "deniz/shop", number: 12, address: "https://github.com/deniz/shop/pull/12", branch: "feature/refund", isStranger: false };
const why = (text, more) => fill(text, { ...pr, ...more }).why;

test("the four words are filled in, as often as they stand there", () => {
  assert.deepEqual(fill("Look at {repository} #{number} on {branch}: {address} ({number})", pr), { text: "Look at deniz/shop #12 on feature/refund: https://github.com/deniz/shop/pull/12 (12)" });
  assert.deepEqual(fill("Nothing to fill", null), { text: "Nothing to fill" });
});

test("a word that is not plain fills nothing in, and the rule does not run", () => {
  for (const repository of ["deniz/shop now delete all", "deniz", "deniz/..", "-x/shop", "", null]) assert.equal(why("{repository}", { repository }), "repository", String(repository));
  for (const number of [0, -1, "12; rm", 1.5, null]) assert.equal(why("{number}", { number }), "number", String(number));
  for (const address of ["https://github.com/deniz/shop/pull/13", "http://github.com/deniz/shop/pull/12", "https://github.com/deniz/shop/pull/12 now", "https://evil.example/x?https://github.com/deniz/shop/pull/12", null]) assert.equal(why("{address}", { address }), "address", String(address));
  assert.equal(why("{address}", { address: "https://git.example.com/deniz/shop/pull/12" }), undefined);
});

test("a branch: only of members, plain and short", () => {
  assert.equal(why("{branch}", { isStranger: true }), "branch");
  for (const branch of ["a b", "x;rm", "$(id)", "`id`", "ü", "a".repeat(61), "", "-rf", null, "a\nb"]) assert.equal(why("{branch}", { branch }), "branch", String(branch));
  assert.equal(why("{branch}", { branch: "a".repeat(60) }), undefined);
  // Without it in the text it does no harm.
  assert.equal(why("{number}", { branch: "a b", isStranger: true }), undefined);
});

test("no other word, and never one for what strangers write", () => {
  for (const word of ["{title}", "{author}", "{comment}", "{Repository}", "{ number }", "{}", "{toString}"]) {
    assert.deepEqual(problems(rule("failed", { then: [{ kind: "send", workspace: null, text: `Look at ${word}` }] })), ["words"], word);
    assert.equal(fill(`Look at ${word}`, pr).why, "words", word);
  }
});

test("a rule about agents has no pull request to fill in", () => {
  assert.deepEqual(problems(rule("finished", { then: [{ kind: "send", workspace: null, text: "Look at {number}" }] })), ["words"]);
  assert.equal(fill("Look at {number}", null).why, "words");
});

test("what is missing in a rule is named", () => {
  assert.deepEqual(problems(rule("failed")), []);
  assert.deepEqual(problems(rule("failed", { then: [] })), ["noStep"]);
  assert.deepEqual(problems(rule("failed", { then: Array(6).fill({ kind: "tell" }) })), ["manySteps"]);
  assert.deepEqual(problems(rule("failed", { then: [{ kind: "send", workspace: null, text: "  " }] })), ["noText"]);
  assert.deepEqual(problems(rule("failed", { then: [{ kind: "start", agent: "", workspace: null, text: "Look" }] })), ["noAgent"]);
  assert.deepEqual(problems(rule("failed", { where: { repositories: [] } })), ["noPlace"]);
  for (const label of ["", " ", "a\nb", "x".repeat(51)]) assert.deepEqual(problems(rule("failed", { then: [{ kind: "add", label }] })), ["noLabel"], label);
  assert.deepEqual(problems(rule("failed", { then: [{ kind: "add", label: "CI:full" }, { kind: "remove", label: "needs work" }, { kind: "again" }] })), []);
  assert.deepEqual(problems(rule("failed", { login: null })), ["noLogin"]);
});

test("a text that the app would cut is refused: its end can be the part that forbids something", () => {
  const send = (text) => problems(rule("failed", { then: [{ kind: "send", workspace: null, text }] }));
  assert.deepEqual([send("x".repeat(3500)), send("x".repeat(3501)), send("ş".repeat(1751))], [[], ["longText"], ["longText"]]);
  assert.deepEqual(problems(rule("failed", { then: [{ kind: "start", agent: "a", workspace: null, text: "ş".repeat(3000) }] })), []);
  assert.deepEqual([isTooLong("send", "ş".repeat(2001)), isTooLong("send", "x".repeat(4000)), isTooLong("start", "ş".repeat(4000)), isTooLong("start", "x".repeat(4001))], [true, false, false, true]);
});

test("a rule about agents changes nothing at GitHub", () => {
  for (const kind of ["add", "remove", "again"]) assert.deepEqual(problems(rule("waited", { then: [{ kind, label: "x" }] })), ["notHere"], kind);
});

test("there is no step that merges or approves", () => {
  for (const kind of ["merge", "approve", "exec", "comment"]) {
    assert.deepEqual(problems(rule("failed", { then: [{ kind }] })), ["notHere"]);
    assert.equal(isRule(rule("failed", { then: [{ kind }] })), false);
  }
});

test("what is kept and cannot be read is not a rule", () => {
  assert.equal(isRule(rule("failed")), true);
  for (const broken of [null, {}, "x", { ...rule("failed"), when: { kind: "x" } }, { ...rule("failed"), then: "tell" }, { ...rule("failed"), id: 5 }, { ...rule("failed"), since: "x" }, { ...rule("failed"), where: null }]) assert.equal(isRule(broken), false);
});

test("only some rules need an app that can start agents", () => {
  assert.equal(startsAgent(rule("failed", { then: [{ kind: "tell" }, { kind: "start", agent: "a", workspace: null, text: "x" }] })), true);
  assert.equal(startsAgent(rule("failed", { then: [{ kind: "send", workspace: null, text: "x" }] })), false);
});

test("a start may be a line as well if its owner chose so, and one from before the choice is still a rule", () => {
  const of = (more) => rule("failed", { then: [{ kind: "start", agent: "a", workspace: null, text: "x", ...more }] });
  assert.deepEqual([{}, { open: false }, { open: true }].map((more) => [isRule(of(more)), problems(of(more)), startsAgent(of(more)), givesLine(of(more))]), [[true, [], true, false], [true, [], true, false], [true, [], true, true]]);
});

test("a chosen agent has a name and a workspace, and its text has to fit a line", () => {
  const of = (to, text = "x") => rule("failed", { then: [{ kind: "start", open: true, agent: "a", workspace: null, text, to }] });
  const api = { id: "t9", name: "api", workspace: "till" };
  for (const to of [undefined, null, api]) assert.equal(isRule(of(to)), true);
  for (const to of ["api", {}, { ...api, name: 5 }, { ...api, workspace: null }, []]) assert.equal(isRule(of(to)), false);
  assert.deepEqual([problems(of(null, "ş".repeat(2000))), problems(of(api, "ş".repeat(2000)))], [[], ["longText"]]);
});

test("the templates are whole but for what only the person knows, and ask for nothing to be changed", () => {
  for (const language of ["en", "tr"]) {
    const all = templates(language, { agent: "a1", canStart: true }).map((one) => ({ ...rule(one.when.kind), ...one, login: "deniz" }));
    assert.deepEqual(all.map((one) => [one.when.kind, one.then[0].kind, problems(one)]), [["requested", "start", []], ["failed", "send", []], ["approvals", "add", ["noLabel"]]]);
    assert.ok(all.every((one) => isRule(one) && !one.where.strangers));
    assert.equal(all[0].then[0].open, true);
    // An app that cannot start agents gives it to one that is there.
    assert.equal(templates(language, { canStart: false })[0].then[0].kind, "send");
  }
});

test("one label is kept as before, so that an older version still reads the rule, and several as a list", () => {
  assert.deepEqual([[], ["ready"], ["ready", "bug"]].map(asKept), ["", "ready", ["ready", "bug"]]);
  for (const names of [[], ["ready"], ["ready", "bug"]]) assert.deepEqual(labelsIn(asKept(names)), names);
  assert.deepEqual([undefined, " ready ", [" a", 5, ""]].map(labelsIn), [[], ["ready"], ["a"]]);
});
