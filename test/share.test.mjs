// What goes out as a text, and what is taken from one that somebody else wrote.
import assert from "node:assert/strict";
import { test } from "node:test";
import { problems } from "../rules.js";
import { MOST_SIGNS, asText, fromText } from "../share.js";
import { rule } from "./shop.mjs";

const mine = () => rule("failed", {
  name: "Red checks", login: "deniz", stopped: true, asks: false,
  where: { repositories: ["deniz/shop"], whose: "mine", with: ["ready", "bug"], without: "wip", workspace: null, strangers: true },
  then: [
    { kind: "start", open: true, agent: "claude", workspace: "secret-place", text: "Look at {address}", to: { id: "t9", name: "api", workspace: "till" } },
    { kind: "send", workspace: "secret-place", text: "Look at {number}" }, { kind: "add", label: "CI:full" }, { kind: "remove", label: "wip" }, { kind: "again" },
  ],
});
const agents = () => rule("waited", { when: { minutes: 15 }, where: { workspace: "secret-place" }, then: [{ kind: "tell" }] });
const parsed = (text) => JSON.parse(text);
/** The text of one rule with something else in it. */
const changed = (change, of = mine()) => { const all = parsed(asText([of])); change(all.rules[0], all); return JSON.stringify(all); };

test("nothing of this person or this computer goes out", () => {
  const text = asText([mine(), agents()]);
  for (const word of ["login", "claude", "secret-place", "t9", "api", "till", "strangers", "since", "stopped", "asks", '"on"', '"id"', "workspace"]) assert.ok(!text.includes(word), word);
  assert.ok(!text.includes("\n"), "one line, for a field takes one");
  // What the rule is about does.
  for (const word of ["Red checks", "deniz/shop", "ready", "bug", "wip", "CI:full", "Look at {address}"]) assert.ok(text.includes(word), word);
});

test("what went out comes in as the same rule, off, asking, for nobody and with no target", () => {
  const { rules: [one, two] } = fromText(asText([mine(), agents()]));
  assert.deepEqual(one, {
    name: "Red checks", on: false, asks: true, login: null, when: { kind: "failed", count: 2, minutes: 5 },
    where: { repositories: ["deniz/shop"], whose: "mine", with: ["ready", "bug"], without: "wip", workspace: null, strangers: false },
    then: [{ kind: "start", open: true, agent: "", workspace: null, text: "Look at {address}" }, { kind: "send", workspace: null, text: "Look at {number}" }, { kind: "add", label: "CI:full" }, { kind: "remove", label: "wip" }, { kind: "again" }],
  });
  assert.deepEqual([two.when, two.where.workspace, two.on, two.asks], [{ kind: "waited", count: 2, minutes: 15 }, null, false, true]);
  assert.deepEqual(problems(one), ["noLogin", "noAgent"], "that is what the person chooses");
});

test("a chat puts words around it or breaks its lines", () => {
  const text = asText([mine()]);
  for (const around of [`Take these: \`\`\`\n${text}\n\`\`\` (from deniz)`, JSON.stringify(parsed(text), null, 2), `  ${text}  `]) assert.equal(fromText(around).rules?.length, 1, around.slice(0, 30));
});

test("nothing that is not known is passed over: the whole text is refused, and the rule is named", () => {
  const cases = {
    on: (r) => { r.on = true; }, asks: (r) => { r.asks = false; }, login: (r) => { r.login = "deniz"; }, strangers: (r) => { r.where.strangers = true; },
    workspace: (r) => { r.where.workspace = "shop"; }, agent: (r) => { r.then[0].agent = "claude"; }, to: (r) => { r.then[0].to = { id: "t1", name: "api", workspace: "shop" }; },
    label: (r) => { r.then[0].label = "x"; }, id: (r) => { r.id = "r1"; }, count: (r) => { r.when.count = 2; },
  };
  for (const [name, change] of Object.entries(cases)) assert.deepEqual(fromText(changed(change)), { why: "field", rule: 1 }, name);
  assert.equal(fromText(changed((_, all) => { all.more = 1; })).why, "field");
  assert.equal(fromText(asText([mine()]).replace('"name"', '"__proto__":{"on":true},"name"')).why, "field");
});

