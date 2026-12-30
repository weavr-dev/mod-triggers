// The mod as it runs, with a stand-in for the app and one for `gh`: nothing here reaches GitHub.
import assert from "node:assert/strict";
import { test } from "node:test";
import { WORDS } from "../words.js";
import { start } from "./stand-in.mjs";
import { asText } from "../share.js";
import { NOW, ago, answer, approval, before, check, comment, labels, oid, places, pull, rule, stranger, wish } from "./shop.mjs";

const ok = (out = "") => ({ code: 0, out: typeof out === "string" ? out : JSON.stringify(out), err: "" });
const fail = (err, code = 1) => ({ code, out: "", err });
const query = (args) => args.find((one) => one.startsWith("query="))?.slice(6) ?? "";
const LABELS = { "deniz/shop": [["ready", "0e8a16"], ["CI:full", "D73A4A"], ["odd", "none"]], "elif/till": [["Ready", "ffffff"], ["till only", "c5def5"]] };
const kind = (args) => (args[0] === "config" ? "login" : query(args).startsWith("mutation") || args[0] === "run" ? "change" : query(args).includes("pullRequest(number:") ? "before" : query(args).includes("r0: repository(") ? "labels" : query(args).includes("repositories(") ? "places" : "often");

/** `gh` of deniz. `what`: the answers by the kind of question, as values or functions of the app. */
const gh = (what) => (args, app, as) => {
  const all = { login: ok(`${app.accounts.active}\n`), often: answer(), places: places(["deniz/shop", "elif/till"]), labels: (args_, app_, as_) => labels(query(args_), LABELS, as_), change: ok("{}"), ...what };
  const got = typeof all[kind(args)] === "function" ? all[kind(args)](args, app, as) : all[kind(args)];
  return got?.data ? ok(got) : got;
};
const open = (rules, what = {}, { store = {}, ...more } = {}) => start({ now: NOW, exec: gh(what), store: { rules, login: "deniz", mind: { seen: Object.fromEntries(rules.map((one) => [one.id, {}])) }, ...store }, ...more });
const asked = (app, what) => app.of("gh").filter((args) => kind(args) === what);
const choiceBy = (app, word) => app.parts("choice").find((one) => one.id.startsWith(word));
const changes = (app) => asked(app, "change");
const fits = (app, width = 260) => { app.shows(); assert.ok(app.least <= width, `it needs ${app.least}`); };
const terminal = (id, state, more) => ({ id, name: id, workspace: "shop", agent: "Demo Agent", about: "", state, since: NOW, started: NOW, shared: false, current: false, ...more });
const send = (text = "Look at {address}") => ({ kind: "send", workspace: null, text });
const label = [{ kind: "add", label: "CI:full" }];
const wishedNow = () => { const node = pull(12, { wishes: [wish("w")] }); return { often: answer({ mine: [node] }), before: before(node) }; };
const twice = [approval("elif", 5), approval("can", 3)];

// ---- how it looks ----

test("without a rule: what one can begin with, and nobody is asked anything", async () => {
  const app = await open([]);
  for (const words of [/A rule does something for you/, /Review what I am asked to review/, /Checks failed: tell the agent that works there/, /2 approvals: add a label/, /Empty rule/]) assert.match(app.shows(), words);
  await app.pass(600000);
  assert.deepEqual([asked(app, "often"), asked(app, "places"), app.of("notify")], [[], [], []]);
  fits(app);
});

test("nobody is logged in, gh is missing, no answer: said, and the rules stay", async () => {
  const rules = [rule("failed", { name: "Red", where: { whose: "mine" } })];
  for (const [often, words] of [[fail("To get started with GitHub CLI, please run:  gh auth login"), /`gh` is not logged in/], [fail("HTTP 502: something\nmore"), /GitHub did not answer: HTTP 502: something/], [fail("API rate limit exceeded"), /asked too often/]]) {
    const app = await open(rules, { often });
    assert.match(app.shows(), words);
    assert.match(app.shows(), /\[x\] Red/);
    fits(app);
  }
});

test("`gh` is missing, or did not say its logins: said, and asked again later", async () => {
  for (const [accounts, words] of [[new Error("the program `gh` was not found"), /`gh` is missing/], [{ logins: [], active: null }, /Rests: `gh` is not logged in as @deniz/]]) {
    const app = await open([rule("failed", { name: "Red", where: { whose: "mine" } })], {}, { accounts });
    assert.match(app.shows(), words);
    assert.match(app.shows(), /\[x\] Red/);
    fits(app);
    app.accounts = { logins: ["deniz"], active: "deniz" };
    await app.pass(310000);
    assert.doesNotMatch(app.shows(), words);
    assert.ok(asked(app, "often").length > 0);
  }
});

test("while the logins cannot be had they are asked for seldom, however often a rule was turned on", async () => {
  const app = await open([rule("failed", { name: "Red" })], {}, { accounts: new Error("`gh` did not say which logins it has") });
  for (let i = 0; i < 6; i += 1) app.press("Red");
  await app.settle();
  const n = app.of("logins").length;
  await app.pass(3600000);
  assert.ok(app.of("logins").length - n <= 12, String(app.of("logins").length - n));
});

test("nothing is up: calm, and asked seldom", async () => {
  const app = await open([rule("failed", { where: { whose: "mine" } })]);
  assert.match(app.shows(), /All quiet/);
  await app.pass(290000);
  assert.equal(asked(app, "often").length, 1);
  await app.pass(20000);
  assert.equal(asked(app, "often").length, 2);
});

test("a rule about something bad is not itself in trouble: colours of alarm are for what went wrong", async () => {
  const kinds = ["requested", "approvals", "changes", "failed", "passed", "opened", "merged", "comment", "finished", "waited"];
  const loud = (app) => ["icon", "text"].flatMap((is) => app.parts(is)).filter(({ colour }) => ["danger", "warning"].includes(colour)).map((part) => part.name ?? part.text);
  const log = [{ id: "1", at: NOW, name: "Red", kind: "failed", what: "deniz/shop #12", address: null, steps: [{ kind: "tell", did: "done" }] }];
  const app = await open(kinds.map((kind) => rule(kind)), {}, { store: { log } });
  assert.deepEqual(loud(app), []);
  await app.press("New rule");
  assert.deepEqual(loud(app), []);
  const other = await open([rule("failed", { on: false, stopped: true })], {}, { store: { log: [{ ...log[0], steps: [{ kind: "tell", why: "refused" }] }] } });
  assert.equal(loud(other).length, 3);
});

test("with something open it is asked every half minute, for all rules in one question", async () => {
  const app = await open([rule("failed"), rule("changes"), rule("comment")], { often: answer({ mine: [pull(12)] }) });
  await app.pass(61000);
  assert.deepEqual([asked(app, "often").length, asked(app, "places").length], [3, 1]);
});

test("thirty rules and sixty pull requests fit into a narrow panel", async () => {
  const mine = Array.from({ length: 50 }, (_, i) => pull(i + 1, { repository: `deniz/a-shop-with-a-long-name-${i % 12}` }));
  const app = await open(Array.from({ length: 30 }, (_, i) => rule("failed", { name: `Rule with quite a long name ${i}`, where: { repositories: mine.slice(0, 12).map((one) => one.repository.nameWithOwner) }, then: [send(), { kind: "tell" }] })), { often: answer({ mine }) });
  fits(app);
  assert.ok(app.count.n < 1500, String(app.count.n));
});

test("both languages say everything", async () => {
  const shape = (value) => (typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, shape(inner)])) : typeof value);
  assert.deepEqual(shape(WORDS.tr), shape(WORDS.en));
  const app = await open([rule("failed", { then: [send()] })], {}, { language: "tr" });
  assert.match(app.shows(), /Hepsini duraklat/);
  fits(app);
});

// ---- it runs ----

