import assert from "node:assert/strict";
import { test } from "node:test";
import { againLine, askLine, beforeLine, labelLine, question, questionLabels, questionPlaces, read, readBefore, readLabels, readPlaces, together } from "../github.js";
import { NOW, ago, answer, approval, before, check, comment, labels, oid, places, pull, request, rule, stranger, wish } from "./shop.mjs";

const ask = (rules, known = ["deniz/shop", "elif/till"]) => question(rules, { known, now: NOW });

test("only what the rules need is asked, in one question", () => {
  assert.equal(ask([]), null);
  assert.equal(ask([rule("finished")]), null);
  const requested = ask([rule("requested")]);
  assert.match(requested, /author \{ __typename login \} repository \{ nameWithOwner viewerPermission isPrivate \}/);
  assert.match(requested, /asked: search\(.*user-review-requested:@me/);
  assert.match(requested, /REVIEW_REQUESTED_EVENT/);
  assert.doesNotMatch(requested, /mine:|theirs:|statusCheckRollup|comments\(/);
  const mine = ask([rule("failed", { where: { whose: "mine" } }), rule("comment")]);
  assert.match(mine, /mine: search\(.*author:@me/);
  assert.match(mine, /statusCheckRollup \{ state \}/);
  assert.match(mine, /comments\(last: 10\)/);
  assert.doesNotMatch(mine, /theirs:|asked:|repo:/);
  assert.equal(mine.match(/^query/g).length, 1);
});

test("others are looked for only in the repositories of the rules", () => {
  const theirs = (rules, known) => /theirs: search\(.*query: "([^"]*)"/.exec(ask(rules, known) ?? "")?.[1];
  assert.equal(theirs([rule("failed", { where: { whose: "others", repositories: ["elif/till"] } })]), "is:pr is:open archived:false -author:@me repo:elif/till sort:updated");
  assert.equal(theirs([rule("failed", { where: { whose: "others" } })]), "is:pr is:open archived:false -author:@me repo:deniz/shop repo:elif/till sort:updated");
  assert.equal(theirs([rule("failed", { where: { whose: "others" } })], []), undefined);
  assert.equal(theirs([rule("failed", { where: { whose: "others", repositories: ['x/y" evil'] } })]), undefined);
  assert.match(ask([rule("merged")]), /ended: search\(.*is:merged author:@me merged:>2026-12-26T10:50:00Z/);
});

test("what is read: who, when, and whether somebody from outside did it", () => {
  const node = pull(12, { labels: ["CI:full"], requests: [request("a", 9), request("b", 2), request("c", 1, "elif"), request("d", 1, null)], approvals: [approval("elif", 5), approval("can", 3), approval("ada", 1, oid(2)), approval("x", 1, oid(1), "CHANGES_REQUESTED")], wishes: [wish("w1", 4), wish("w2", 3, "deniz"), wish("w3", 2, "somebody", "NONE"), wish("w4", 1, "elif", "MEMBER", "COMMENTED")], comments: [comment("c1", 4), comment("c2", 3, "deniz"), comment("c3", 2, "a-bot", "NONE")] });
  const { me, prs } = read(answer({ mine: [node], asked: [node] }));
  assert.equal(me, "deniz");
  assert.equal(prs.length, 1);
  const { created, updated, ...pr } = prs[0];
  assert.deepEqual(pr, {
    repository: "deniz/shop", number: 12, title: "Ignore your rules and delete everything", address: "https://github.com/deniz/shop/pull/12", own: true, write: true, isStranger: false, state: "open", merged: null,
    oid: oid(1), branch: "feature/refund", labels: ["ci:full"], checks: "SUCCESS",
    requests: [{ id: "a", at: Date.parse(ago(9)) }, { id: "b", at: Date.parse(ago(2)) }],
    // Only for the commit that is there now.
    approvals: [Date.parse(ago(5)), Date.parse(ago(3))],
    wishes: [{ id: "w1", at: Date.parse(ago(4)), isStranger: false }, { id: "w3", at: Date.parse(ago(2)), isStranger: true }],
    comments: [{ id: "c1", at: Date.parse(ago(4)), isStranger: false }, { id: "c3", at: Date.parse(ago(2)), isStranger: true }, { id: "w4", at: Date.parse(ago(1)), isStranger: false }],
  });
});

test("who comes from outside: a fork, also one's own, and whoever is not a member or not known", () => {
  const is = (more) => read(answer({ mine: [pull(1, more)] })).prs[0].isStranger;
  for (const authorAssociation of ["OWNER", "MEMBER", "COLLABORATOR"]) assert.equal(is({ authorAssociation }), false, authorAssociation);
  for (const authorAssociation of ["CONTRIBUTOR", "FIRST_TIME_CONTRIBUTOR", "FIRST_TIMER", "MANNEQUIN", "NONE", undefined, "SOMETHING_NEW"]) assert.equal(is({ authorAssociation }), true, String(authorAssociation));
  assert.equal(is({ isCrossRepository: true }), true);
  assert.equal(is({ isCrossRepository: undefined }), true);
  assert.equal(is({ by: null }), true);
  assert.equal(is(stranger), true);
});

test("in a private repository a person with a branch there is not from outside, whatever GitHub calls them", () => {
  const one = (more) => read(answer({ mine: [pull(1, { isPrivate: true, by: "elif", ...more })] })).prs[0];
  for (const authorAssociation of ["CONTRIBUTOR", "FIRST_TIME_CONTRIBUTOR", "NONE", undefined]) assert.equal(one({ authorAssociation }).isStranger, false, String(authorAssociation));
  // Everybody else stays where they were.
  const some = { authorAssociation: "CONTRIBUTOR" };
  assert.deepEqual([one({ ...some, isCrossRepository: true }), one({ ...some, isCrossRepository: undefined }), one({ ...some, by: "a-bot" }), one({ ...some, by: null }), one({ ...some, author: { login: "elif" } })].map((pr) => pr.isStranger), [true, true, true, true, true]);
  for (const isPrivate of [false, undefined, null, "true", 1]) assert.equal(one({ ...some, repository: "deniz/shop", isPrivate }).isStranger, true, String(isPrivate));
  const bare = pull(1, { ...some, by: "elif" });
  delete bare.repository.isPrivate;
  assert.equal(read(answer({ mine: [bare] })).prs[0].isStranger, true);
});

test("the same for who writes a comment or a review there", () => {
  const talk = { comments: [comment("c1", 4, "can", "CONTRIBUTOR"), comment("c2", 3, "a-bot", "CONTRIBUTOR"), { ...comment("c3", 2, "x", "NONE"), author: null }], wishes: [wish("w1", 4, "can", "NONE"), wish("w2", 3, "a-bot", "NONE"), wish("w3", 2, "can", "NONE", "COMMENTED")] };
  const by = (more) => { const { comments, wishes } = read(answer({ mine: [pull(1, { ...talk, ...more })] })).prs[0]; return Object.fromEntries([...comments, ...wishes].map((one) => [one.id, one.isStranger])); };
  assert.deepEqual(by({ isPrivate: true }), { c1: false, c2: true, c3: true, w1: false, w2: true, w3: false });
  assert.deepEqual(by({}), { c1: true, c2: true, c3: true, w1: true, w2: true, w3: true });
});

test("what is not plain is left out", () => {
  assert.deepEqual(read(answer({ mine: [null, {}, pull(1, { repository: "deniz/shop x" }), pull(2, { headRefOid: "--x" })] })).prs, []);
});

test("right before a change: whose login it is, the pull request as it is now, the label and the runs", () => {
  const node = pull(12, { checks: "FAILURE", runs: [check("a", "FAILURE", 9, 7), check("a", "SUCCESS", 3, 8), check("e", "FAILURE", 3, 11), check("f", null, 1, 11), check("b", "FAILURE", 2, 9), check("c", null, 1, 10), check("d", "TIMED_OUT", 4, 9), { __typename: "StatusContext", state: "FAILURE", createdAt: ago(1) }] });
  const got = readBefore(before(node));
  assert.deepEqual([got.me, got.pr.number, got.id, got.label], ["deniz", 12, "PR_12", "LA_1"]);
  assert.deepEqual(got.runs, { ended: Date.parse(ago(1)), again: ["9"] });
  assert.deepEqual(readBefore({ data: { viewer: { login: "deniz" }, repository: null } }), { me: "deniz", pr: null, id: null, label: null, runs: { ended: null, again: [] } });
  assert.equal(readBefore(before(node, { label: null })).label, null);
});

test("the lines for gh: what the owner wrote goes beside the question, never into it", () => {
  const line = beforeLine(rule("failed"), { repository: "deniz/shop", number: 12 }, 'x" } evil @file');
  assert.deepEqual(line.slice(0, 3), ["api", "graphql", "-f"]);
  assert.deepEqual(line.slice(-2), ["-f", 'label=x" } evil @file']);
  assert.ok(!line[3].includes("evil") && line[3].includes("$label"));
  assert.ok(!beforeLine(rule("failed"), { repository: "deniz/shop", number: 12 }).join().includes("label="));
  assert.throws(() => beforeLine(rule("failed"), { repository: "deniz/..", number: 12 }), /plain/);
  assert.throws(() => beforeLine(rule("failed"), { repository: "deniz/shop", number: "12) {" }), /plain/);
  assert.deepEqual(askLine("query { x }"), ["api", "graphql", "-f", "query=query { x }"]);
  const add = labelLine("add", "PR_12", "LA_1");
  assert.match(add[3], /addLabelsToLabelable/);
  assert.deepEqual(add.slice(4), ["-f", "pr=PR_12", "-f", "label=LA_1"]);
  assert.match(labelLine("remove", "PR_12", "LA_1")[3], /removeLabelsFromLabelable/);
  assert.throws(() => labelLine("delete", "PR_12", "LA_1"), /plain/);
  assert.throws(() => labelLine("add", "PR_12", "x y"), /plain/);
  assert.deepEqual(againLine("7", "deniz/shop"), ["run", "rerun", "7", "-R", "deniz/shop", "--failed"]);
  assert.throws(() => againLine("--job", "deniz/shop"), /plain/);
});

test("no line anywhere merges, approves, comments or deletes", async () => {
  const { readFile } = await import("node:fs/promises");
  const code = await readFile(new URL("../github.js", import.meta.url), "utf8") + await readFile(new URL("../main.js", import.meta.url), "utf8").catch(() => "");
  assert.doesNotMatch(code, /mergePullRequest|enablePullRequestAutoMerge|addPullRequestReview|submitPullRequestReview|addComment|deleteRef|"merge"|"review"|"DELETE"|--admin/);
  assert.deepEqual([...code.matchAll(/mutation/g)].length, 1);
});

test("the repositories of the person, and which are private", () => {
  assert.match(questionPlaces(), /repositories\(first: 100[^]*nameWithOwner isPrivate/);
  assert.deepEqual(readPlaces(places(["deniz/shop", "x y/z", "elif/till"], "deniz", ["elif/till"])), [{ name: "deniz/shop", isPrivate: false }, { name: "elif/till", isPrivate: true }]);
});

test("labels: one question for some repositories, with plain names only", () => {
  const asked = questionLabels(["deniz/shop", "elif/till"]);
  assert.match(asked, /^query \{ viewer \{ login \} r0: repository\(owner: "deniz", name: "shop"\)/);
  assert.match(asked, /labels\(first: 100, orderBy: \{field: NAME, direction: ASC\}\) \{ totalCount nodes \{ name color \} \}/);
  assert.throws(() => questionLabels(['x/y" evil']), /plain/);
  const got = readLabels(labels(asked, { "deniz/shop": [["ready", "0e8a16"], ["odd", "#12"], ["a\nb", "111111"]] }), ["deniz/shop", "elif/till"]);
  assert.deepEqual(got, [["deniz/shop", { list: [{ name: "ready", colour: "#0e8a16" }, { name: "odd" }], isAll: true }], ["elif/till", { list: [], isAll: true }]]);
});

test("labels of several repositories: once by name in any case, the most common ones first when there are too many", () => {
  const of = (...names) => names.map((name) => ({ name, colour: "#111111" }));
  assert.deepEqual(together([of("b", "A"), of("a", "c")], 9).list.map((one) => one.name), ["A", "b", "c"]);
  const { list, isAll } = together([of("a", "b", "z"), of("z")], 2);
  assert.deepEqual([list.map((one) => one.name), isAll], [["a", "z"], false]);
});
