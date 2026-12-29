// What GitHub is asked, how its answers are read, and the three lines for `gh` that change
// something: a label on, a label off, failed checks once more. There is none that merges or
// approves. No calls to Weavr here.
import { isLabel, isNumber, isOfGitHub, isPlace, whoseOf } from "./rules.js";

const MOST = 50;
const PLACES = 100;
const HOUR = 3600000;
const MEMBERS = ["OWNER", "MEMBER", "COLLABORATOR"];
const WRITERS = ["ADMIN", "MAINTAIN", "WRITE"];

const plain = (isGood, value) => {
  if (!isGood) throw new Error("a value for GitHub is not plain");
  return String(value);
};
const isId = (id) => /^[A-Za-z0-9_=+/-]+$/.test(id ?? "");
const isCommit = (oid) => /^[0-9a-f]{40,64}$/.test(oid ?? "");
const isRun = (run) => /^[1-9]\d{0,15}$/.test(String(run));

// ---- questions ----

const FACTS = {
  requested: "timelineItems(last: 10, itemTypes: [REVIEW_REQUESTED_EVENT]) { nodes { ... on ReviewRequestedEvent { id createdAt requestedReviewer { __typename ... on User { login } } } } }",
  // Anybody can approve. Only those who may write count.
  approvals: "latestOpinionatedReviews(first: 20, writersOnly: true) { nodes { state submittedAt author { login } commit { oid } } }",
  reviews: "reviews(last: 10, states: [CHANGES_REQUESTED, COMMENTED]) { nodes { id state submittedAt author { __typename login } authorAssociation } }",
  comment: "comments(last: 10) { nodes { id createdAt author { __typename login } authorAssociation } }",
  checks: "statusCheckRollup { state }",
};
const NEEDS = { requested: ["requested"], approvals: ["approvals"], changes: ["reviews"], failed: ["checks"], passed: ["checks"], opened: [], merged: [], comment: ["comment", "reviews"] };
const factsFor = (rules) => ["id number title url state createdAt mergedAt updatedAt headRefOid headRefName isCrossRepository authorAssociation author { __typename login } repository { nameWithOwner viewerPermission isPrivate } labels(first: 100) { nodes { name } }", ...new Set(rules.flatMap((rule) => NEEDS[rule.when.kind]).map((name) => FACTS[name]))].join(" ");

/** One question for what these rules need; `null` if that is nothing. `known`: the repositories
 * that a rule for all of them means. */
export function question(rules, { known, now }) {
  const wanted = rules.filter(isOfGitHub);
  const facts = factsFor(wanted);
  const search = (name, words) => `${name}: search(type: ISSUE, first: ${MOST}, query: ${JSON.stringify(words)}) { nodes { ... on PullRequest { ${facts} } } }`;
  const since = `merged:>${new Date(now - HOUR - 600000).toISOString().slice(0, 19)}Z`;
  const [ended, open] = [wanted.filter((rule) => rule.when.kind === "merged"), wanted.filter((rule) => !["merged", "requested"].includes(rule.when.kind))];
  const mine = (some) => some.some((rule) => whoseOf(rule) !== "others");
  const places = (some) => [...new Set(some.filter((rule) => whoseOf(rule) !== "mine").flatMap((rule) => rule.where.repositories ?? known))].filter(isPlace).slice(0, PLACES).map((name) => `repo:${name}`).join(" ");
  const all = [
    wanted.some((rule) => rule.when.kind === "requested") && search("asked", "is:pr is:open archived:false user-review-requested:@me sort:updated"),
    mine(open) && search("mine", "is:pr is:open archived:false author:@me sort:updated"),
    places(open) && search("theirs", `is:pr is:open archived:false -author:@me ${places(open)} sort:updated`),
    mine(ended) && search("ended", `is:pr is:merged author:@me ${since} sort:updated`),
    places(ended) && search("endedTheirs", `is:pr is:merged -author:@me ${since} ${places(ended)} sort:updated`),
  ].filter(Boolean);
  return all.length ? `query { viewer { login } ${all.join("\n")} }` : null;
}

/** Whether these rules mean repositories that have to be known first. */
export const needsPlaces = (rules) => rules.some((rule) => isOfGitHub(rule) && rule.where.repositories === null && whoseOf(rule) !== "mine" && rule.when.kind !== "requested");