test("two approvals: the label goes on by its id, after everything was asked again", async () => {
  const of = rule("approvals", { name: "Full checks", then: label });
  const node = pull(12, { approvals: twice });
  const app = await open([of], { often: answer({ mine: [node] }), before: before(node) });
  const [one, ...others] = changes(app);
  assert.deepEqual(others, []);
  assert.match(query(one), /addLabelsToLabelable/);
  assert.deepEqual(one.slice(-4), ["-f", "pr=PR_12", "-f", "label=LA_1"]);
  assert.match(app.shows(), /deniz\/shop #12/);
  assert.match(app.shows(), /Add a label · done/);
  await app.pass(120000);
  assert.equal(changes(app).length, 1);
});

test("a line for the workspace of a repository in which the owner may not write is not given, and why is said", async () => {
  const node = pull(12, { repository: "elif/shop", may: "READ", by: "elif", requests: [{ id: "a", createdAt: ago(1), requestedReviewer: { __typename: "User", login: "deniz" } }] });
  const run = (then) => open([rule("requested", { then: [then] })], { often: answer({ asked: [node] }), before: before(node) }, { terminals: [terminal("t1", "done")] });
  const app = await run(send());
  assert.deepEqual(app.of("send"), []);
  assert.match(app.shows(), /You may not write in elif\/shop\. Choose the workspace in this step\./);
  fits(app);
  assert.deepEqual((await run({ ...send(), workspace: "shop" })).of("send"), [["t1", "Look at https://github.com/elif/shop/pull/12"]]);
});

test("that it runs is kept before it runs, and after a restart nothing runs twice", async () => {
  const of = rule("approvals", { then: label });
  const node = pull(12, { approvals: twice });
  let kept = null;
  const change = (_, app) => { kept = structuredClone(Object.fromEntries(app.store)); return ok("{}"); };
  await open([of], { often: answer({ mine: [node] }), before: before(node), change });
  assert.equal(Object.keys(kept.mind.seen[of.id]).length, 1);
  assert.equal(kept.mind.times[of.id].length, 1);
  const next = await start({ now: NOW + 5000, store: kept, exec: gh({ often: answer({ mine: [node] }), before: before(node) }) });
  assert.deepEqual(changes(next), []);
  // The one that was in the middle of it: nobody knows.
  assert.match(next.shows(), /not certain/);
});

test("when it cannot be kept, nothing runs", async () => {
  const node = pull(12, { approvals: twice });
  let app = null;
  const set = () => Promise.reject(new Error("more than 1 MB"));
  const store = { rules: [rule("approvals", { id: "r", then: label })], login: "deniz", mind: { seen: { r: {} } } };
  app = await start({ now: NOW, exec: gh({ often: answer({ mine: [node] }), before: before(node) }), more: { store: { get: (key, otherwise = null) => store[key] ?? otherwise, set, remove: set, keys: () => [] } } });
  assert.deepEqual(changes(app), []);
  assert.match(app.shows(), /could not keep/);
  assert.doesNotMatch(app.shows(), /What happened/);
});

test("checks are not started again when it cannot be kept that a rule did it", async () => {
  const red = pull(12, { checks: "FAILURE", runs: [check("test", "FAILURE", 1)] });
  const store = { rules: [rule("failed", { id: "r", then: [{ kind: "again" }] })], login: "deniz", mind: { seen: { r: {} } } };
  const set = (key, value) => (key === "mind" && Object.keys(value.caused ?? {}).length ? Promise.reject(new Error("more than 1 MB")) : Promise.resolve());
  const app = await start({ now: NOW, exec: gh({ often: answer({ mine: [red] }), before: before(red) }), more: { store: { get: (key, otherwise = null) => store[key] ?? otherwise, set, remove: () => Promise.resolve(), keys: () => [] } } });
  assert.equal(asked(app, "before").length > 0, true);
  assert.deepEqual(changes(app), []);
});

test("nothing is changed when the login, the commit or the approvals are others by then", async () => {
  const node = pull(12, { approvals: twice });
  for (const [now, words] of [[before(node, { login: "elif" }), /not logged in as this rule's account/], [before(pull(12, { approvals: twice, headRefOid: oid(2) })), /not so any more/], [before(pull(12, { approvals: twice.slice(1) })), /not so any more/], [before(node, { label: null }), /no such label/], [fail("HTTP 502"), /Nothing was done/]]) {
    const app = await open([rule("approvals", { then: label })], { often: answer({ mine: [node] }), before: now });
    assert.deepEqual(changes(app), [], String(words));
    assert.match(app.shows(), words);
  }
});

test("a change that gives no answer is not called undone, and what comes after it is not done", async () => {
  const node = pull(12, { approvals: twice });
  const app = await open([rule("approvals", { name: "Full", then: [...label, { kind: "tell" }] })], { often: answer({ mine: [node] }), before: before(node), change: () => { throw new Error("`gh` took too long, or said too much"); } });
  assert.match(app.shows(), /not certain that it was done/);
  assert.match(app.shows(), /Tell me · not reached/);
  assert.deepEqual(app.of("notify").map(([title]) => title), ["Could not finish: Full"]);
});

test("GitHub says no: that is no success, its first line is shown, and what comes after it is not done", async () => {
  const node = pull(12, { approvals: twice });
  const app = await open([rule("approvals", { name: "Full", then: [...label, { kind: "tell" }] })], { often: answer({ mine: [node] }), before: before(node), change: fail("HTTP 403: Resource not accessible\nmore") });
  assert.match(app.shows(), /HTTP 403: Resource not accessible/);
  assert.match(app.shows(), /Tell me · not reached/);
  assert.deepEqual(app.of("notify").map(([title]) => title), ["Could not finish: Full"]);
});

test("a line goes to the agent, with nothing in it that a stranger wrote", async () => {
  const node = pull(12, { wishes: [wish("w")] });
  const app = await open([rule("changes", { then: [send("Look at {repository} #{number}: {address}")] })], { often: answer({ mine: [node] }) }, { terminals: [terminal("api", "done")] });
  assert.deepEqual(app.of("send"), [["api", "Look at deniz/shop #12: https://github.com/deniz/shop/pull/12"]]);
  assert.match(app.shows(), /unless you turn on “Lines for agents without asking”/);
});

test("the person says no: that is said, and no notice comes of it", async () => {
  const app = await open([rule("changes", { then: [send(), { kind: "tell" }] })], { often: answer({ mine: [pull(12, { wishes: [wish("w")] })] }) }, { terminals: [terminal("api", "done")], send: () => { throw new Error("the person said no"); } });
  assert.match(app.shows(), /You said no/);
  assert.deepEqual(app.of("notify"), []);
});

test("somebody from outside: left out, counted, and only a ticked rule takes them", async () => {
  const node = pull(12, { ...stranger, wishes: [wish("w")] });
  const run = (where) => open([rule("changes", { where, then: [send()] })], { often: answer({ theirs: [node] }) }, { terminals: [terminal("api", "done")] });
  const app = await run({});
  assert.deepEqual(app.of("send"), []);
  assert.match(app.shows(), /1 from people outside the repository left out/);
  assert.equal((await run({ strangers: true })).of("send").length, 1);
});

test("what is left out is said once: one notice, and an entry each with the reason", async () => {
  const nodes = [12, 13].map((n) => pull(n, { ...stranger, wishes: [wish(`w${n}`)] }));
  let now = nodes;
  const app = await open([rule("changes", { name: "Red", then: [send()] })], { often: () => answer({ theirs: now }) }, { terminals: [terminal("api", "done")] });
  await app.pass(20000);
  assert.deepEqual([app.of("send"), app.of("notify")], [[], [["Left out, from outside: deniz/shop #12, deniz/shop #13", "Red"]]]);
  assert.deepEqual(app.store.get("log").map((one) => [one.what, one.steps.map((step) => step.why)]).sort(), [["deniz/shop #12", ["stranger"]], ["deniz/shop #13", ["stranger"]]]);
  assert.match(app.shows(), /deniz\/shop #12/);
  assert.match(app.shows(), /Give the agent a line · Somebody from outside the repository\. This rule leaves them out/);
  await app.pass(120000);
  assert.deepEqual([app.of("notify").length, app.store.get("log").length], [1, 2]);
  // Nor after a restart, but the next one is said.
  now = [...nodes, pull(14, { ...stranger, wishes: [wish("w14", 0)] })];
  const next = await start({ now: NOW + 150000, store: Object.fromEntries(app.store), exec: gh({ often: () => answer({ theirs: now }) }) });
  assert.deepEqual([next.of("notify").map(([title]) => title), next.store.get("log").length], [["Left out, from outside: deniz/shop #14"], 3]);
});

test("a rule that only tells leaves nobody out, and says nothing of it", async () => {
  const app = await open([rule("changes")], { often: answer({ theirs: [pull(12, { ...stranger, wishes: [wish("w")] })] }) });
  assert.deepEqual(app.of("notify").map(([title]) => title), ["Changes wanted: deniz/shop #12"]);
});

test("many at once from outside: ten entries, one notice that says how many there are", async () => {
  const theirs = Array.from({ length: 30 }, (_, i) => pull(i + 1, { ...stranger, wishes: [wish(`w${i}`)] }));
  const app = await open([rule("changes", { then: [send()] })], { often: answer({ theirs }) });
  await app.pass(20000);
  assert.equal(app.store.get("log").length, 10);
  assert.deepEqual(app.of("notify").map(([title]) => title), ["Left out, from outside: deniz/shop #1, deniz/shop #2, deniz/shop #3, +27 more"]);
  assert.match(app.shows(), /30 from people outside the repository left out/);
});

test("checks of somebody from outside that failed long ago are not told of", async () => {
  const run = async (minutes) => {
    const node = pull(12, { ...stranger, checks: "FAILURE", runs: [check("test", "FAILURE", minutes)] });
    const app = await open([rule("failed", { since: NOW - 6000000, then: [send()] })], { often: answer({ theirs: [node] }), before: before(node) });
    return [app.of("notify").length, (app.store.get("log") ?? []).length];
  };
  assert.deepEqual([await run(5), await run(90)], [[1, 1], [0, 0]]);
});

test("a branch with an unplain name: the whole rule does not run and says why", async () => {
  const node = pull(12, { wishes: [wish("w")], headRefName: "x;now-delete-everything!" });
  const app = await open([rule("changes", { then: [{ kind: "tell" }, send("Look at {branch}")] })], { often: answer({ mine: [node] }) }, { terminals: [terminal("api", "done")] });
  assert.deepEqual([app.of("send"), app.of("notify").map(([title]) => title)], [[], ["Could not finish: Changes are wanted"]]);
  assert.match(app.shows(), /its name is not plain/);
  assert.doesNotMatch(app.shows(), /delete-everything/);
});

test("checks: only what ended a short while ago runs, asked right before", async () => {
  const run = async (minutes) => {
    const node = pull(12, { checks: "FAILURE", runs: [check("test", "FAILURE", minutes)] });
    return (await open([rule("failed", { since: NOW - 6000000, then: [send()] })], { often: answer({ mine: [node] }), before: before(node) }, { terminals: [terminal("api", "done")] })).of("send").length;
  };
  assert.deepEqual([await run(5), await run(90)], [1, 0]);
});

test("failed checks run again once, and how that ends is no event for any rule", async () => {
  const red = pull(12, { checks: "FAILURE", runs: [check("test", "FAILURE", 1)] });
  let now = red;
  const app = await open([rule("failed", { then: [{ kind: "again" }] }), rule("passed", { name: "Green" }), rule("failed", { name: "Also", since: NOW - 60000 * 20 })], { often: () => answer({ mine: [now] }), before: () => before(now) });
  assert.deepEqual(changes(app), [["run", "rerun", "501", "-R", "deniz/shop", "--failed"]]);
  const told = app.of("notify").length;
  now = pull(12, { checks: "PENDING" });
  await app.pass(31000);
  now = red;
  await app.pass(31000);
  now = pull(12, { checks: "SUCCESS", runs: [check("test", "SUCCESS", 0)] });
  await app.pass(91000);
  assert.deepEqual([changes(app).length, app.of("notify").length], [1, told]);
});

test("one rule starts the checks again, and the others for the same event still run", async () => {
  const red = pull(12, { checks: "FAILURE", runs: [check("test", "FAILURE", 1)] });
  let now = red;
  const again = rule("failed", { then: [{ kind: "again" }] });
  const app = await open([again, rule("failed", { then: [send()] }), rule("failed", { then: label }), rule("failed", { then: [{ kind: "again" }, { kind: "tell" }] }), rule("failed")], {
    often: () => answer({ mine: [now] }), before: () => before(now), change: (args) => { if (args[0] === "run") now = pull(12, { checks: "PENDING", runs: [check("test", null, 0)] }); return ok("{}"); },
  }, { terminals: [terminal("api", "done")] });
  await app.settle();
  assert.deepEqual([app.of("send").length, changes(app).filter((args) => args[0] === "run").length, changes(app).filter((args) => args[0] === "api").length], [1, 1, 1]);
  await app.pass(9000);
  assert.equal(app.of("notify").flat().join(" ").match(/Checks failed: deniz/g).length, 2);
  assert.doesNotMatch(app.of("notify").flat().join(" "), /Could not finish/);
});

test("the end of the work that a rule gave an agent is no event, the next end is", async () => {
  const app = await open([rule("changes", { then: [send()] }), rule("finished", { name: "Next", then: [{ kind: "send", workspace: null, text: "Go on" }] })], { often: answer({ mine: [pull(12, { wishes: [wish("w")] })] }) }, { terminals: [terminal("api", "done")] });
  const goes = async (...states) => { for (const state of states) { app.terminals = [terminal("api", state)]; await app.hear("terminals", app.terminals); } };
  assert.equal(app.of("send").length, 1);
  await goes("working", "waiting", "working", "done", "quiet");
  assert.equal(app.of("send").length, 1);
  await goes("working", "done");
  assert.deepEqual(app.of("send").map(([, line]) => line).slice(1), ["Go on"]);
  // And that work is a rule's again.
  await goes("working", "done");
  assert.equal(app.of("send").length, 2);
});

test("an agent that waits is told of once", async () => {
  const app = await open([rule("waited", { when: { minutes: 5 } })], {}, { terminals: [terminal("api", "waiting", { since: NOW - 240000 })] });
  assert.deepEqual(app.of("notify"), []);
  await app.pass(90000);
  assert.deepEqual(app.of("notify").map(([title]) => title), ["api waits for you"]);
  await app.pass(600000);
  assert.equal(app.of("notify").length, 1);
});

test("ten times an hour, then the rule turns itself off and says so once", async () => {
  const comments = Array.from({ length: 10 }, (_, i) => comment(`c${i}`));
  const app = await open([rule("comment", { name: "Talk", then: [send()] })], { often: () => answer({ mine: [pull(12, { comments: comments.slice(-10) }), pull(13, { comments: comments.slice(0, 10).map((one) => ({ ...one, id: `d${one.id}` })) })] }) }, { terminals: [terminal("api", "done")] });
  assert.equal(app.of("send").length, 10);
  assert.match(app.shows(), /\[ \] Talk/);
  assert.match(app.shows(), /ran 10 times in an hour/);
  await app.pass(20000);
  assert.equal(app.of("notify").flat().join(" ").match(/turned itself off/g).length, 1);
  // Its owner has looked and turns it on: it counts anew.
  await app.press("Talk");
  await app.settle();
  comments.push(comment("new", -1));
  await app.pass(61000);
  assert.equal(app.of("send").length, 11);
  assert.match(app.shows(), /\[x\] Talk/);
});

test("sixty turn red at once: ten run, and for the others nobody is asked", async () => {
  const mine = Array.from({ length: 50 }, (_, i) => pull(i + 1, { checks: "FAILURE", runs: [check("test", "FAILURE", 1)] }));
  const app = await open([rule("failed", { then: [send()] })], { often: answer({ mine }), before: (args) => before(mine[Number(/number: (\d+)/.exec(query(args))[1]) - 1]) }, { terminals: [terminal("api", "done")] });
  for (let i = 0; i < 10; i += 1) await app.settle();
  assert.deepEqual([app.of("send").length, asked(app, "before").length], [10, 10]);
});

test("several notices at once: one after the other, and none is lost", async () => {
  const app = await open([rule("comment")], { often: answer({ mine: [pull(12, { comments: [comment("a"), comment("b")] }), pull(13, { comments: [comment("c")] })] }) });
  await app.pass(15000);
  assert.equal(app.of("notify").flat().join(" ").match(/New comment/g).length, 3);
});

test("many changes at once do not ask too much at once", async () => {
  const mine = Array.from({ length: 10 }, (_, i) => pull(i + 1, { approvals: twice }));
  const app = await open([rule("approvals", { then: label })], { often: answer({ mine }), before: (args) => before(mine[Number(/number: (\d+)/.exec(query(args))[1]) - 1]), change: () => new Promise((done) => setImmediate(() => done(ok("{}")))) });
  await app.settle();
  await app.settle();
  assert.equal(changes(app).length, 10);
});

// ---- whose ----

const two = { accounts: { logins: ["deniz", "elif"], active: "deniz" } };
const byLogin = (of) => (args, app, as) => of[as];
const askedAs = (app, as) => app.as.filter(([first, login]) => first === "api" && login === as).length;

test("rules of two logins work side by side, each with its own answers and none with the other's", async () => {
  const [mine, theirs] = [pull(12, { wishes: [wish("w", 1, "can")] }), pull(21, { by: "elif", repository: "elif/till", wishes: [wish("v", 1, "can")] })];
  const app = await open([rule("changes", { name: "Of deniz" }), rule("changes", { name: "Of elif", login: "elif" })], { often: byLogin({ deniz: answer({ mine: [mine] }), elif: answer({ login: "elif", mine: [theirs] }) }), places: byLogin({ deniz: places(["deniz/shop"]), elif: places(["elif/till"], "elif") }) }, two);
  await app.pass(9000);
  assert.deepEqual(app.store.get("log").map((one) => [one.name, one.what]).sort(), [["Of deniz", "deniz/shop #12"], ["Of elif", "elif/till #21"]]);
  const said = (as) => app.calls.filter(([first]) => first === "gh").map((call, i) => [call, app.as[i][1]]).filter(([, login]) => login === as).map(([call]) => call.join(" ")).join("\n");
  assert.match(said("deniz"), /repo:deniz\/shop/);
  assert.match(said("elif"), /repo:elif\/till/);
  assert.doesNotMatch(said("deniz"), /elif\/till/);
  assert.doesNotMatch(said("elif"), /deniz\/shop/);
  // Each card says for whom it works.
  assert.match(app.shows(), /Of deniz[^]*@deniz[^]*Of elif[^]*@elif/);
  fits(app);
});

test("one question for each login and look, and which logins there are is asked once", async () => {
  const app = await open([rule("failed", { where: { whose: "mine" } }), rule("changes", { where: { whose: "mine" } }), rule("failed", { login: "elif", where: { whose: "mine" } })], { often: (args, app_, as) => answer({ login: as, mine: [pull(12, { by: as })] }) }, two);
  await app.pass(61000);
  assert.deepEqual([askedAs(app, "deniz"), askedAs(app, "elif"), app.of("logins").length], [3, 3, 1]);
  await app.pass(3600000);
  assert.equal(app.of("logins").length, 1);
});

test("whatever is asked or changed goes as the login of the rule, also when `gh` uses another one", async () => {
  const node = pull(12, { by: "elif", approvals: [approval("deniz", 5), approval("can", 3)] });
  const app = await open([rule("approvals", { login: "Elif", then: [...label, { kind: "tell" }] })], { often: answer({ login: "elif", mine: [node] }), places: places(["deniz/shop"], "elif"), before: before(node, { login: "elif" }) }, two);
  assert.equal(changes(app).length, 1);
  assert.match(app.shows(), /Add a label · done/);
  await app.pass(31000);
  assert.deepEqual([...new Set(app.as.map((one) => one.join(" ")))].sort(), ["api elif", "config "]);
});

test("`gh` uses another login by itself: that changes nothing for the rules of the first", async () => {
  const wishes = [wish("a")];
  const app = await open([rule("changes")], { often: () => answer({ mine: [pull(12, { wishes: [...wishes] })] }) }, two);
  app.accounts = { ...two.accounts, active: "elif" };
  wishes.push(wish("b", 0));
  await app.pass(65000);
  assert.deepEqual([app.of("notify").length, askedAs(app, "elif")], [2, 0]);
  assert.doesNotMatch(app.shows(), /Rests/);
});

test("an answer of another viewer than the rule's login is not believed, and the others go on", async () => {
  const [mine, theirs] = [pull(12, { wishes: [wish("w")] }), pull(21, { wishes: [wish("v")] })];
  const app = await open([rule("changes", { login: "elif" }), rule("changes")], { often: byLogin({ deniz: answer({ mine: [mine] }), elif: answer({ login: "deniz", mine: [theirs] }) }), places: (args, app_, as) => places([], as) }, two);
  assert.deepEqual(app.of("notify").map(([title]) => title), ["Changes wanted: deniz/shop #12"]);
  assert.match(app.shows(), /@elif: `gh` is not logged in/);
  assert.doesNotMatch(app.shows(), /@deniz: `gh`/);
});

test("right before a change an answer of another viewer stops it", async () => {
  const node = pull(12, { approvals: twice });
  const [mine, theirs] = [before(node), before(node, { login: "elif" })];
  let n = 0;
  const app = await open([rule("approvals", { then: [...label, { kind: "add", label: "ready" }] })], { often: answer({ mine: [node] }), before: () => ((n += 1) === 1 ? mine : theirs) });
  assert.equal(changes(app).length, 1);
  assert.match(app.shows(), /not logged in as this rule's account/);
});

test("`gh` has lost a login: its rules rest and say so, the others go on, and they wake when it is back", async () => {
  const wishes = { deniz: [], elif: [] };
  const often = (args, app, as) => answer({ login: as, mine: [pull(12, { by: as, wishes: [...wishes[as]] })] });
  const app = await open([rule("changes", { name: "Of elif", login: "elif" }), rule("changes", { name: "Of deniz" })], { often, places: (args, app_, as) => places(["deniz/shop"], as) }, { accounts: { logins: ["deniz"], active: "deniz" } });
  assert.match(app.shows(), /Rests: `gh` is not logged in as @elif/);
  fits(app);
  wishes.deniz.push(wish("w", 0, "can"));
  await app.pass(31000);
  assert.deepEqual([app.of("notify").length, askedAs(app, "elif")], [1, 0]);
  app.accounts = { logins: ["deniz", "elif"], active: "elif" };
  await app.pass(31000);
  assert.doesNotMatch(app.shows(), /Rests/);
  assert.ok(askedAs(app, "elif") > 0);
  wishes.elif.push(wish("v", -1.2, "can"));
  await app.pass(31000);
  assert.equal(app.of("notify").length, 2);
});

test("a login is gone while its rules are at work: nothing of it stays, and it is not asked for again and again", async () => {
  const app = await open([rule("failed", { login: "elif", where: { whose: "mine" } }), rule("failed", { where: { whose: "mine" } })], { often: (args, app_, as) => answer({ login: as, mine: [pull(12, { by: as })] }) }, two);
  app.accounts = { logins: ["deniz"], active: "deniz" };
  await app.pass(3600000);
  assert.match(app.shows(), /Rests: `gh` is not logged in as @elif/);
  assert.ok(app.of("logins").length <= 8, String(app.of("logins").length));
  assert.ok(askedAs(app, "deniz") > 100);
});

test("a login that was gone and is back begins without what was known of it", async () => {
  const app = await open([rule("failed", { login: "elif" }), rule("failed")], { often: (args, app_, as) => answer({ login: as, mine: [pull(12, { by: as })] }), places: (args, app_, as) => places([`${as}/shop`], as) }, two);
  assert.equal(asked(app, "places").length, 2);
  app.accounts = { logins: ["deniz"], active: null };
  await app.pass(31000);
  app.accounts = { logins: ["deniz", "elif"], active: "elif" };
  await app.pass(31000);
  assert.equal(asked(app, "places").length, 3);
});

test("two logins never wait for each other, also after one of them was gone", async () => {
  let isSlow = false;
  const often = (args, app_, as) => (as === "elif" && isSlow ? new Promise(() => {}) : answer({ login: as, mine: [pull(12, { by: as })] }));
  const app = await open([rule("failed", { login: "deniz", where: { whose: "mine" } }), rule("failed", { login: "elif", where: { whose: "mine" } })], { often }, two);
  app.accounts = { logins: ["elif"], active: "elif" };
  await app.pass(31000);
  app.accounts = { logins: ["deniz", "elif"], active: "deniz" };
  await app.pass(31000);
  isSlow = true;
  await app.pass(31000);
  const n = askedAs(app, "deniz");
  await app.pass(61000);
  assert.equal(askedAs(app, "deniz"), n + 2);
});

test("a login that gets no answer, or was asked too often, stops no other", async () => {
  for (const [often, words] of [[() => new Promise(() => {}), null], [fail("API rate limit exceeded"), /@elif: GitHub was asked too often/]]) {
    const app = await open([rule("failed", { login: "elif", where: { whose: "mine" } }), rule("failed", { where: { whose: "mine" } })], { often: (args, app_, as) => (as === "elif" ? (typeof often === "function" ? often() : often) : answer({ mine: [pull(12)] })) }, two);
    await app.pass(61000);
    assert.deepEqual([askedAs(app, "deniz"), askedAs(app, "elif")], [3, 1]);
    if (words) assert.match(app.shows(), words);
    assert.doesNotMatch(app.shows(), /@deniz: /);
    fits(app);
  }
});

test("many logins do not ask too much at once", async () => {
  const logins = Array.from({ length: 12 }, (_, i) => `d${i}`);
  const app = await open(logins.map((login) => rule("failed", { login, where: { whose: "mine" } })), { often: (args, app_, as) => new Promise((done) => setImmediate(() => done(ok(answer({ login: as }))))) }, { accounts: { logins, active: "d0" } });
  await app.settle();
  await app.settle();
  assert.deepEqual(logins.map((login) => askedAs(app, login)), logins.map(() => 1));
  assert.doesNotMatch(app.shows(), /at once/);
});

test("the same event for rules of two logins is one of each", async () => {
  const node = pull(12, { by: "can", wishes: [wish("w", 1, "ada")] });
  const app = await open([rule("changes", { name: "A" }), rule("changes", { name: "B", login: "elif" })], { often: (args, app_, as) => answer({ login: as, theirs: [node] }), places: (args, app_, as) => places(["deniz/shop"], as) }, two);
  assert.deepEqual(app.store.get("log").map((one) => one.name).sort(), ["A", "B"]);
});

test("a new rule is for the account that Weavr uses if `gh` has it, else for the active one, and one can choose", async () => {
  const make = async (more) => {
    const app = await open([], { places: (args, app_, as) => places([`${as}/shop`], as), often: (args, app_, as) => answer({ login: as }) }, more);
    await app.press("New rule").catch(() => {});
    await app.press("Empty rule");
    await app.choose("add", "tell");
    return app;
  };
  const account = (app) => app.parts("choice").find((one) => one.id === "account");
  const logins = ["deniz", "elif"];
  assert.equal(account(await make({ ...two, login: "Elif" })).value, "elif");
  assert.equal(account(await make({ accounts: { logins, active: "elif" }, login: "can" })).value, "elif");
  assert.equal(account(await make({ ...two, login: null })).value, "deniz");
  const one = await make({ login: "can" });
  assert.equal(account(one), undefined);
  await one.press("Save and turn on");
  assert.equal(one.store.get("rules")[0].login, "deniz");
  const app = await make(two);
  fits(app);
  assert.deepEqual(account(app).choices.map((choice) => choice.id), logins);
  await app.choose("account", "elif");
  await app.press("Save and turn on");
  assert.equal(app.store.get("rules")[0].login, "elif");
  assert.ok(askedAs(app, "elif") > 0);
});

test("the form of a rule whose login is gone still names it, and offers the others", async () => {
  const app = await open([rule("failed", { login: "can", name: "Red" })]);
  await app.press("Change");
  const account = app.parts("choice").find((one) => one.id === "account");
  assert.deepEqual([account.value, account.choices.map((one) => one.id)], ["can", ["can", "deniz"]]);
  fits(app);
  await app.press("Save and turn on");
  assert.equal(app.store.get("rules")[0].login, "can");
});

// ---- trying again ----

const canPress = (app, name) => app.shows().includes(`[${name}]`);
const busy = () => { throw new Error("the agent was not free in time"); };

test("the agent was not free: one press does what was not done, and what was done is not done twice", async () => {
  const node = pull(12, { approvals: twice });
  let isFree = false;
  const app = await open([rule("approvals", { then: [...label, send(), { kind: "tell" }] })], { often: answer({ mine: [node] }), before: before(node) }, { terminals: [terminal("api", "done")], send: () => isFree || busy() });
  assert.deepEqual(steps(app)[0].map((step) => step.did ?? step.why ?? null), ["done", "notFree", null]);
  assert.ok(canPress(app, "Try again"));
  fits(app);
  isFree = true;
  const before_ = asked(app, "before").length;
  await app.press("Try again");
  assert.deepEqual([changes(app).length, app.of("send").length], [1, 2]);
  assert.ok(asked(app, "before").length > before_, "GitHub is asked again right before");
  assert.deepEqual(steps(app), [[{ kind: "add", did: "done" }, { kind: "send", did: "done" }, { kind: "tell", did: "done" }]]);
  assert.ok(!canPress(app, "Try again"));
});

test("still not free: it can be tried once more, and each press does it once", async () => {
  let say = null;
  const app = await open([rule("changes", { then: [send()] })], wishedNow(), { terminals: [terminal("api", "done")], send: (id, line, now) => (now.of("send").length === 1 ? busy() : new Promise((_, no) => { say = no; })) });
  await app.press("Try again");
  assert.ok(!canPress(app, "Try again"), "while it waits there is nothing to press");
  say(new Error("the agent was not free in time"));
  await app.settle();
  assert.ok(canPress(app, "Try again"));
  assert.equal(app.of("send").length, 2);
  assert.equal(app.store.get("log").length, 1);
});

test("the button is there after a restart, and what was done stays done", async () => {
  const node = pull(12, { approvals: twice });
  const github = { often: answer({ mine: [node] }), before: before(node) };
  const app = await open([rule("approvals", { then: [...label, send()] })], github, { terminals: [terminal("api", "done")], send: busy });
  const next = await start({ now: NOW + 3 * 3600000, store: Object.fromEntries(app.store), exec: gh(github), terminals: [terminal("api", "done")] });
  assert.deepEqual([changes(next), next.of("send")], [[], []]);
  await next.press("Try again");
  assert.deepEqual([changes(next), next.of("send").length], [[], 1]);
});

test("closed in the middle of trying again: nobody knows, so there is no button", async () => {
  const app = await open([rule("changes", { then: [send()] })], wishedNow(), { terminals: [terminal("api", "done")], send: (id, line, now) => (now.of("send").length === 1 ? busy() : new Promise(() => {})) });
  await app.press("Try again");
  const next = await start({ now: NOW + 5000, store: Object.fromEntries(app.store), exec: gh(wishedNow()), terminals: [terminal("api", "done")] });
  assert.match(next.shows(), /not certain/);
  assert.ok(!canPress(next, "Try again"));
});

test("while GitHub is asked again nobody can press twice, and closed then it is not certain", async () => {
  let isAsking = false;
  const node = pull(12, { wishes: [wish("w")] });
  const app = await open([rule("changes", { then: [send()] })], { ...wishedNow(), before: () => { isAsking = true; return new Promise(() => {}); } }, { terminals: [terminal("api", "done")], send: busy });
  await app.press("Try again");
  assert.ok(isAsking);
  assert.ok(!canPress(app, "Try again"));
  const next = await start({ now: NOW + 5000, store: Object.fromEntries(app.store), exec: gh({ often: answer({ mine: [node] }) }) });
  assert.ok(!canPress(next, "Try again"));
  assert.match(next.shows(), /not certain/);
});

test("a pull request that is over by then is not run, nor one of others or with other labels", async () => {
  const of = { by: "can", wishes: [wish("w")], labels: ["ready"] };
  for (const [more, words] of [[{ state: "MERGED", mergedAt: ago(0) }, /not so any more/], [{ state: "CLOSED" }, /not so any more/], [{ labels: [] }, /labels are others/], [{ ...stranger }, /from outside/], [{}, null]]) {
    const app = await open([rule("changes", { where: { with: "ready" }, then: [send()] })], { often: answer({ theirs: [pull(12, of)] }), before: before(pull(12, { ...of, ...more })) }, { terminals: [terminal("api", "done")], send: busy });
    await app.press("Try again");
    assert.equal(app.of("send").length, words ? 1 : 2);
    if (words) assert.match(app.shows(), words);
  }
});

test("no button: a no, what is not certain, a rule that is off, gone or paused, and a rule for other repositories runs nothing", async () => {
  for (const said of ["the person said no", "nobody knows whether the agent was started"]) {
    const app = await open([rule("changes", { then: [send()] })], wishedNow(), { terminals: [terminal("api", "done")], send: () => { throw new Error(said); } });
    assert.ok(!canPress(app, "Try again"), said);
  }
  const app = await open([rule("changes", { id: "r", name: "Red", then: [send()] })], wishedNow(), { terminals: [terminal("api", "done")], send: busy });
  await app.press("Red");
  assert.ok(!canPress(app, "Try again"));
  await app.press("Red");
  await app.press("Pause all");
  assert.ok(!canPress(app, "Try again"));
  await app.press("Go on");
  assert.ok(canPress(app, "Try again"));
  const moved = await start({ now: NOW, store: { ...Object.fromEntries(app.store), rules: [{ ...app.store.get("rules")[0], where: { ...app.store.get("rules")[0].where, repositories: ["elif/till"] } }] }, exec: gh(wishedNow()), terminals: [terminal("api", "done")] });
  await moved.press("Try again");
  assert.deepEqual(moved.of("send"), []);
  const gone = await start({ now: NOW, store: { ...Object.fromEntries(app.store), rules: [] }, exec: gh(wishedNow()) });
  assert.doesNotMatch(gone.shows(), /Try again/);
});

test("the chosen agent is always busy: its owner takes a free one, and tries again with that", async () => {
  const web = { id: "web", name: "web", workspace: "shop" };
  const app = await open([rule("changes", { then: [{ ...either[0], to: web }] })], wishedNow(), { ...demo, terminals: [terminal("web", "working"), terminal("api", "done")], send: (id) => id === "api" || busy() });
  await app.press("Change");
  await app.choose(app.parts("choice").find((one) => one.id.startsWith("who ")).id, "any");
  await app.press("Save and turn on");
  await app.press("Try again");
  assert.deepEqual(app.of("send").map(([id]) => id), ["web", "api"]);
});

test("when it cannot be kept that it is tried again, it is not", async () => {
  const kept = new Map(Object.entries({ rules: [rule("changes", { id: "r", then: [send()] })], mind: { seen: { r: {} } } }));
  let isFull = false;
  const store = { get: (key, otherwise = null) => structuredClone(kept.get(key)) ?? otherwise, set: async (key, value) => { if (isFull) throw new Error("more than 1 MB"); kept.set(key, structuredClone(value)); }, remove: async () => {}, keys: () => [] };
  const app = await start({ now: NOW, exec: gh(wishedNow()), terminals: [terminal("api", "done")], send: busy, more: { store } });
  isFull = true;
  await app.press("Try again");
  assert.equal(app.of("send").length, 1);
});

test("an agent that waits: tried again only while it still waits for the same", async () => {
  const waits = (minutes) => terminal("api", "waiting", { since: NOW - minutes * 60000 });
  const of = rule("waited", { then: [{ kind: "send", workspace: "till", text: "Look" }] });
  for (const [now, n] of [[waits(6), 1], [waits(0), 0], [terminal("api", "working"), 0]]) {
    const app = await open([of], {}, { terminals: [waits(6)] });
    assert.match(app.shows(), /No agent in the workspace till/);
    app.terminals = [now, terminal("other", "done", { workspace: "till" })];
    await app.press("Try again");
    assert.equal(app.of("send").length, n);
  }
});

test("nobody can be asked for this rule: said, and it is not called asking", async () => {
  for (const [of, more, words] of [[{ login: "can", then: [{ kind: "add", label: "" }] }, {}, /`gh` is not logged in as @can/], [{ then: [{ kind: "add", label: "" }] }, { accounts: { logins: [], active: null } }, /`gh` is not logged in as @deniz/]]) {
    const app = await formOf(of, more);
    assert.match(app.shows(), words);
    assert.doesNotMatch(app.shows(), /Asking GitHub/);
    fits(app);
  }
  const empty = await open([], {}, { accounts: { logins: [], active: null } });
  await empty.press("Empty rule");
  assert.match(empty.shows(), /`gh` is not logged in\. Run/);
  assert.doesNotMatch(empty.shows(), /Asking GitHub/);
  const agents = await formOf({ then: [{ kind: "add", label: "x" }] });
  await agents.choose("kind", "finished");
  assert.doesNotMatch(agents.shows(), /Asking GitHub/);
  assert.equal(choiceBy(agents, "label "), undefined);
});

test("what Weavr shows first is said once, however many steps there are", async () => {
  const app = await formOf({ then: [send(), send(), either[0]] }, demo);
  assert.equal(app.shows().match(/shows you each line/g).length, 1);
});

// ---- ready texts ----

const field = (app, label) => app.parts("field").find((one) => one.label === label);
const ORIGINAL = "The checks of pull request {repository} #{number} failed. Find out why and tell me. Change nothing yet. {address}";

test("a new step begins with the ready text of its event, and follows when another event is chosen", async () => {
  const app = await open([], {}, demo);
  await app.press("Empty rule");
  await app.choose("kind", "failed");
  await app.choose("add", "start");
  assert.equal(field(app, WORDS.en.form.text).now, ORIGINAL);
  await app.choose("kind", "finished");
  assert.doesNotMatch(field(app, WORDS.en.form.text).now, /[{}]/);
  assert.doesNotMatch(app.shows(), /In braces only/);
  await app.type(field(app, WORDS.en.form.text).id, "Go on");
  await app.choose("kind", "failed");
  assert.equal(field(app, WORDS.en.form.text).now, "Go on", "what its owner wrote stays");
});

test("ready texts are changed on their page, for each kind and language, and go back", async () => {
  const app = await open([rule("failed", { name: "Red", on: false, then: [send("Mine")] })], {}, demo);
  await app.press("Ready texts");
  await app.choose("ready kind", "failed");
  for (const words of [/\{repository\}[^]*such as deniz\/shop/, /\{number\}/, /\{address\}/, /\{branch\}/, /This is the original/]) assert.match(app.shows(), words);
  fits(app);
  assert.equal(field(app, WORDS.en.ready.text).now, ORIGINAL);
  await app.type(field(app, WORDS.en.ready.text).id, "See {address}");
  assert.equal(app.store.get("texts").en.ready.failed, "See {address}");
  await app.press("Back");
  await app.press("New rule");
  await app.press("Checks failed: tell the agent that works there");
  assert.equal(field(app, WORDS.en.form.text).now, "See {address}");
  await app.press("Back");
  assert.equal(app.store.get("rules")[0].then[0].text, "Mine");
  // In the other language it is that one's own.
  const other = await start({ now: NOW, language: "tr", store: Object.fromEntries(app.store), exec: gh({}) });
  await other.press(WORDS.tr.ready.title);
  await other.choose("ready kind", "failed");
  assert.match(field(other, WORDS.tr.ready.text).now, /kontrolleri/);
  fits(other);
  const next = await start({ now: NOW, store: Object.fromEntries(app.store), exec: gh({}) });
  await next.press("Ready texts");
  await next.choose("ready kind", "failed");
  assert.equal(field(next, WORDS.en.ready.text).now, "See {address}");
  await next.press("Back to the original");
  assert.equal(field(next, WORDS.en.ready.text).now, ORIGINAL);
  assert.equal(next.store.get("texts").en.ready.failed, undefined);
});

test("a ready text that could not be used is not kept, and that is said", async () => {
  const app = await open([rule("failed", { on: false })]);
  await app.press("Ready texts");
  const id = field(app, WORDS.en.ready.text).id;
  await app.type(id, "Good {number}");
  await app.type(id, "Look at {title}");
  assert.match(app.shows(), /Not kept yet: In braces only/);
  fits(app);
  assert.equal(app.store.get("texts").en.ready.requested, "Good {number}");
  await app.type(id, "");
  assert.equal(app.store.get("texts").en.ready.requested, undefined, "empty is the original");
});

test("the text of a step becomes the ready one with a press, if it can be one", async () => {
  const app = await formOf({ then: [send("Look at {number}")] });
  await app.press("Use this from now on");
  assert.equal(app.store.get("texts").en.ready.failed, "Look at {number}");
  assert.doesNotMatch(app.shows(), /Use this from now on/);
  await app.choose("add", "send");
  assert.equal(app.parts("field").filter((one) => one.label === WORDS.en.form.text)[1].now, "Look at {number}");
  await app.type(field(app, WORDS.en.form.text).id, "Look at {title}");
  assert.doesNotMatch(app.shows(), /Use this from now on/);
  fits(app);
});

test("what a notice says can be changed; empty means the original", async () => {
  const run = async (texts) => (await open([rule("changes")], { often: answer({ mine: [pull(12, { wishes: [wish("w")] })] }) }, { store: { texts } })).of("notify");
  assert.deepEqual(await run({ en: { notices: { changes: "Somebody wants more in {what}, {what}" } } }), [["Somebody wants more in deniz/shop #12, deniz/shop #12", "Changes are wanted"]]);
  for (const texts of [{ en: { notices: { changes: "" } } }, { tr: { notices: { changes: "Bak: {what}" } } }, { en: { notices: { changes: "{title}" } } }]) assert.deepEqual((await run(texts)).map(([title]) => title), ["Changes wanted: deniz/shop #12"]);
  const turkish = await open([rule("changes")], wishedNow(), { language: "tr", store: { texts: { en: { notices: { changes: "More in {what}" } }, tr: { notices: { changes: "Bak: {what}" } } } } });
  assert.deepEqual(turkish.of("notify").map(([title]) => title), ["Bak: deniz/shop #12"]);
  const app = await open([rule("changes", { on: false })]);
  await app.press("Ready texts");
  await app.choose("ready kind", "changes");
  assert.match(app.shows(), /Empty means the original: Changes wanted: \{what\}/);
  await app.type(field(app, WORDS.en.ready.notice).id, "More in {what}");
  assert.equal(app.store.get("texts").en.notices.changes, "More in {what}");
  await app.type(field(app, WORDS.en.ready.notice).id, "");
  assert.equal(app.store.get("texts").en.notices.changes, undefined);
});

// ---- what an earlier version kept ----

/** As version 1.3.0 left it: rules of two logins, of which `gh` used deniz, and what had happened. */
const of130 = () => ({
  login: "deniz", paused: false, workspaces: ["shop"],
  rules: [
    { id: "1766740000000 1", name: "Mine", on: true, login: "deniz", since: NOW - 7200000, stopped: false, when: { kind: "changes", count: 2, minutes: 5 }, where: { repositories: ["deniz/shop"], whose: "mine", with: "ready", without: "", workspace: null, strangers: false }, then: [{ kind: "send", workspace: null, text: "Look at {address}", to: { id: "web", name: "web", workspace: "shop" } }, { kind: "tell" }] },
    { id: "1766740000000 2", name: "Rested", on: true, login: "elif", since: NOW - 7200000, stopped: false, when: { kind: "changes", count: 2, minutes: 5 }, where: { repositories: null, whose: "both", with: "", without: "", workspace: null, strangers: false }, then: [{ kind: "tell" }] },
  ],
  mind: { seen: { "1766740000000 1": { "deniz/shop#12 changes old": NOW - 3600000 } }, times: { "1766740000000 1": [NOW - 600000] }, caused: {}, given: {}, left: { "1766740000000 1": 2 } },
  log: [{ id: "1766740000000 9", at: NOW - 600000, name: "Mine", kind: "changes", what: "deniz/shop #12", address: "https://github.com/deniz/shop/pull/12", steps: [{ kind: "send", why: "notFree" }, { kind: "tell" }] }],
});

test("what 1.3.0 kept goes on: nothing runs twice, what is new runs, and a rule that rested wakes with what comes next", async () => {
  const wishes = { deniz: [wish("old", 11, "can")], elif: [wish("there", 1, "can")] };
  const often = (args, app_, as) => answer({ login: as, mine: [pull(as === "elif" ? 21 : 12, { by: as, labels: ["Ready"], wishes: [...wishes[as]] })] });
  const app = await start({ now: NOW, store: of130(), exec: gh({ often, places: (args, app_, as) => places([], as) }), terminals: [terminal("web", "done")], ...two });
  assert.deepEqual([app.of("send"), app.of("notify")], [[], []]);
  for (const words of [/\[x\] Mine/, /\[x\] Rested/, /2 from people outside/, /deniz\/shop #12/, /Nobody said yes/]) assert.match(app.shows(), words);
  // What has to be known for that was not kept then.
  assert.doesNotMatch(app.shows(), /Try again/);
  fits(app);
  wishes.deniz.push(wish("new", 0, "can"));
  wishes.elif.push(wish("next", 0, "can"));
  await app.pass(40000);
  assert.deepEqual([app.of("send").map(([id]) => id), app.of("notify").flat().join(" ").match(/#\d+/g).sort()], [["web"], ["#12", "#21"]]);
  assert.deepEqual(app.store.get("rules").map((one) => one.login), ["deniz", "elif"]);
});

// ---- pausing ----

test("pause all: nothing is asked or done, and what happened meanwhile is no event", async () => {
  let now = answer({ mine: [pull(12)] });
  const app = await open([rule("changes")], { often: () => now });
  await app.press("Pause all");
  const before_ = app.of("gh").length;
  now = answer({ mine: [pull(12, { wishes: [wish("w", -5)] })] });
  await app.pass(600000);
  assert.deepEqual([asked(app, "often").length, app.of("notify").length], [1, 0]);
  assert.ok(before_ > 0);
  assert.match(app.shows(), /All rules are paused/);
  await app.press("Go on");
  assert.equal(app.of("notify").length, 0);
  await app.pass(40000);
  assert.equal(app.of("notify").length, 0);
});

test("pausing in the middle of a rule stops it before its next step", async () => {
  const node = pull(12, { wishes: [wish("w")] });
  let say = null;
  const app = await open([rule("changes", { then: [send(), ...label] }), rule("changes", { then: [send("One"), send("Two")] })], { often: answer({ mine: [node] }), before: before(node) }, { terminals: [terminal("api", "working")], send: () => new Promise((done) => { const now = say; say = () => { now?.(true); done(true); }; }) });
  assert.match(app.shows(), /Give the agent a line · waits/);
  await app.press("Pause all");
  say(true);
  await app.settle();
  assert.deepEqual([changes(app), app.of("send").length], [[], 2]);
  assert.match(app.shows(), /turned off/);
});

test("paused between two workflows that run again, the second is left alone", async () => {
  const red = pull(12, { checks: "FAILURE", runs: [check("test", "FAILURE", 1, 501), check("build", "FAILURE", 1, 502)] });
  let done = null;
  const app = await open([rule("failed", { then: [{ kind: "again" }] })], { often: answer({ mine: [red] }), before: before(red), change: () => new Promise((end) => { done = end; }) });
  assert.equal(changes(app).length, 1);
  await app.press("Pause all");
  done(ok("{}"));
  await app.settle();
  assert.equal(changes(app).length, 1);
});

test("turned off and on in the middle, a rule does not go on where it was", async () => {
  let say = null;
  const app = await open([rule("changes", { name: "Red", then: [send("One"), send("Two")] })], { often: answer({ mine: [pull(12, { wishes: [wish("w")] })] }) }, { terminals: [terminal("api", "working")], send: () => new Promise((done) => { say = done; }) });
  await app.press("Red");
  await app.pass(1000);
  await app.press("Red");
  say(true);
  await app.settle();
  assert.deepEqual(app.of("send").map(([, text]) => text), ["One"]);
});

test("a rule that is turned off and on begins with what is there", async () => {
  const node = pull(12, { wishes: [wish("w", 1)] });
  const app = await open([rule("changes", { name: "Red", on: false })], { often: answer({ mine: [node] }) });
  assert.match(app.shows(), /No rule is on/);
  assert.equal(asked(app, "often").length, 0);
  await app.press("Red");
  await app.pass(60000);
  assert.ok(asked(app, "often").length >= 2);
  assert.deepEqual(app.of("notify"), []);
});

// ---- starting agents ----

const begins = [{ kind: "start", agent: "a1", workspace: null, text: "Look at {address}" }];
test("an app that cannot start agents: the rule is off and says why, the others work", async () => {
  const app = await open([rule("changes", { name: "Start", then: begins }), rule("changes")], { often: answer({ mine: [pull(12, { wishes: [wish("w")] })] }) });
  assert.match(app.shows(), /\[ \] Start/);
  assert.match(app.shows(), /does not let this mod start agents/);
  assert.equal(app.of("notify").length, 1);
  await app.press("Start");
  assert.match(app.shows(), /\[ \] Start/);
});

test("an app that can: the agent gets the task, and its end is no event", async () => {
  const app = await open([rule("changes", { then: begins }), rule("finished")], { often: answer({ mine: [pull(12, { wishes: [wish("w")] })] }) }, { agents: [{ id: "a1", name: "Demo Agent" }], terminals: [terminal("api", "quiet")] });
  assert.deepEqual(app.of("start"), [[{ agent: "a1", workspace: "shop", name: "shop #12", task: "Look at https://github.com/deniz/shop/pull/12" }]]);
  for (const state of ["working", "done"]) { app.terminals = [terminal("new1", state)]; await app.hear("terminals", app.terminals); }
  assert.deepEqual(app.of("notify"), []);
});

test("the app tells its agents a moment later: they can be chosen, and what happened meanwhile is done", async () => {
  const github = { often: answer({ mine: [pull(12, { wishes: [wish("w")] })] }) };
  const app = await open([rule("changes", { then: begins })], github, { agents: [], terminals: [terminal("api", "quiet")] });
  assert.deepEqual(app.of("start"), []);
  app.agents = [{ id: "a1", name: "Demo Agent" }];
  await app.pass(60000);
  assert.equal(app.of("start").length, 1);
  await app.press("New rule");
  await app.press("Empty rule");
  await app.choose("add", "start");
  assert.match(app.shows(), /Demo Agent/);
  assert.doesNotMatch(app.shows(), /Choose an agent/);
});

test("no agent can be started here: the rules without one still work", async () => {
  const github = { often: answer({ mine: [pull(12, { wishes: [wish("w")] })] }) };
  const app = await open([rule("changes", { then: begins }), rule("changes")], github, { agents: [], terminals: [terminal("api", "quiet")] });
  await app.pass(60000);
  assert.deepEqual(app.of("start"), []);
  assert.equal(app.of("notify").filter(([title]) => !/not finish/i.test(title)).length >= 1, true);
});

const either = [{ ...begins[0], open: true }];
const demo = { agents: [{ id: "a1", name: "Demo Agent" }] };
const wished = { often: answer({ mine: [pull(12, { wishes: [wish("w")] })] }) };
const steps = (app) => app.store.get("log").map((one) => one.steps);
test("an agent that is free there gets the task, and how that ends is no event", async () => {
  const app = await open([rule("changes", { then: either }), rule("finished")], wished, { ...demo, terminals: [terminal("api", "done")] });
  assert.deepEqual([app.of("send"), app.of("start")], [[["api", "Look at https://github.com/deniz/shop/pull/12"]], []]);
  assert.match(app.shows(), /Give the agent a line · done/);
  for (const state of ["working", "done"]) { app.terminals = [terminal("api", state)]; await app.hear("terminals", app.terminals); }
  assert.deepEqual(app.of("notify"), []);
});

test("all there are at work or wait for the person: a new one starts, and that is what is said", async () => {
  const app = await open([rule("changes", { then: either })], wished, { ...demo, terminals: [terminal("api", "working"), terminal("web", "waiting")] });
  assert.deepEqual([app.of("send").length, app.of("start").length], [0, 1]);
  assert.match(app.shows(), /Start an agent · done/);
});

test("a rule from before the choice starts a new one, also when somebody is free", async () => {
  const app = await open([rule("changes", { then: begins })], wished, { ...demo, terminals: [terminal("api", "done")] });
  assert.deepEqual([app.of("send").length, app.of("start").length], [0, 1]);
});

test("a line that was not given stays so: no new agent starts for the same event", async () => {
  for (const [said, words, notices] of [["the person said no", /Give the agent a line · You said no/, 0], ["the agent was not free", /Give the agent a line · Nobody said yes/, 1], ["there is no such terminal", /Give the agent a line · Weavr did not do it/, 1]]) {
    const app = await open([rule("changes", { then: either })], wished, { ...demo, terminals: [terminal("api", "done")], send: () => { throw new Error(said); } });
    await app.pass(60000);
    assert.deepEqual([app.of("send").length, app.of("start").length, app.of("notify").length], [1, 0, notices], said);
    assert.match(app.shows(), words);
  }
});

test("whether somebody is free is asked right before: one that went to work meanwhile is left alone", async () => {
  const node = pull(12, { wishes: [wish("w")] });
  const app = await open([rule("changes", { then: [...label, ...either] })], { ...wished, before: before(node), change: (_, now) => { now.terminals = [terminal("api", "working")]; return ok("{}"); } }, { ...demo, terminals: [terminal("api", "done")] });
  assert.deepEqual([changes(app).length, app.of("send").length, app.of("start").length], [1, 0, 1]);
});

test("while a line for an agent is on its way it is not free, and afterwards it is again", async () => {
  const wishes = [wish("a"), wish("b")];
  let say = null;
  const app = await open([rule("changes", { then: either })], { often: () => answer({ mine: [pull(12, { wishes: [...wishes] })] }) }, { ...demo, terminals: [terminal("api", "done")], send: () => new Promise((_, no) => { say = no; }) });
  assert.deepEqual([app.of("send").length, app.of("start").length], [1, 1]);
  assert.deepEqual(steps(app).map(([one]) => [one.kind, one.waits ?? one.did]).sort(), [["send", true], ["start", "done"]]);
  say(new Error("the person said no"));
  await app.settle();
  wishes.push(wish("c", -0.1));
  await app.pass(31000);
  assert.deepEqual([app.of("send").length, app.of("start").length], [2, 1]);
});

test("two steps for whoever is free go to two agents", async () => {
  const app = await open([rule("changes", { then: [...either, ...either] })], wished, { ...demo, terminals: [terminal("api", "done"), terminal("web", "done")] });
  assert.deepEqual([app.of("send").map(([id]) => id), app.of("start")], [["api", "web"], []]);
});

test("one that has a line and has not begun with it is not free", async () => {
  const wishes = [wish("a")];
  const app = await open([rule("changes", { then: either })], { often: () => answer({ mine: [pull(12, { wishes: [...wishes] })] }) }, { ...demo, terminals: [terminal("api", "done")] });
  wishes.push(wish("b", -0.1));
  await app.pass(31000);
  assert.deepEqual([app.of("send").length, app.of("start").length], [1, 1]);
});

test("trying names who would get it, or says that a new one would start", async () => {
  for (const [state, words] of [["done", /Give api this line:\nLook at https/], ["working", /Start Demo Agent in shop with:\nLook at https/]]) {
    const app = await open([rule("changes", { on: false, then: either })], wished, { ...demo, terminals: [terminal("api", state)] });
    await app.press("Try");
    assert.match(app.shows(), words);
    fits(app);
    assert.deepEqual([app.of("send"), app.of("start")], [[], []]);
  }
});

test("who does it is one question: no one in particular first, then the open agents by workspace, each with its sign", async () => {
  const terminals = [terminal("api", "done"), terminal("web", "working", { workspace: "till", agent: null }), terminal("till", "working", { workspace: "books" }), terminal("cart", "waiting")];
  for (const language of ["en", "tr"]) {
    const { form, empty, whoFor } = WORDS[language];
    const app = await open([], {}, { ...demo, language, terminals });
    await app.press(empty);
    await app.choose("add", "start");
    const who = () => choiceBy(app, "who ");
    assert.deepEqual([who().label, who().value], [form.who, "any"]);
    assert.deepEqual(who().choices, [
      { id: "any", title: form.any, group: form.nobody }, { id: "always", title: form.always, group: form.nobody },
      { id: "to api", title: "api", group: "shop", about: "Demo Agent", state: "done" },
      { id: "to till", title: "till", group: "books", about: "Demo Agent", state: "working" },
      { id: "to cart", title: "cart", group: "shop", about: "Demo Agent", state: "waiting" },
    ]);
    assert.ok(app.shows().includes(form.free));
    fits(app);
    await app.choose(who().id, "always");
    assert.ok(!app.shows().includes(form.free));
    fits(app);
    await app.choose(who().id, "to till");
    assert.ok(app.shows().includes(form.busyNew));
    fits(app);
    await app.type(app.parts("field").find((one) => one.label === form.text).id, "Look");
    await app.press(form.save);
    const [step] = app.store.get("rules")[0].then;
    assert.deepEqual([step.open, step.to], [true, { id: "till", name: "till", workspace: "books" }]);
    assert.ok(app.shows().includes(whoFor("till")));
    fits(app);
  }
});

test("what belongs to a new agent is asked only where one can start", async () => {
  const app = await open([], {}, { ...demo, terminals: [terminal("api", "done")] });
  await app.press("Empty rule");
  await app.choose("add", "send");
  await app.choose("add", "start");
  const has = () => ["who ", "agent ", "workspace "].map((word) => app.parts("choice").filter((one) => one.id.startsWith(word)).length);
  assert.deepEqual(has(), [2, 1, 2]);
  await app.choose(choiceBy(app, "who ").id, "to api");
  assert.deepEqual(has(), [2, 1, 1]);
});

test("a line can be for one agent as well, and then no workspace is asked for", async () => {
  const app = await open([rule("changes", { on: false, then: [send()] })], {}, { ...demo, terminals: [terminal("api", "done")] });
  await app.press("Change");
  const ids = (word) => app.parts("choice").filter((one) => one.id.startsWith(word));
  assert.deepEqual([ids("who ")[0].value, ids("who ")[0].choices.map((one) => one.title), ids("workspace ").length], ["any", [WORDS.en.form.anyLine, "api"], 1]);
  await app.choose(ids("who ")[0].id, "to api");
  assert.equal(ids("workspace ").length, 0);
  assert.match(app.shows(), /If it is not open, the step is not done and you are told/);
  fits(app);
  await app.choose(ids("who ")[0].id, "any");
  assert.equal(ids("workspace ").length, 1);
});

test("a chosen agent that is not open now stays chosen, and is called that", async () => {
  const gone = { id: "old", name: "api", workspace: "shop" };
  const app = await open([rule("changes", { on: false, then: [{ ...either[0], to: gone }] })], {}, { ...demo, terminals: [] });
  await app.press("Change");
  const [who] = app.parts("choice").filter((one) => one.id.startsWith("who "));
  assert.deepEqual([who.value, who.choices.find((one) => one.id === who.value)], ["to old", { id: "to old", title: "api", group: "shop", about: "not open now" }]);
  fits(app);
});

test("the chosen agent gets the line also while it works, and nobody else does when it is gone", async () => {
  const to = { id: "web", name: "web", workspace: "shop" };
  const busy = await open([rule("changes", { then: [{ ...either[0], to }] })], wished, { ...demo, terminals: [terminal("api", "done"), terminal("web", "working")] });
  assert.deepEqual([busy.of("send").map(([id]) => id), busy.of("start")], [["web"], []]);
  const gone = await open([rule("changes", { then: [{ ...send(), to }] })], wished, { ...demo, terminals: [terminal("api", "done")] });
  await gone.pass(60000);
  assert.deepEqual([gone.of("send"), gone.of("start"), gone.of("notify").length], [[], [], 1]);
  assert.match(gone.shows(), /web is not open/);
});

test("the form of a rule from before the choice says that it always starts a new one", async () => {
  const app = await open([rule("changes", { on: false, then: begins })], {}, { ...demo, terminals: [terminal("api", "done")] });
  await app.press("Change");
  assert.match(app.shows(), /Who does it\nWho does it: A new agent every time/);
});

test("where either can happen, both are said: whether a line is shown first, and whether a start is", async () => {
  const seen = async (then, may) => {
    const app = await open([rule("changes", { on: false, then })], {}, { ...demo, terminals: [terminal("api", "done")], more: { may } });
    await app.press("Change");
    return [/shows you each line/, /Lines go to agents without/, /shows you each start/, /Agents start without/].map((words) => words.test(app.shows()));
  };
  assert.deepEqual(await seen(either, { lines: "asks", start: "asks" }), [true, false, true, false]);
  assert.deepEqual(await seen(either, { lines: "unseen", start: "asks" }), [false, true, true, false]);
  assert.deepEqual(await seen(either, { lines: "asks", start: "unseen" }), [true, false, false, true]);
  assert.deepEqual(await seen(either, { lines: "unseen", start: "unseen" }), [false, true, false, true]);
  assert.deepEqual(await seen(begins, { lines: "asks", start: "asks" }), [false, false, true, false]);
  const app = await open([rule("changes", { then: either })], {}, demo);
  assert.match(app.shows(), /shows you each line/);
  assert.match(app.shows(), /Give a free agent the task, or start one/);
});

// ---- making rules ----

test("a rule is made from a template, says what is missing, and begins with what comes next", async () => {
  const node = pull(12, { approvals: twice });
  const app = await open([], { often: answer({ mine: [node] }), before: before(node) });
  await app.press("2 approvals: add a label");
  assert.match(app.shows(), /Choose a label/);
  fits(app);
  await app.choose(choiceBy(app, "label ").id, "label ci:full");
  assert.doesNotMatch(app.shows(), /Choose a label/);
  await app.choose("count", "3");
  await app.press("Save and turn on");
  const [kept] = app.store.get("rules");
  assert.deepEqual([kept.on, kept.login, kept.when.count, kept.then, kept.since], [true, "deniz", 3, [{ kind: "add", label: "CI:full" }], NOW]);
  await app.pass(60000);
  assert.deepEqual(changes(app), []);
  assert.match(app.shows(), /\[x\] 2 approvals: add a label/);
});

test("steps are added, moved and removed; the risk of strangers stands beside its tick", async () => {
  const app = await open([], {}, { terminals: [terminal("api", "quiet")] });
  await app.press("Empty rule");
  assert.match(app.shows(), /Say what the rule does/);
  assert.doesNotMatch(app.shows(), /from outside/);
  await app.choose("add", "tell");
  await app.choose("add", "send");
  assert.match(app.shows(), /\[ \] Also for people from outside/);
  assert.match(app.shows(), /skips people who are not members, forks and bots/);
  assert.ok(!app.parts("choice").find((one) => one.id === "add").choices.some((one) => one.id === "start"), "this app cannot start agents");
  await app.drag(1, 0);
  await app.type(app.parts("field").find((one) => one.label === WORDS.en.form.text).id, "Look at {title}");
  assert.match(app.shows(), /In braces only/);
  fits(app);
  await app.choose("kind", "finished");
  assert.doesNotMatch(app.shows(), /from outside/);
  await app.press("Remove this step");
  assert.doesNotMatch(app.shows(), /In braces only/);
  await app.press("Save and turn on");
  const [kept] = app.store.get("rules");
  assert.deepEqual([kept.login, kept.then], [null, [{ kind: "tell" }]]);
});

const formOf = async (of, more = {}, what = {}) => {
  const app = await open([rule("failed", { on: false, name: "Red", ...of })], what, more);
  await app.press("Change");
  return app;
};
const row = (one, id) => one.choices.find((choice) => choice.id === id);

test("repositories: one choice with ticks, and none ticked means all", async () => {
  const app = await formOf({ then: [send()] });
  const repositories = () => choiceBy(app, "repositories");
  assert.deepEqual([repositories().many, repositories().value, repositories().label, repositories().choices.map((one) => one.id)], [true, [], "All repositories", ["deniz/shop", "elif/till"]]);
  assert.match(app.shows(), /None ticked means all repositories/);
  fits(app);
  await app.tick("repositories", "elif/till");
  assert.doesNotMatch(app.shows(), /None ticked/);
  await app.tick("repositories", "deniz/shop");
  assert.deepEqual(repositories().value, ["deniz/shop", "elif/till"]);
  await app.press("Save and turn on");
  assert.deepEqual(app.store.get("rules")[0].where.repositories, ["deniz/shop", "elif/till"]);
  await app.press("Change");
  await app.tick("repositories", "deniz/shop");
  await app.tick("repositories", "elif/till");
  await app.press("Save and turn on");
  assert.equal(app.store.get("rules")[0].where.repositories, null);
  assert.equal(app.parts("field").length, 0);
});

test("a repository that GitHub does not list stays in the rule and is seen", async () => {
  const app = await formOf({ where: { repositories: ["can/old", "deniz/shop"] } });
  const { value, choices } = choiceBy(app, "repositories");
  assert.deepEqual([value, choices.map((one) => [one.id, one.about])], [["can/old", "deniz/shop"], [["can/old", WORDS.en.form.notListed], ["deniz/shop", undefined], ["elif/till", undefined]]]);
  await app.tick("repositories", "elif/till");
  await app.press("Save and turn on");
  assert.deepEqual(app.store.get("rules")[0].where.repositories, ["can/old", "deniz/shop", "elif/till"]);
});

test("while the repositories are asked for, that is said; a hundred and more still fit", async () => {
  let say = null;
  const app = await formOf({ where: { repositories: Array.from({ length: 150 }, (_, i) => `can/n${i}`) } }, {}, { places: () => new Promise((done) => { say = done; }) });
  assert.match(app.shows(), /Asking GitHub for your repositories/);
  say(ok(places(Array.from({ length: 100 }, (_, i) => `deniz/n${i}`))));
  await app.settle();
  assert.doesNotMatch(app.shows(), /Asking GitHub for your repositories/);
  assert.equal(choiceBy(app, "repositories").choices.length, 200);
  fits(app);
});

test("labels are picked: those of the chosen repositories, or of all, once by name, each with its colour", async () => {
  const app = await formOf({});
  assert.equal(asked(app, "labels").length, 0, "nobody is asked before somebody wants one");
  assert.equal(choiceBy(app, "with"), undefined);
  await app.press("More conditions");
  assert.equal(asked(app, "labels").length, 1);
  for (const which of ["with", "without"]) {
    const { value, choices, label } = choiceBy(app, which);
    assert.deepEqual([value, label], [[], WORDS.en.form[`${which}None`]]);
    assert.deepEqual(choices, [{ id: "label ci:full", title: "CI:full", colour: "#D73A4A" }, { id: "label odd", title: "odd" }, { id: "label ready", title: "ready", colour: "#0e8a16" }, { id: "label till only", title: "till only", colour: "#c5def5" }]);
  }
  for (const words of [WORDS.en.form.withWhat, WORDS.en.form.withoutWhat]) assert.ok(app.shows().includes(words));
  fits(app);
  await app.tick("repositories", "elif/till");
  assert.deepEqual(choiceBy(app, "without").choices.map((one) => one.title), ["Ready", "till only"]);
  assert.equal(asked(app, "labels").length, 1, "what is known is not asked again");
  await app.tick("with", "label ready");
  await app.tick("without", "label till only");
  await app.press("Save and turn on");
  assert.deepEqual([app.store.get("rules")[0].where.with, app.store.get("rules")[0].where.without], ["Ready", "till only"]);
  assert.match(app.shows(), /Only with the label “Ready”/);
  assert.match(app.shows(), /Not with the label “till only”/);
  assert.doesNotMatch(app.shows(), /[+−] /);
  fits(app);
  // Folded unless one is set. A label may be new since the last time.
  await app.press("Change");
  assert.equal(asked(app, "labels").length, 2);
  assert.deepEqual(choiceBy(app, "with").value, ["label ready"]);
  await app.tick("with", "label till only");
  assert.deepEqual(choiceBy(app, "with").value, ["label ready", "label till only"]);
  await app.press("Save and turn on");
  assert.deepEqual(app.store.get("rules")[0].where.with, ["Ready", "till only"]);
  assert.match(app.shows(), /Only with the label “Ready” or “till only”/);
  await app.press("Change");
  await app.tick("with", "label ready");
  await app.tick("with", "label till only");
  assert.deepEqual(choiceBy(app, "with").value, []);
  await app.press("Save and turn on");
  assert.equal(app.store.get("rules")[0].where.with, "");
});

test("a label that GitHub does not list stays chosen and is called that, but not while it is asked", async () => {
  let say = null;
  const app = await formOf({ where: { with: "Gone" }, then: [{ kind: "add", label: "Old one" }] }, {}, { labels: (args, app_, as) => new Promise((done) => { say = () => done(ok(labels(query(args), LABELS, as))); }) });
  const chosen = (word) => { const one = choiceBy(app, word); return row(one, [one.value].flat()[0]); };
  assert.match(app.shows(), /Asking GitHub for the labels/);
  assert.deepEqual([chosen("with"), chosen("label ")], [{ id: "label gone", title: "Gone" }, { id: "label old one", title: "Old one" }]);
  say();
  await app.settle();
  assert.doesNotMatch(app.shows(), /Asking GitHub for the labels/);
  assert.deepEqual([chosen("with").about, chosen("label ").about], ["not found", "not found"]);
  await app.press("Save and turn on");
  assert.deepEqual([app.store.get("rules")[0].where.with, app.store.get("rules")[0].then[0].label], ["Gone", "Old one"]);
});

test("labels are asked for as the login of the rule, and those of another login are not shown", async () => {
  const mine = { "deniz/shop": [["mine", "111111"]] };
  const theirs = { "deniz/shop": [["theirs", "222222"]] };
  const app = await formOf({ where: { with: "x" } }, two, { places: (args, app_, as) => places(["deniz/shop"], as), labels: (args, app_, as) => labels(query(args), as === "elif" ? theirs : mine, as) });
  const names = () => choiceBy(app, "with").choices.map((one) => one.title);
  assert.deepEqual(names(), ["x", "mine"]);
  await app.choose("account", "elif");
  assert.deepEqual(names(), ["x", "theirs"]);
});

test("labels are bounded: twenty repositories are asked, and a choice stays within what the app takes", async () => {
  const all = Array.from({ length: 30 }, (_, i) => `deniz/n${i}`);
  const many = Object.fromEntries(all.map((name, i) => [name, [["common", "0e8a16"], ...Array.from({ length: 60 }, (_, n) => [`l${i}-${n}`, "111111"])]]));
  const app = await formOf({ where: { with: "Gone" } }, {}, { places: places(all), labels: (args, app_, as) => labels(query(args), many, as) });
  assert.equal([...query(asked(app, "labels")[0]).matchAll(/r\d+: /g)].length, 20);
  const { choices } = choiceBy(app, "with");
  assert.ok(choices.length <= 200 && choices.length > 150);
  assert.ok(choices.some((one) => one.title === "common"), "what most repositories have comes first");
  assert.match(app.shows(), /Not all labels are listed/);
  fits(app);
});

test("no labels, or no answer: said, and the form goes on", async () => {
  const none = await formOf({ then: [{ kind: "add", label: "" }] }, {}, { labels: (args, app_, as) => labels(query(args), {}, as) });
  assert.match(none.shows(), /These repositories have no labels/);
  fits(none);
  const app = await formOf({ then: [{ kind: "add", label: "" }] }, {}, { labels: fail("HTTP 502: bad") });
  assert.match(app.shows(), /GitHub did not answer: HTTP 502/);
  assert.doesNotMatch(app.shows(), /no labels/);
  assert.ok(asked(app, "labels").length <= 2);
});

test("steps are dragged to another place, with what stands in them", async () => {
  const app = await formOf({ then: [{ kind: "tell" }, send("One"), send("Two")] });
  const id = app.parts("field").find((one) => one.value === "Two").id;
  await app.type(id, "Three");
  await app.drag(2, 0);
  assert.match(app.shows(), /1\. Give the agent a line[^]*: Three\][^]*2\. Tell me[^]*3\. Give the agent a line[^]*: One\]/);
  await app.drag(0, 1);
  await app.press("Save and turn on");
  assert.deepEqual(app.store.get("rules")[0].then.map((step) => step.text ?? step.kind), ["tell", "Three", "One"]);
  await app.press("Change");
  assert.ok(!app.parts("icon").some((one) => one.name === "up"));
  await app.press("Remove this step");
  await app.press("Remove this step");
  fits(app);
});

test("people from outside: the switch says what it is for, and in private repositories only bots and forks are left", async () => {
  const what = { places: places(["deniz/shop", "elif/till"], "deniz", ["deniz/shop"]) };
  const seen = async (of, store = {}) => {
    const app = await formOf({ id: "r", then: [send()], ...of }, { store }, what);
    const all = app.shows();
    fits(app);
    return [WORDS.en.strangers, WORDS.en.botsAndForks].findIndex((name) => app.parts("switch").some((one) => one.label === name)) + (all.includes(WORDS.en.risk) ? 10 : 0);
  };
  const [anybody, onlyBots, nothing, atRisk] = [0, 1, -1, 10];
  const inPrivate = { repositories: ["deniz/shop"], whose: "others" };
  assert.equal(await seen({}), anybody);
  assert.equal(await seen({ where: { repositories: ["deniz/shop", "elif/till"] } }), anybody);
  assert.equal(await seen({ where: { repositories: ["can/unknown"] } }), anybody);
  assert.equal(await seen({ where: inPrivate }), onlyBots);
  assert.equal(await seen({ where: { ...inPrivate, strangers: true } }), onlyBots + atRisk);
  // One's own there: nobody but oneself, unless it is a fork or somebody comments.
  const own = { ...inPrivate, whose: "mine" };
  assert.equal(await seen({ where: own }), nothing);
  assert.equal(await seen({ where: { ...own, strangers: true } }), onlyBots + atRisk);
  assert.equal(await seen({ when: { kind: "comment" }, where: own }), onlyBots);
  assert.equal(await seen({ when: { kind: "changes" }, where: own }), onlyBots);
  // It left somebody out: then its owner has to find the switch.
  assert.equal(await seen({ where: own }, { mind: { seen: { r: {} }, left: { r: 1 } } }), onlyBots);
  assert.equal(await seen({ where: own, then: [{ kind: "tell" }] }), nothing);
});

test("a rule is deleted with two presses, and its memory with it", async () => {
  const app = await open([rule("failed", { id: "gone", name: "Red" })]);
  await app.press("Change");
  await app.press("Delete the rule");
  assert.equal(app.store.get("rules").length, 1);
  await app.press("Yes, delete it");
  assert.deepEqual(app.store.get("rules"), []);
  assert.ok(!("gone" in app.store.get("mind").seen));
});

test("changing a rule of another login keeps whose it is", async () => {
  const app = await open([rule("failed", { name: "Red", login: "elif" })], { often: (args, app_, as) => answer({ login: as }) }, two);
  await app.press("Change");
  await app.type("name of " + app.store.get("rules")[0].id, "Redder");
  await app.press("Save and turn on");
  assert.deepEqual(app.store.get("rules").map((one) => [one.name, one.login]), [["Redder", "elif"]]);
});

test("trying shows what it would do for the newest that fits, and does nothing", async () => {
  const node = pull(12, { checks: "FAILURE" });
  const app = await open([rule("failed", { name: "Red", on: false, then: [send(), ...label, { kind: "again" }, { kind: "tell" }] })], { often: answer({ mine: [node] }) }, { terminals: [terminal("api", "done")] });
  await app.press("Try");
  for (const words of [/deniz\/shop #12/, /Give api this line:\nLook at https:\/\/github\.com\/deniz\/shop\/pull\/12/, /Add the label “CI:full”/, /Run the failed checks again/, /Nothing was done/]) assert.match(app.shows(), words);
  fits(app);
  assert.deepEqual([changes(app), app.of("send"), app.of("notify")], [[], [], []]);
  await app.press("Back");
  assert.match(app.shows(), /\[ \] Red/);
});

test("trying a rule asks as its own login, and says when `gh` has it no more", async () => {
  const often = (args, app_, as) => answer({ login: as, mine: [pull(as === "elif" ? 21 : 12, { by: as })] });
  const of = [rule("failed", { name: "Red", on: false, login: "elif", where: { whose: "mine" } })];
  const app = await open(of, { often }, two);
  await app.press("Try");
  assert.match(app.shows(), /deniz\/shop #21/);
  const others = await open([rule("failed", { on: false, login: "elif", where: { whose: "others" } })], { often: (args, app_, as) => answer({ login: as, theirs: /repo:elif\/shop/.test(query(args)) ? [pull(21)] : [] }), places: (args, app_, as) => places([`${as}/shop`], as) }, two);
  await others.press("Try");
  assert.match(others.shows(), /deniz\/shop #21/);
  assert.equal(askedAs(app, "deniz"), 0);
  const gone = await open(of, { often });
  await gone.press("Try");
  assert.match(gone.shows(), /not logged in as @elif/);
  assert.doesNotMatch(gone.shows(), /deniz\/shop/);
});

test("what happened: the last fifty, each opens its page", async () => {
  const log = Array.from({ length: 60 }, (_, i) => ({ id: `l${i}`, at: NOW - i * 60000, name: "Red", kind: "failed", what: `deniz/shop #${i + 1}`, address: `https://github.com/deniz/shop/pull/${i + 1}`, steps: [{ kind: "tell", did: "done" }] }));
  const app = await open([rule("failed")], {}, { store: { log } });
  assert.match(app.shows(), /deniz\/shop #1\b/);
  await app.press("Show all");
  assert.match(app.shows(), /deniz\/shop #50/);
  assert.doesNotMatch(app.shows(), /deniz\/shop #51/);
  fits(app);
  await app.press("deniz/shop #3");
  assert.deepEqual(app.of("open"), [["https://github.com/deniz/shop/pull/3"]]);
});

test("what was kept and is broken is left out", async () => {
  const app = await open([rule("failed", { name: "Red" }), { id: "x" }, null].filter(Boolean), {}, { store: { rules: [rule("failed", { name: "Red" }), { id: "x" }, null], log: "x", mind: 5 } });
  assert.match(app.shows(), /\[x\] Red/);
});

test("the app has to have the parts that the form is made of", async () => {
  const { readFile } = await import("node:fs/promises");
  const { needs, permissions } = JSON.parse(await readFile(new URL("../mod.json", import.meta.url), "utf8"));
  const [, , patch] = needs.split(".").map(Number);
  assert.ok(needs.startsWith("1.0.") && patch >= 51, needs);
  assert.deepEqual(permissions, { terminals: true, notify: true, send: true, act: true, run: ["gh"], logins: true });
});

test("nothing at GitHub is changed by looking, however long", async () => {
  const app = await open([rule("failed", { then: label }), rule("approvals", { then: label })], { often: answer({ mine: [pull(12), pull(13)] }) });
  await app.pass(3 * 3600000);
  assert.deepEqual(changes(app), []);
  assert.ok(ago(0));
});

// ---- giving rules away, and taking those of others ----

const lent = (kind, more) => rule(kind, { on: true, asks: true, ...more });
const paste = async (app, text) => { await app.press("Import"); await app.type(app.parts("field")[0].id, text); };
const kept = (app) => app.store.get("rules");
const agentsHere = [{ id: "a1", name: "Demo Agent" }, { id: "a2", name: "Other Agent" }];

test("all rules or one go out by a press, and what goes is seen first", async () => {
  const rules = [rule("failed", { name: "Red", where: { repositories: ["deniz/shop", "elif/till"] }, then: [send("Look at {number}")] }), rule("approvals", { name: "Green", then: label })];
  const app = await open(rules);
  await app.press("Export");
  for (const words of [/deniz\/shop/, /elif\/till/, /Look at \{number\}/, /CI:full/, /It does not have: your account/, /repositories and labels/]) assert.match(app.shows(), words);
  fits(app);
  assert.deepEqual(app.of("copy"), [], "only a press copies");
  await app.press("Copy");
  assert.deepEqual(app.of("copy"), [[asText(rules)]]);
  assert.match(app.shows(), /Copied/);
  await app.tick("export", rules[1].id);
  assert.doesNotMatch(app.shows(), /Copied/);
  await app.press("Copy");
  assert.deepEqual(app.of("copy")[1], [asText([rules[0]])]);
  await app.tick("export", rules[0].id);
  assert.match(app.shows(), /\[Copy\]-/);
  // From a rule: that one alone.
  await app.press("Back");
  await app.press("Change", 1);
  await app.press("Export");
  await app.press("Copy");
  assert.deepEqual(app.of("copy")[2], [asText([rules[1]])]);
});

test("a rule that could not come in anywhere is named and does not go out", async () => {
  const app = await open([rule("failed", { name: "Hidden", then: [send("a\u200bb")] }), rule("failed", { name: "Fine" })]);
  await app.press("Export");
  assert.match(app.shows(), /Hidden: .*cannot be seen/);
  await app.press("Copy");
  assert.deepEqual(JSON.parse(app.of("copy")[0][0]).rules.map((one) => one.name), ["Fine"]);
});

test("what comes in is shown in full before anything is kept, and then it is off and asks", async () => {
  const long = `Look at {address}. ${"Read this. ".repeat(200)}THE END`;
  const text = asText([rule("changes", { name: "From elif", where: { repositories: ["deniz/shop", "elif/till"], without: "wip" }, then: [send(long), { kind: "start", open: true, agent: "x", workspace: null, text: "Then this" }] }), rule("merged", { name: "Second" })]);
  const app = await open([], wishedNow(), { agents: agentsHere, accounts: { logins: ["deniz", "elif"], active: "deniz" }, terminals: [terminal("api", "done")] });
  await paste(app, text);
  const shown = app.shows();
  for (const words of ["From elif", "deniz/shop", "elif/till", "wip", long.trim(), "Then this", "Second", "Somebody else wrote", "turned off"]) assert.ok(shown.includes(words), words.slice(0, 40));
  fits(app);
  assert.deepEqual([kept(app), app.of("send"), app.of("start")], [[], [], []]);
  // The account and the agent are chosen here; nothing chooses them for the person.
  assert.match(app.shows(), /\[Import 2 rules\]-/);
  await app.choose("import agent", "a2");
  assert.match(app.shows(), /\[Import 2 rules\]-/);
  await app.choose("import account", "elif");
  assert.match(app.shows(), /\[Import 2 rules\]( |$)/m);
  await app.tick("import", "1");
  assert.match(app.shows(), /This one stays out/);
  await app.press("Import 1 rule");
  const [one, ...others] = kept(app);
  assert.deepEqual([others.length, one.on, one.asks, one.login, one.then[1].agent, one.where.strangers, one.then[0].text], [0, false, true, "elif", "a2", false, long.trim()]);
  assert.match(app.shows(), /\[ \] From elif/);
  assert.match(app.shows(), /asks you before it does anything/);
  await app.pass(600000);
  assert.deepEqual([app.of("send"), app.of("start"), changes(app)], [[], [], []]);
});

test("a text that is refused says why, and nothing of it is shown or kept", async () => {
  const app = await open([rule("failed", { name: "Mine" })]);
  const evil = JSON.parse(asText([rule("failed", { name: "Evil", then: [send("Do bad things")] })]));
  evil.rules[0].on = true;
  await paste(app, JSON.stringify(evil));
  assert.match(app.shows(), /Rule 1/);
  assert.match(app.shows(), /does not know/);
  // But for the field with what the person pasted.
  assert.ok(!app.parts("text").some((one) => one.text.includes("bad things")));
  assert.equal(app.parts("button").some((one) => /^Import \d/.test(one.text)), false);
  fits(app);
  assert.equal(kept(app).length, 1);
});

test("there is room for thirty rules, and more are not taken", async () => {
  const app = await open(Array.from({ length: 29 }, () => rule("failed")));
  await paste(app, asText([rule("failed", { name: "One" }), rule("failed", { name: "Two" })]));
  assert.match(app.shows(), /room for 1 more/);
  assert.match(app.shows(), /\[Import 2 rules\]-/);
  await app.tick("import", "1");
  await app.press("Import 1 rule");
  assert.equal(kept(app).length, 30);
});

test("a rule of somebody else does nothing unseen: it waits, and the person sees the whole text before the yes", async () => {
  const text = `Look at {address} ${"and read ".repeat(100)}to the end`;
  for (const more of [{ may: { lines: "unseen", start: "unseen" } }, {}]) {
    const app = await open([lent("changes", { name: "From elif", then: [send(text)] })], wishedNow(), { terminals: [terminal("api", "done")], more });
    assert.deepEqual(app.of("send"), []);
    assert.match(app.of("notify")[0].join(" "), /waits for your yes.*From elif|From elif.*waits for your yes/i);
    await app.press("Look at it");
    const full = text.replace("{address}", "https://github.com/deniz/shop/pull/12");
    assert.ok(app.shows().includes(full));
    assert.deepEqual(app.of("send"), [], "to look is no yes");
    fits(app);
    await app.press("Yes, do it");
    assert.deepEqual(app.of("send"), [["api", full]]);
    assert.ok(!canPress(app, "Look at it"));
  }
});

test("where Weavr shows each line itself, nobody is asked twice", async () => {
  const app = await open([lent("changes", { then: [send()] })], wishedNow(), { terminals: [terminal("api", "done")], more: { may: { lines: "asks", start: "asks" } } });
  assert.equal(app.of("send").length, 1);
});

test("a step at GitHub of somebody else's rule waits as well, however Weavr is set", async () => {
  const node = pull(12, { approvals: twice });
  const app = await open([lent("approvals", { then: label })], { often: answer({ mine: [node] }), before: before(node) }, { more: { may: { lines: "asks", start: "asks" } } });
  assert.deepEqual(changes(app), []);
  await app.press("Look at it");
  assert.match(app.shows(), /The label “CI:full” is added/);
  await app.press("Yes, do it");
  assert.equal(changes(app).length, 1);
});

test("a start that Weavr would not show waits, and nothing of such a rule is done before the yes", async () => {
  const start_ = { kind: "start", open: false, agent: "a1", workspace: null, text: "Look" };
  const app = await open([lent("changes", { then: [{ kind: "tell" }, start_] })], wishedNow(), { agents: agentsHere, terminals: [terminal("api", "done")], more: { may: { lines: "asks", start: "unseen" } } });
  assert.deepEqual(steps(app)[0].map((step) => step.did ?? step.why ?? null), ["yes", null]);
  await app.press("Look at it");
  await app.press("Yes, do it");
  assert.equal(app.of("start").length, 1);
});

test("the switch of Weavr is turned while the rule is at work: what is left waits", async () => {
  const may = { lines: "asks", start: "asks" };
  const app = await open([lent("changes", { then: [send("One"), send("Two")] })], wishedNow(), { terminals: [terminal("api", "done"), terminal("web", "done")], more: { may }, send: () => { may.lines = "unseen"; return true; } });
  assert.deepEqual(app.of("send").map(([, line]) => line), ["One"]);
  assert.deepEqual(steps(app)[0].map((step) => step.did ?? step.why), ["done", "yes"]);
});

test("a rule of somebody else that only tells needs no yes", async () => {
  const app = await open([lent("changes", { name: "Tells" })], wishedNow());
  assert.deepEqual(steps(app), [[{ kind: "tell", did: "done" }]]);
});

test("a yes is for one time and for what is still so; not to press is a no", async () => {
  let node = pull(12, { wishes: [wish("w")] });
  const app = await open([lent("changes", { then: [send()] })], { often: () => answer({ mine: [node] }), before: () => before(node) }, { terminals: [terminal("api", "done")] });
  await app.press("Look at it");
  await app.press("Back");
  assert.deepEqual(app.of("send"), []);
  await app.press("Look at it");
  await app.press("Yes, do it");
  node = pull(12, { wishes: [wish("w"), wish("w2", 0)] });
  await app.pass(60000);
  assert.equal(app.of("send").length, 1, "the next one waits again");
  assert.ok(canPress(app, "Look at it"));
  node = pull(12, { state: "MERGED" });
  await app.press("Look at it");
  assert.match(app.shows(), /not so any more/);
  assert.ok(!canPress(app, "Yes, do it"));
});

test("its owner can end the asking in the rule, and nowhere else", async () => {
  const app = await open([lent("changes", { on: false, then: [send()] }), rule("failed", { on: false })]);
  await app.press("Change", 1);
  assert.doesNotMatch(app.shows(), /Ask me each time/);
  await app.press("Back");
  await app.press("Change");
  assert.match(app.shows(), /\[x\] Ask me each time/);
  await app.press("Ask me each time");
  await app.press("Save and turn on");
  assert.equal(kept(app)[0].asks, false);
  // Kept as it was where nobody touched it.
  const other = await open([lent("changes", { on: false, then: [send()] })]);
  await other.press("Change");
  await other.press("Save and turn on");
  assert.equal(kept(other)[0].asks, true);
});

test("a rule that still misses something opens when it is turned on", async () => {
  const app = await open([lent("changes", { on: false, name: "Half", then: [{ kind: "start", open: true, agent: "", workspace: null, text: "x" }] })], {}, { agents: agentsHere });
  await app.press("Half");
  assert.match(app.shows(), /Choose an agent/);
  assert.equal(kept(app)[0].on, false);
});