test("versions, kinds, values and lengths that are not known are refused", () => {
  const why = (change, of) => fromText(changed(change, of)).why;
  assert.equal(why((_, all) => { all["weavr-triggers"] = 2; }), "version");
  for (const version of ["1", null, 0, 1.5]) assert.equal(why((_, all) => { all["weavr-triggers"] = version; }), "version", String(version));
  for (const change of [
    (r) => { r.when.kind = "pushed"; }, (r) => { r.then[4].kind = "merge"; }, (r) => { r.then = "tell"; }, (r) => { r.then[0].text = 5; }, (r) => { r.then[0].open = "yes"; }, (r) => { r.name = 5; }, (r) => { r.name = "x".repeat(101); },
    (r) => { r.where.whose = "all"; }, (r) => { r.where.repositories = "deniz/shop"; }, (r) => { r.where.repositories = ["deniz/.."]; }, (r) => { r.where.repositories = ["a/b", "a/b"]; }, (r) => { r.where.repositories = Array.from({ length: 101 }, (_, n) => `a/b${n}`); },
    (r) => { r.where.with = [5]; }, (r) => { r.where.with = "x".repeat(51); }, (r) => { r.where.without = Array.from({ length: 51 }, (_, n) => `l${n}`); }, (r) => { delete r.where; }, (r) => { r.when = null; }, (r) => { r.then[0] = null; },
  ]) assert.equal(why(change), "value", String(change));
  assert.equal(why((r) => { r.when.count = 7; }, rule("approvals")), "value");
  assert.equal(why((r) => { r.when.minutes = 0; }, agents()), "value");
  assert.equal(why((r) => { r.where = { repositories: null }; }, agents()), "field");
  // The checks of the mod itself.
  for (const [change, name] of [[(r) => { r.then[0].text = "x".repeat(3501); }, "longText"], [(r) => { r.then[0].text = "Do {title}"; }, "words"], [(r) => { r.then[0].text = " "; }, "noText"], [(r) => { r.then = []; }, "noStep"], [(r) => { r.then.push({ kind: "tell" }); }, "manySteps"], [(r) => { r.where.repositories = []; }, "noPlace"], [(r) => { r.then[2].label = ""; }, "noLabel"]]) assert.deepEqual(fromText(changed(change)), { why: "problem", problem: name, rule: 1 }, name);
  assert.deepEqual(fromText(changed((r) => { r.then.push({ kind: "again" }); }, agents())), { why: "problem", problem: "notHere", rule: 1 });
});

test("a sign that cannot be seen is refused: an agent would read it and the person would not", () => {
  for (const sign of ["\u200b", "\u202e", "\u2066", "\ufeff", "\u{e0041}", "\u{e0101}", "\u3164", "\u0007", "\u00ad", "\ue000", "\u200d", "\u200c", "\u2028", "\u2800", "\ud800"]) {
    for (const put of [(r) => { r.then[0].text += `a${sign}b`; }, (r) => { r.name = `a${sign}b`; }, (r) => { r.then[2].label = `a${sign}b`; }, (r) => { r.where.with = `a${sign}b`; }]) assert.deepEqual(fromText(changed(put)), { why: "unseen", rule: 1 }, sign.codePointAt(0).toString(16));
  }
  for (const text of ["İncele: ğüşöçı – “tamam”", "Bak 👩‍💻 ❤️", "確認 して"]) assert.equal(fromText(changed((r) => { r.then[0].text = text; })).rules?.[0].then[0].text, text);
  // A long gap would push what follows out of sight.
  assert.equal(fromText(changed((r) => { r.then[0].text = `a${" ".repeat(900)}b`; })).rules[0].then[0].text, "a b");
});

test("what is no such text says so", () => {
  assert.equal(fromText("").why, "none");
  assert.equal(fromText("hello {there}").why, "none");
  assert.equal(fromText('{“weavr-triggers”: 1, “rules”: []}').why, "quotes");
  assert.equal(fromText(asText([mine()]).slice(0, -20)).why, "broken");
  assert.equal(fromText('{"weavr-triggers":1,"rules":[]}').why, "none");
  assert.equal(fromText('{"weavr-triggers":1,"rules":{}}').why, "value");
  assert.equal(fromText(changed((_, all) => { all.rules = Array(31).fill(all.rules[0]); })).why, "many");
  assert.equal(fromText(asText([mine()]) + " ".repeat(MOST_SIGNS)).why, "long");
  assert.deepEqual(fromText(changed((_, all) => { all.rules.push({ ...all.rules[0], extra: 1 }); })), { why: "field", rule: 2 });
});

test("a rule of before version 1.5, and one with a very long name, go out as well", () => {
  const { rules: [one] } = fromText(asText([rule("approvals", { name: `  ${"ş".repeat(150)}`, when: { count: 3 }, where: { with: "ready" }, then: [{ kind: "start", agent: "a", workspace: null, text: "x" }] })]));
  assert.deepEqual([one.name, one.when.count, one.where.with, one.then[0].open], ["ş".repeat(100), 3, "ready", false]);
});