const KINDS = "[OWNER, COLLABORATOR, ORGANIZATION_MEMBER]";
export const questionPlaces = () => `query { viewer { login repositories(first: ${PLACES}, isArchived: false, affiliations: ${KINDS}, ownerAffiliations: ${KINDS}, orderBy: {field: PUSHED_AT, direction: DESC}) { nodes { nameWithOwner isPrivate } } } }`;
/** So many repositories are asked for their labels, and so many labels each. */
export const MOST_ASKED = 20;
const LABELS = 100;
export function questionLabels(names) {
  const one = (full, i) => {
    const [owner, name] = plain(isPlace(full), full).split("/");
    return `r${i}: repository(owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(name)}) { labels(first: ${LABELS}, orderBy: {field: NAME, direction: ASC}) { totalCount nodes { name color } } }`;
  };
  return `query { viewer { login } ${names.map(one).join(" ")} }`;
}
export const askLine = (query) => ["api", "graphql", "-f", `query=${query}`];

/** Asks for one pull request again. The label is what its owner wrote: it goes beside the question. */
export function beforeLine(rule, { repository, number }, label) {
  const [owner, name] = plain(isPlace(repository), repository).split("/");
  const checks = "statusCheckRollup { state contexts(first: 100) { nodes { __typename ... on CheckRun { name status conclusion startedAt completedAt checkSuite { workflowRun { databaseId event workflow { name } } } } ... on StatusContext { createdAt } } } }";
  const facts = `${factsFor([rule]).replace(FACTS.checks, "")} ${checks}`;
  const query = `query${label === undefined ? "" : "($label: String!)"} { viewer { login } repository(owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(name)}) { ${label === undefined ? "" : "label(name: $label) { id name }"} pullRequest(number: ${plain(isNumber(number), number)}) { ${facts} } } }`;
  return [...askLine(query), ...(label === undefined ? [] : ["-f", `label=${label}`])];
}

// ---- lines that change something ----

const CHANGES = { add: "addLabelsToLabelable", remove: "removeLabelsFromLabelable" };

/** By their ids, so that a name with a mistake in it cannot make a new label. */
export function labelLine(kind, pr, label) {
  const change = CHANGES[kind];
  plain(change && isId(pr) && isId(label), kind);
  return [...askLine(`mutation($pr: ID!, $label: ID!) { ${change}(input: {labelableId: $pr, labelIds: [$label]}) { clientMutationId } }`), "-f", `pr=${pr}`, "-f", `label=${label}`];
}

export const againLine = (run, repository) => ["run", "rerun", plain(isRun(run), run), "-R", plain(isPlace(repository), repository), "--failed"];

// ---- answers ----

const time = (text) => (text ? Date.parse(text) : null);
/** Whether who did this comes from outside. Into a private repository nobody gets who was not let in,
 * and GitHub calls a member who hides that they are one a contributor. Only for people: an app can
 * act there for anybody. */
const isOutside = ({ authorAssociation, author }, isPrivate) => !MEMBERS.includes(authorAssociation) && !(isPrivate && author?.__typename === "User");

function readPull(node, me) {
  const by = (one) => one?.author?.login ?? null;
  // Where GitHub does not say so, anybody may read and write there.
  const isPrivate = node.repository.isPrivate === true;
  // What one did oneself is no news, and an agent with this login must not wake itself.
  const others = (nodes) => (nodes ?? []).filter((one) => one && by(one) !== me);
  const reviews = others(node.reviews?.nodes).map((one) => ({ id: one.id, at: time(one.submittedAt), isStranger: isOutside(one, isPrivate), state: one.state }));
  const ofState = (state) => reviews.filter((one) => one.state === state).map(({ id, at, isStranger }) => ({ id, at, isStranger }));
  return {
    repository: node.repository.nameWithOwner, number: node.number, title: node.title, address: node.url, own: by(node) === me,
    write: WRITERS.includes(node.repository.viewerPermission),
    isStranger: node.isCrossRepository !== false || by(node) === null || isOutside(node, isPrivate),
    state: node.state.toLowerCase(), created: time(node.createdAt), updated: time(node.updatedAt), merged: time(node.mergedAt), oid: node.headRefOid, branch: node.headRefName,
    labels: node.labels.nodes.map((one) => one.name.toLowerCase()), checks: node.statusCheckRollup?.state ?? null,
    requests: (node.timelineItems?.nodes ?? []).filter((one) => one?.requestedReviewer?.login === me).map((one) => ({ id: one.id, at: time(one.createdAt) })),
    // For another commit than the one that is there now, nobody has approved what is in it.
    approvals: (node.latestOpinionatedReviews?.nodes ?? []).filter((one) => one?.state === "APPROVED" && one.commit?.oid === node.headRefOid).map((one) => time(one.submittedAt)).sort((a, b) => a - b),
    wishes: ofState("CHANGES_REQUESTED"),
    comments: [...others(node.comments?.nodes).map((one) => ({ id: one.id, at: time(one.createdAt), isStranger: isOutside(one, isPrivate) })), ...ofState("COMMENTED")],
  };
}
const isGood = (node) => isNumber(node?.number) && isPlace(node.repository?.nameWithOwner) && isCommit(node.headRefOid);

export function read({ data }) {
  const me = data.viewer.login;
  const all = new Map();
  for (const name of ["asked", "mine", "theirs", "ended", "endedTheirs"]) for (const node of data[name]?.nodes ?? []) if (isGood(node)) all.set(`${node.repository.nameWithOwner}#${node.number}`, readPull(node, me));
  return { me, prs: [...all.values()] };
}

export const readPlaces = ({ data }) => (data.viewer.repositories?.nodes ?? []).filter((one) => isPlace(one?.nameWithOwner)).map((one) => ({ name: one.nameWithOwner, isPrivate: one.isPrivate === true }));

/** Of each repository the `list` of its labels, and whether that `isAll` of them. GitHub writes a
 * colour without the sign that the app wants; what is no colour is left out. */
export function readLabels({ data }, names) {
  const of = ({ name, color }) => ({ name, ...(/^[0-9a-f]{6}$/i.test(color) && { colour: `#${color}` }) });
  return names.map((name, i) => {
    const { nodes = [], totalCount = 0 } = data[`r${i}`]?.labels ?? {};
    return [name, { list: nodes.filter((one) => isLabel(one?.name)).map(of), isAll: totalCount <= nodes.length }];
  });
}

/** The labels of several repositories, once by name in any case. Of more than `most` it is those
 * that most of the repositories have. */
export function together(lists, most) {
  const all = new Map();
  for (const label of lists.flat()) {
    const key = label.name.toLowerCase();
    all.set(key, { label: all.get(key)?.label ?? label, n: (all.get(key)?.n ?? 0) + 1 });
  }
  const byName = (a, b) => (a.label.name.toLowerCase() < b.label.name.toLowerCase() ? -1 : 1);
  const some = [...all.values()].sort((a, b) => b.n - a.n || byName(a, b)).slice(0, most).sort(byName);
  return { list: some.map((one) => one.label), isAll: some.length === all.size };
}

const FAILED = ["FAILURE", "TIMED_OUT", "CANCELLED", "STARTUP_FAILURE"];

/** When the last check ended, and the runs of GitHub whose failed jobs can run again: only those
 * of which nothing goes on, and only by the last time a job ran. */
function readRuns(nodes) {
  const last = new Map();
  const start = (one) => time(one.startedAt) ?? Infinity;
  for (const one of nodes) {
    if (one?.__typename !== "CheckRun") continue;
    const run = one.checkSuite?.workflowRun;
    const key = JSON.stringify([run?.workflow?.name, run?.event, one.name]);
    if (!last.has(key) || start(one) >= start(last.get(key))) last.set(key, one);
  }
  const ids = (is) => [...last.values()].filter(is).map((one) => one.checkSuite?.workflowRun?.databaseId).filter(isRun).map(String);
  const going = ids((one) => one.status !== "COMPLETED");
  const ends = nodes.map((one) => time(one?.completedAt ?? one?.createdAt)).filter(Number.isFinite);
  return { ended: ends.length ? Math.max(...ends) : null, again: [...new Set(ids((one) => FAILED.includes(one.conclusion)))].filter((id) => !going.includes(id)) };
}

export function readBefore({ data }) {
  const node = data.repository?.pullRequest;
  const me = data.viewer.login;
  const isThere = isGood(node);
  return { me, pr: isThere ? readPull(node, me) : null, id: isThere ? node.id : null, label: data.repository?.label?.id ?? null, runs: readRuns((isThere && node.statusCheckRollup?.contexts?.nodes) || []) };
}
