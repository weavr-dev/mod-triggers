// Watches, and does what the rules of its owner say. What a rule is, is in `rules.js`; what counts
// as an event in `events.js`; what a rule would do in `plan.js`; what GitHub is asked in
// `github.js`. Everything goes to GitHub through `gh`, which its owner has logged in, as the login
// of the rule for which it is: this mod
// never sees the key. That a rule runs is kept before it runs, so it runs at most once.
import { inside, isSameLogin, usual } from "./account.js";
import { canTry, doneOf, mark, refused, whatIsKept } from "./again.js";
import { TIMES, checksOf, finished, isInTime, isLeftOut, isPlaceOf, isWhere, look as lookAt, newest, onlyOften, recent, waited } from "./events.js";
import { MOST_ASKED, againLine, askLine, beforeLine, labelLine, needsPlaces, question, questionLabels, questionPlaces, read, readBefore, readLabels, readPlaces, together } from "./github.js";
import { draw } from "./panel.js";
import { notNow, plan } from "./plan.js";
import { EMPTY, isAtGitHub, isEither, isOfGitHub, isPlace, isRule, isUnseen, labelsIn, problems, startsAgent } from "./rules.js";
import { MOST_RULES, asText, fromText, whyNotOut } from "./share.js";
import { ORIGINALS, noticeProblem, own, ownNotice, readyText, templates, textProblem } from "./texts.js";
import { WORDS } from "./words.js";

const OFTEN = 30000;
const SELDOM = 300000;
const RARE = 900000;
const DAY = 86400000;
/** So many logins are asked at once. The app lets a mod start eight programs. */
const LANES = 4;
/** An agent that got work from a rule begins with it in this time, or it was not for that. */
const BEGINS = 120000;
const STARTS = 600000;
/** The app shows one notice of a mod in three seconds. */
const BETWEEN_NOTICES = 4000;
const LOG = 50;
/** So many are named in one notice. */
const MOST_NAMED = 3;
/** Nobody has to hear of these: the person did it, or it settled itself. */
const QUIET = ["yes", "saidNo", "stopped", "over", "gone", "labels"];

const language = () => (weavr.language in WORDS ? weavr.language : "en");
const words = () => WORDS[language()];
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

// ---- what is kept ----

const listOf = (key) => { const kept = weavr.store.get(key); return Array.isArray(kept) ? kept : []; };
const keptMind = weavr.store.get("mind");
let rules = listOf("rules").filter(isRule);
let paused = weavr.store.get("paused") === true;
/** `seen`: what each rule has seen; `times`: when it ran; `caused`: commits whose checks a rule
 * started again; `given`: terminals that work for a rule; `left`: how many were left out. */
let mind = { seen: {}, times: {}, caused: {}, given: {}, left: {}, ...(isObject(keptMind) && keptMind) };
let written = JSON.stringify(mind);
// What was in the middle of it when the app closed may have been done or not.
let log = listOf("log").filter((one) => isObject(one) && Array.isArray(one.steps)).slice(0, LOG).map((one) => ({ ...one, steps: one.steps.map((step) => (step.waits ? { kind: step.kind, why: "unsure" } : step)) }));
let workspaces = listOf("workspaces");
/** What its owner wrote in place of the ready texts and of the notices. */
let texts = own(weavr.store.get("texts"));

// ---- what is known ----

/** The logins that `gh` has, `{logins, active}`; `null` until it said so. */
let accounts = null;
/** Whether that has to be asked again. */
let isStale = true;
/** What is known of each of them: `places`, its repositories; `labels`, by repository; `trouble`,
 * why GitHub did not answer it. Nothing of one is ever used for another. */
const known = new Map();
/** Why the logins are not known. */
let trouble = null;
let cannotKeep = false;
/** The agents that can be started; `null` where a mod cannot do that. Asked for each time: the app
 * has none to tell for a moment after the mod has started. */
const agents = () => { try { return weavr.agents(); } catch { return null; } };
/** So long, in seconds, it is waited for them before the first look. */
const AGENTS_COME = 10;

// ---- the page ----

let page = "list";
let draft = null;
/** Whether the conditions that few rules need are unfolded. */
let isMore = false;
let isSure = false;
let trial = null;
/** The page of the ready texts: for which `kind`, and what stands in its fields, `null` before
 * anything was written. A field keeps its text for as long as it has the same number, `n`. */
let ready = null;
let number = 0;
/** What goes out: `ids` of the rules, and whether it `isCopied`. */
let out = null;
/** What somebody else wrote: `got` from it, `not`: the places of rules that are not wanted, and what
 * the person chose for them, `login` and `agent`. Nothing of it is a rule yet. */
let incoming = null;

/** What the app lets this mod do now, `start` and `lines`, each `no`, `asks` or `unseen`. An app
 * that does not say it gives nothing here. */
const may = () => weavr.may ?? {};
const canStart = () => agents() !== null && may().start !== "no";
const isActive = (rule) => rule.on && !problems(rule).length && (canStart() || !startsAgent(rule));
const nameOf = (rule) => rule.name.trim() || words().kinds[rule.when.kind];

/** Says whether it was kept. */
const keep = (key, value) => weavr.store.set(key, value).then(() => true, () => { cannotKeep = true; return false; });
/** Says whether it was kept: what is not kept may run twice, so it does not run. */
async function keepMind() {
  const now = JSON.stringify(mind);
  if (now === written) return true;
  try {
    await weavr.store.set("mind", mind);
    written = now;
    cannotKeep = false;
    return true;
  } catch {
    cannotKeep = true;
    return false;
  }
}
function setRules(next) {
  rules = next;
  keep("rules", rules);
}
/** From now on it begins with what is there, and counts anew how often it runs. */
function forget(id) {
  const without = (of) => Object.fromEntries(Object.entries(of).filter(([key]) => key !== id));
  mind = { ...mind, seen: without(mind.seen), left: without(mind.left), times: without(mind.times) };
}
const begin = (rule) => ({ ...rule, on: true, stopped: false, since: Date.now() });

// ---- the logins of `gh` ----

/** The lane with the fewest logins in it. */
function freeLane() {
  const used = [...known.values()].map((of) => of.lane);
  const count = (lane) => used.filter((one) => one === lane).length;
  return Array.from({ length: LANES }, (_, lane) => lane).sort((a, b) => count(a) - count(b))[0];
}
function about(login) {
  if (!known.has(login)) known.set(login, { login, lane: freeLane(), places: null, placesAt: 0, labels: new Map(), isPreparing: false, trouble: null, isLooking: false, isWanted: false, soon: null });
  return known.get(login);
}
/** For whom a rule works, as `gh` writes it; `undefined` if it has no such login. */
const loginOf = (rule) => inside(accounts?.logins ?? [], rule.login);
const isGone = (rule) => accounts !== null && isOfGitHub(rule) && Boolean(rule.login) && !loginOf(rule);

let asking = null;
/** Which logins there are, asked only when something says that it changed: it goes to GitHub for each. */
function findAccounts() {
  if (!isStale) return asking ?? Promise.resolve();
  isStale = false;
  const hear = (got) => {
    [accounts, trouble] = [got, null];
    for (const [login, of] of known) {
      if (got.logins.includes(login)) continue;
      if (of.soon !== null) clearTimeout(of.soon);
      known.delete(login);
    }
  };
  const fail = (error) => {
    [isStale, trouble] = [true, wrong(error.message)];
    throw error;
  };
  const mine = weavr.logins().then(hear).catch(fail).finally(() => { if (asking === mine) asking = null; });
  asking = mine;
  return mine;
}

// ---- asking GitHub ----

/** The app does not let a mod ask for many things at once, and one that gets no answer must not
 * hold up the others: each login has its lane, and in a lane it is one after the other. */
const lanes = Array.from({ length: LANES }, () => Promise.resolve());
function gh(args, as) {
  const { lane } = about(as);
  const next = lanes[lane].then(() => weavr.exec("gh", args, { as }));
  lanes[lane] = next.catch(() => {});
  return next;
}

/** The answer says whose it is, and only that of the login that was meant is believed. */
async function ask(line, as) {
  const { out, err } = await gh(line, as);
  // With a part of the answer missing `gh` fails as well, and still says the rest.
  const answer = out.trim().startsWith("{") ? JSON.parse(out) : {};
  const by = answer.data?.viewer?.login;
  if (!by) throw new Error(err);
  if (!isSameLogin(by, as)) throw new Error("not logged in as this one");
  return answer;
}

function wrong(said) {
  if (/program .* was not found/i.test(said)) return ["noGh"];
  if (/auth login|not logged|no such login|HTTP 401/i.test(said)) return ["noGhLogin"];
  if (/rate limit/i.test(said)) return ["limit"];
  if (/error connecting|no such host|dial tcp|timeout|network/i.test(said)) return ["noNet"];
  return ["noAnswer", said.split("\n").find(Boolean) ?? ""];
}
/** What went wrong for one login. If it is none any more, `gh` is asked which there are. */
function failed(of, error) {
  of.trouble = wrong(error.message);
  if (of.trouble[0] === "noGhLogin") isStale = true;
}

async function lookForPlaces(of) {
  of.places = readPlaces(await ask(askLine(questionPlaces()), of.login));
  of.placesAt = Date.now();
}

const namesOf = (of) => (of.places ?? []).map((place) => place.name);

const atGitHub = () => (paused ? [] : rules.filter((rule) => isActive(rule) && isOfGitHub(rule)));
/** Not looked at now, and nobody will. */
const isIdle = (of) => of.soon === null && !of.isLooking;

let later = null;
function lookLater(wait, how = () => look(isIdle)) {
  if (later !== null) clearTimeout(later);
  later = setTimeout(how, wait);
}
/** Looks for each login that has rules at work, on its own; `isMeant`: for which of them. */
async function look(isMeant = () => true) {
  // A rule can come to work by a setting of the app, of which nobody tells.
  if (!atGitHub().length) return lookLater(SELDOM);
  await findAccounts().catch(() => {});
  const wanted = atGitHub();
  for (const login of new Set(wanted.map(loginOf).filter(Boolean))) if (isMeant(about(login))) lookAs(about(login));
  if (trouble) lookLater(SELDOM);
  // A login that comes back is noticed by `follow` in most cases.
  else if (wanted.some(isGone)) lookLater(RARE, () => { isStale = true; look(isIdle); });
}
const lookFor = (rule) => look(({ login }) => login === loginOf(rule));

async function lookAs(of) {
  if (of.isLooking) return void (of.isWanted = true);
  [of.isLooking, of.isWanted] = [true, false];
  if (of.soon !== null) clearTimeout(of.soon);
  of.soon = null;
  let isOpen = false;
  try {
    const own = atGitHub().filter((rule) => loginOf(rule) === of.login);
    if (!own.length) return;
    if (needsPlaces(own) && Date.now() - of.placesAt > RARE) await lookForPlaces(of);
    const answer = await ask(askLine(question(own, { known: namesOf(of), now: Date.now() }) ?? "query { viewer { login } }"), of.login);
    of.trouble = null;
    const { prs } = read(answer);
    isOpen = prs.length > 0;
    if (known.get(of.login) === of) await take(own, prs);
  } catch (error) {
    failed(of, error);
  } finally {
    of.isLooking = false;
    if (known.get(of.login) === of) of.soon = setTimeout(() => { of.soon = null; look((one) => one === of); }, of.isWanted ? 0 : isOpen && !of.trouble ? OFTEN : SELDOM);
  }
}

let heard = null;
/** Any program can log in or out. This asks the settings of `gh` on this computer, not GitHub, who
 * is the active one: that is somebody else then. */
async function follow() {
  if (!atGitHub().length && !draft && !trial) return;
  const said = await weavr.exec("gh", ["config", "get", "user", "-h", "github.com"]).catch(() => null);
  if (!said) return;
  const name = said.code === 0 ? said.out.trim() : "";
  const isNew = name !== (heard ?? accounts?.active ?? "");
  heard = name;
  if (!isNew) return;
  isStale = true;
  look(isIdle);
}

// ---- events ----

/** What of these answers is an event. All of it is found before anything is done, so that no rule
 * goes by a label that another one has just set. */
async function take(own, prs) {
  const now = Date.now();
  // One that was changed while the answer was on its way begins with the next.
  const still = own.filter((rule) => rules.includes(rule) && isActive(rule) && !paused);
  const caused = Object.fromEntries(Object.entries(mind.caused).filter(([, at]) => at > now - 7 * DAY));
  const got = lookAt({ rules: still, prs, memory: mind.seen, now, caused, all: rules.map((rule) => rule.id) });
  const left = { ...mind.left };
  for (const [id, n] of Object.entries(got.left)) left[id] = (left[id] ?? 0) + n;
  mind = { ...mind, caused, left, seen: got.memory };
  if (!(await keepMind())) return;
  await go(got.runs);
  await sayLeftOut(got.out);
}

/** The states at the last look; `null` before the first. */
let states = null;
async function watch() {
  const now = Date.now();
  const terminals = weavr.terminals();
  const names = [...new Set([weavr.workspace()?.name, ...terminals.map((one) => one.workspace), ...workspaces].filter(Boolean))].slice(0, 100);
  if (names.length !== workspaces.length) keep("workspaces", workspaces = names);
  const active = paused ? [] : rules.filter((rule) => isActive(rule) && !isOfGitHub(rule));
  const over = finished(states, terminals, mind.given, now);
  states = over.states;
  const late = waited({ rules: active.filter((rule) => rule.when.kind === "waited"), terminals, memory: mind.seen, given: mind.given, now });
  mind = { ...mind, given: over.given, seen: late.memory };
  if (!(await keepMind())) return;
  const event = { key: "finished", at: now, isStranger: false };
  const ended = active.filter((rule) => rule.when.kind === "finished").flatMap((rule) => over.ended.filter((terminal) => isWhere(rule, terminal)).map((terminal) => ({ rule, terminal, event })));
  await go([...ended, ...late.runs]);
}

// ---- telling ----

function report(entry) {
  log = [entry, ...log.filter((one) => one.id !== entry.id)].sort((a, b) => b.at - a.at).slice(0, LOG);
  keep("log", log);
}

let notices = [];
let isTelling = false;
/** None is lost: what comes too soon after one is told together with the next. */
function tell(title, body = "") {
  notices.push([title, body]);
  if (isTelling) return;
  isTelling = true;
  const next = () => {
    if (!notices.length) return void (isTelling = false);
    const [[first, about], ...others] = notices;
    notices = [];
    const more = [...others.slice(0, 5).map(([one]) => one), others.length > 5 && words().more(others.length - 5)].filter(Boolean);
    weavr.notify(first, [about, ...more].filter(Boolean).join(" · ")).catch(() => {});
    setTimeout(next, BETWEEN_NOTICES);
  };
  next();
}

const whatOf = ({ pr, terminal }) => (pr ? `${pr.repository} #${pr.number}` : terminal.name);
/** What stands beside a step that was not done. */
const reason = ({ why, place, said }) => [typeof words().why[why] === "function" ? words().why[why](place) : words().why[why], said].filter(Boolean).join(" ");

// ---- running ----

/** Paused, turned off, changed or deleted, a rule stops before its next step. One that turned
 * itself off finishes what it has begun. */
const isStill = (rule) => {
  const now = rules.find((one) => one.id === rule.id);
  return !paused && now?.since === rule.since && Boolean(now.on || now.stopped);
};
/** The terminals for which a line is asked for now, once for each line. */
const coming = [];
/** Those, and who got work from a rule and has not begun with it. */
const taken = () => [...coming, ...Object.keys(mind.given).filter((id) => !mind.given[id].hasBegun)];
const context = () => ({ terminals: weavr.terminals(), workspaces, agents: agents() ?? [], canStart: canStart(), taken: taken() });

/** The one way in which something at GitHub is changed. */
async function change(rule, line) {
  if (!isStill(rule)) return { why: "stopped" };
  const as = loginOf(rule);
  if (!as) return { why: "login" };
  try {
    const { code, err } = await gh(line, as);
    return code === 0 ? { did: "done" } : { why: "refused", said: err.split("\n").find(Boolean) ?? "" };
  } catch (error) {
    // Without the login `gh` was not started at all.
    if (wrong(error.message)[0] !== "noGhLogin") return { why: "unsure" };
    isStale = true;
    return { why: "login" };
  }
}

function label(rule, step, { pr, id, label: of }) {
  if (!of) return { why: "noSuchLabel" };
  if (pr.labels.includes(step.label.toLowerCase()) === (step.kind === "add")) return { did: "already" };
  return change(rule, labelLine(step.kind, id, of));
}

/** This terminal works for a rule now, and how that ends is no event. */
function give(id, wait) {
  // It may be at work already, before this is known here.
  const hasBegun = weavr.terminals().find((one) => one.id === id)?.state === "working";
  mind = { ...mind, given: { ...mind.given, [id]: { until: Date.now() + wait, hasBegun } } };
  return keepMind();
}

/** What came of a step: `did`, or `why` it was not done and what was `said`. */
const DO = {
  tell(rule, step, got, what) {
    const { kind } = rule.when;
    tell(ownNotice(texts, language(), kind, whatOf(what)) ?? words().events[kind](whatOf(what)), nameOf(rule));
    return { did: "done" };
  },
  async send(rule, { terminal, text }) {
    coming.push(terminal.id);
    try { await weavr.send(terminal.id, text); } catch (error) { return refused(error.message); } finally { coming.splice(coming.indexOf(terminal.id), 1); }
    await give(terminal.id, BEGINS);
    return { did: "done" };
  },
  async start(rule, { agent, workspace, name, text }) {
    let made = null;
    try { made = await weavr.start({ agent, workspace, name, task: text }); } catch (error) { return refused(error.message); }
    await give(made.id, STARTS);
    return { did: "done" };
  },
  add: label,
  remove: label,
  async again(rule, step, { pr, runs }) {
    if (!runs.again.length) return checksOf(pr) in mind.caused ? { did: "already" } : { why: "noRuns" };
    mind = { ...mind, caused: { ...mind.caused, [checksOf(pr)]: Date.now() } };
    if (!(await keepMind())) return { why: "noStore" };
    for (const id of runs.again) {
      const result = await change(rule, againLine(id, pr.repository));
      if (result.why) return result;
    }
    return { did: "done" };
  },
};

/** Asked right before: whose login it is, and whether everything is still as the rule wants it. */
async function askBefore(rule, what, { label: name }, done) {
  const as = loginOf(rule);
  if (!as) return { why: "login" };
  let got = null;
  try {
    got = readBefore(await ask(beforeLine(rule, what.pr, name), as));
  } catch (error) {
    failed(about(as), error);
    return { why: wrong(error.message)[0] === "noGhLogin" ? "login" : "unasked" };
  }
  const why = notNow(rule, what, got, { done, isAgain: checksOf(what.pr) in mind.caused });
  return { why, got };
}

const timesOf = (rule) => recent(mind.times[rule.id] ?? [], Date.now());

const kindOf = (step) => ({ kind: isEither(step) ? "either" : step.kind });
/** One run in the list of what happened; `entry`: the one that goes on. */
function begun(rule, what, entry = { id: `${Date.now()} ${(number += 1)}`, at: Date.now(), name: rule.name, kind: rule.when.kind, what: whatOf(what), address: what.pr?.address ?? null, steps: rule.then.map(kindOf), again: whatIsKept(rule, what) }) {
  const say = (at, result) => {
    entry = { ...entry, steps: entry.steps.map((step, i) => (i === at ? { kind: step.kind, ...result } : step)) };
    report(entry);
  };
  const end = (at, result) => {
    say(at, result);
    if (result.why === "yes") tell(words().yes.waits(nameOf(rule)), entry.what);
    if (!QUIET.includes(result.why)) tell(words().failedRule(nameOf(rule)), `${entry.what}: ${reason(result)}`);
  };
  return { say, end };
}

/** Whether the checks ended while the rule was at work, and not long ago. */
const isFresh = (rule, { runs: { ended } }) => ended !== null && isInTime(rule, ended, Date.now());

/** What a rule passed over is told of as well, each once. */
async function sayLeftOut(all) {
  for (const rule of new Set(all.map((one) => one.rule))) {
    const its = all.filter((one) => one.rule === rule);
    const said = [];
    for (const what of its.slice(0, TIMES)) {
      if (what.event.at === null) {
        const { why, got } = await askBefore(rule, what, {}, []);
        if (why !== "stranger" || !isFresh(rule, got)) continue;
      }
      begun(rule, what).say(0, { why: "stranger" });
      said.push(whatOf(what));
    }
    const more = said.length + Math.max(0, its.length - TIMES) - MOST_NAMED;
    if (said.length) tell(words().leftOut([...said.slice(0, MOST_NAMED), more > 0 && words().more(more)].filter(Boolean).join(", ")), nameOf(rule));
  }
}

/** Whether it runs at all. This is asked for every rule before the first of them does anything:
 * one that starts the checks again would hide from the others that they had failed. */
async function mayRun(rule, what) {
  if (what.event.at === null && isStill(rule) && onlyOften(timesOf(rule), Date.now())) {
    // The list of GitHub does not say when checks ended.
    const { why, got } = await askBefore(rule, what, {}, []);
    if (why === "over") return false;
    if (why) return begun(rule, what).end(0, { why });
    if (!isFresh(rule, got)) return false;
  }
  if (!isStill(rule)) return false;
  if (!onlyOften(timesOf(rule), Date.now())) return tire(rule, what);
  mind = { ...mind, times: { ...mind.times, [rule.id]: [...timesOf(rule), Date.now()] } };
  return true;
}

async function go(all) {
  const ready = [];
  for (const { rule, event, ...about } of all) if (await mayRun(rule, { ...about, event })) ready.push([rule, { ...about, event }]);
  for (const [rule, what] of ready) {
    run(rule, what).catch((error) => {
      console.log(error.message);
      tell(words().failedRule(nameOf(rule)), error.message);
    });
  }
}

let turn = Promise.resolve();
/** Between the question and the change that goes by its answer no other rule changes anything. */
function inTurn(work) {
  const next = turn.then(work);
  turn = next.catch(() => {});
  return next;
}

/** A rule that somebody else wrote does nothing that nobody sees, from the step at `first` on. */
const asksFirst = (rule, first) => rule.asks === true && rule.then.slice(first).some((step) => isUnseen(step, may()));

/** `entry`: one that was not finished. What was done in it stays done. `isAgreed`: the person has
 * seen what it does this time, and said yes. */
async function run(rule, what, entry, isAgreed = false) {
  const { say, end } = begun(rule, what, entry);
  const first = entry ? doneOf(entry) : 0;
  // If one step cannot be done as it is written, none is.
  const planned = plan({ ...rule, then: rule.then.slice(first) }, what, context());
  const cannot = planned.findIndex((step) => step.why);
  if (cannot >= 0) return end(first + cannot, { kind: planned[cannot].kind, why: planned[cannot].why, place: planned[cannot].workspace });
  if (!isAgreed && asksFirst(rule, first)) return end(first, { why: "yes" });
  if (!(await keepMind())) return end(first, { why: "noStore" });

  const done = rule.then.slice(0, first).map((step) => step.kind);
  const doStep = async (at) => {
    const before = isAtGitHub(rule.then[at]) ? await askBefore(rule, what, rule.then[at], done) : {};
    if (before.why) return { why: before.why };
    if (!isStill(rule)) return { why: "stopped" };
    // The switch of the app can have been turned since.
    if (!isAgreed && rule.asks === true && isUnseen(rule.then[at], may())) return { why: "yes" };
    // Since then a terminal may have gone, or an agent may have begun with something else.
    const [step] = plan({ ...rule, then: [rule.then[at]] }, what, context());
    if (step.why) return { kind: step.kind, why: step.why, place: step.workspace };
    // Now it is known which of the two it is, and it stays that: a line that is refused starts nobody.
    if (isEither(rule.then[at])) say(at, { kind: step.kind, waits: true });
    return DO[step.kind](rule, step, before.got, what);
  };
  for (let at = first; at < rule.then.length; at += 1) {
    say(at, { waits: true });
    const result = await (isAtGitHub(rule.then[at]) ? inTurn(() => doStep(at)) : doStep(at));
    if (result.why) return end(at, result);
    say(at, result);
    done.push(rule.then[at].kind);
  }
}

/** The rule of an entry, if what was not done in it can be tried again now. */
function toTry(entry) {
  const rule = paused ? undefined : rules.find((one) => one.id === entry.again?.rule);
  return rule && isActive(rule) && canTry(entry, rule) ? rule : null;
}

/** Whether it is still so, asked now: `what` it is about, or `why` not. */
async function asItIsNow(rule, { event, pr, terminal }, done) {
  if (pr) {
    const { why, got } = await askBefore(rule, { pr, event }, {}, done);
    return why ? { why } : isPlaceOf(rule, got.pr) ? { what: { pr: got.pr, event } } : { why: "stopped" };
  }
  const now = weavr.terminals().find((one) => one.id === terminal.id);
  const isSo = rule.when.kind !== "waited" || (now?.state === "waiting" && event.key === `${now.id} ${now.since}`);
  if (!isSo) return { why: "over" };
  return isWhere(rule, now ?? terminal) ? { what: { terminal: now ?? terminal, event } } : { why: "stopped" };
}

/** A press does what was not done, once. It counts not as one of the ten times: somebody looks. */
async function tryAgain(id, isAgreed = false) {
  const old = log.find((one) => one.id === id);
  const rule = old && toTry(old);
  if (!rule) return;
  const first = doneOf(old);
  const steps = rule.then.map((step, i) => (i < first ? old.steps[i] : { ...kindOf(step), ...(i === first && { waits: true }) }));
  const entry = { ...old, at: Date.now(), steps, again: { ...old.again, steps: mark(rule.then) } };
  // From here on nobody can press it. Closed now, it is not certain whether it was done.
  report(entry);
  const { end } = begun(rule, old.again, entry);
  if (!(await keep("log", log))) return end(first, { why: "noStore" });
  const { why, what } = await asItIsNow(rule, old.again, rule.then.slice(0, first).map((step) => step.kind));
  if (why) return end(first, { why });
  await run(rule, what, entry, isAgreed);
}

/** Whether an entry is looked at before it is done: nobody else would show it. */
const looksFirst = (entry) => { const rule = toTry(entry); return Boolean(rule) && asksFirst(rule, doneOf(entry)); };
/** Shows what is left to do in an entry, with every text as an agent would get it. */
async function lookFirst(entry) {
  const rule = toTry(entry);
  const mine = { rule, from: page, entry: entry.id, isAsking: true };
  [page, trial] = ["trial", mine];
  const first = doneOf(entry);
  const { why, what } = await asItIsNow(rule, entry.again, rule.then.slice(0, first).map((step) => step.kind));
  if (trial !== mine) return;
  trial = { rule, from: mine.from, entry: entry.id, ...(why ? { why } : { what, isEvent: true, steps: plan({ ...rule, then: rule.then.slice(first) }, what, context()) }) };
}

function tire(rule, what) {
  if (!rules.find((one) => one.id === rule.id)?.on) return false;
  setRules(rules.map((one) => (one.id === rule.id ? { ...one, on: false, stopped: true } : one)));
  begun(rule, what).end(0, { why: "often" });
  return false;
}

// ---- trying ----

/** Shows what a rule would do and does nothing. */
async function tryOut(rule) {
  const mine = { rule, from: page, isAsking: true };
  [page, trial] = ["trial", mine];
  const show = (more) => { if (trial === mine) trial = { rule, from: mine.from, ...more }; };
  const with_ = (what, isEvent, isLeft = false) => show({ what, isEvent, isLeft, steps: plan(rule, what, context()) });
  if (!isOfGitHub(rule)) {
    const wanted = rule.when.kind === "waited" ? ["waiting"] : ["done", "quiet"];
    const fitting = weavr.terminals().filter((one) => one.agent && isWhere(rule, one));
    const terminal = fitting.find((one) => wanted.includes(one.state)) ?? fitting[0];
    return terminal ? with_({ terminal }, wanted.includes(terminal.state)) : show({ isNone: true });
  }
  try {
    await findAccounts();
    const as = loginOf(rule);
    if (!as) return show({ isGone: true });
    const of = about(as);
    if (needsPlaces([rule]) && !of.places) await lookForPlaces(of);
    const line = question([rule], { known: namesOf(of), now: Date.now() - (rule.when.kind === "merged" ? 14 * DAY : 0) });
    const { prs } = line ? read(await ask(askLine(line), as)) : { prs: [] };
    const found = newest(rule, prs);
    return found ? with_({ pr: found.pr }, found.isEvent, isLeftOut(rule, found.event)) : show({ isNone: true });
  } catch (error) {
    return show({ trouble: wrong(error.message) });
  }
}

// ---- what a press does ----

const edit = (more) => { [draft, isSure] = [{ ...draft, ...more }, false]; };
const editWhere = (more) => edit({ where: { ...draft.where, ...more } });
/** `text`: empty where it is the original again. */
function setText(part, kind, text) {
  const { [kind]: _, ...others } = texts[language()][part];
  texts = { ...texts, [language()]: { ...texts[language()], [part]: { ...others, ...(text && { [kind]: text }) } } };
  keep("texts", texts);
}
const readyNow = (kind) => readyText(texts, language(), kind);
const showReady = (kind) => { ready = { kind, text: null, notice: null, n: (number += 1) }; };
function readyPage() {
  const { kind, text, notice, n } = ready;
  const written = texts[language()].notices[kind] ?? "";
  return {
    kind, id: `${language()} ${n}`, text: text ?? readyNow(kind), notice: notice ?? written, isOwn: readyNow(kind) !== ORIGINALS[language()][kind], noticeOriginal: words().events[kind]("{what}"),
    textProblem: text?.trim() ? textProblem(kind, text) : null, noticeProblem: notice?.trim() ? noticeProblem(notice) : null,
  };
}
const withKeys = (then) => then.map((step) => ({ ...step, key: `${(number += 1)}` }));
/** For which login the rule in the form works: the one it has, or that of a new one. */
const loginOfDraft = () => draft.login ?? (accounts && usual(accounts, weavr.login()));
/** The rule as it would be kept. */
function whole() {
  const { isNew: _, then, where, ...rest } = draft;
  return { ...rest, name: rest.name.trim(), where, then: then.map(({ key: __, ...step }) => step), login: isOfGitHub(draft) ? loginOfDraft() : null };
}

function open(rule, isNew) {
  [page, draft, isMore, isSure] = ["edit", { id: `${Date.now()} ${(number += 1)}`, login: null, since: 0, ...rule, isNew, then: withKeys(rule.then) }, false, false];
  // A label can have been made since.
  known.forEach((of) => of.labels.clear());
  prepare();
}
/** The one of the login for which the rule in the form works. */
function ofDraft() {
  const login = draft && isOfGitHub(draft) ? inside(accounts?.logins ?? [], loginOfDraft()) : undefined;
  return login ? about(login) : null;
}
const isUnfolded = () => isMore || [draft.where.with, draft.where.without].some((some) => labelsIn(some).length);
/** The repositories whose labels can be chosen: those of the rule, or all that are known. */
const labelled = (of) => (draft.where.repositories ?? namesOf(of)).filter(isPlace);
const isForLabels = () => isUnfolded() || draft.then.some((step) => step.kind === "add" || step.kind === "remove");
const unasked = (of) => (isForLabels() ? labelled(of).slice(0, MOST_ASKED).filter((name) => !of.labels.has(name)) : []);

/** What the form needs to know and only `gh` and GitHub can say, one after the other. */
async function prepare() {
  await findAccounts().catch(() => {});
  const of = ofDraft();
  if (!of || of.isPreparing) return;
  of.isPreparing = true;
  try {
    // While an answer is on its way something else can be chosen.
    while (ofDraft() === of && (!of.places || unasked(of).length)) {
      if (!of.places) await lookForPlaces(of);
      else {
        const names = unasked(of);
        const answer = await ask(askLine(questionLabels(names)), of.login);
        for (const [name, its] of readLabels(answer, names)) of.labels.set(name, its);
      }
      of.trouble = null;
    }
  } catch (error) {
    failed(of, error);
  } finally {
    of.isPreparing = false;
  }
}

/** A choice of the app takes 200 rows, and two are of the form itself. */
const MOST_LABELS = 190;
function labelsNow() {
  const of = ofDraft();
  if (!of) return { list: [], isAsked: false, isAll: true };
  const names = labelled(of);
  const its = names.slice(0, MOST_ASKED).map((name) => of.labels.get(name)).filter(Boolean);
  const { list, isAll } = together(its.map((one) => one.list), MOST_LABELS);
  return { list, isAsked: Boolean(of.places) && !unasked(of).length, isAll: isAll && names.length <= MOST_ASKED && its.every((one) => one.isAll) };
}
function toList() {
  [page, draft, trial, isSure, out, incoming] = ["list", null, null, false, null, null];
}

/** What goes out, and which of the rules nobody could take in. */
function outPage() {
  const cannot = rules.map((rule) => ({ rule, not: whyNotOut(rule) })).filter(({ not }) => not);
  const can = rules.filter((rule) => !cannot.some((one) => one.rule === rule));
  return { can, cannot, chosen: can.filter((rule) => out.ids.includes(rule.id)), isCopied: out.isCopied };
}

/** The rules that came in and are wanted, as they would be kept, and what is still to choose. */
function inPage() {
  const { got, not, n } = incoming;
  const [logins, there, all] = [accounts?.logins ?? [], agents() ?? [], got?.rules ?? []];
  const wanted = all.filter((_, i) => !not.includes(i));
  const login = incoming.login ?? (logins.length === 1 ? logins[0] : null);
  const agent = incoming.agent ?? (there.length === 1 ? there[0].id : "");
  const [asksLogin, asksAgent] = [logins.length > 1 && wanted.some(isOfGitHub), there.length > 1 && wanted.some(startsAgent)];
  const room = MOST_RULES - rules.length;
  return {
    n, got, all, not, login, agent, logins, agents: there, asksLogin, asksAgent, room,
    wanted: wanted.map((rule) => ({ ...rule, login: isOfGitHub(rule) ? login : null, then: rule.then.map((step) => (step.kind === "start" ? { ...step, agent } : step)) })),
    canTake: wanted.length > 0 && wanted.length <= room && !(asksLogin && !login) && !(asksAgent && !agent),
  };
}

const does = {
  back() {
    if (page !== "trial" || trial.from !== "edit") return toList();
    [page, trial] = ["edit", null];
  },
  pause() {
    paused = !paused;
    keep("paused", paused);
    if (paused) return;
    rules.forEach((rule) => forget(rule.id));
    keepMind();
    setRules(rules.map((rule) => (rule.on ? begin(rule) : rule)));
    look();
    watch();
  },
  turn(rule, on) {
    if (on && !canStart() && startsAgent(rule)) return;
    // What is missing is chosen in the form.
    if (on && problems(rule).length) return open(rule, false);
    forget(rule.id);
    keepMind();
    setRules(rules.map((one) => (one.id === rule.id ? (on ? begin(one) : { ...one, on: false, stopped: false }) : one)));
    if (!on) return;
    if (isOfGitHub(rule)) lookFor(rule);
    else watch();
  },
  make: () => { page = "new"; },
  template: (rule) => open(rule, true),
  empty: () => open(EMPTY, true),
  edit: (rule) => open(rule, false),
  log: () => { page = "log"; },
  ready() {
    page = "ready";
    showReady(ready?.kind ?? "requested");
  },
  readyKind: showReady,
  readyText(text) {
    ready = { ...ready, text };
    if (!text.trim() || text === ORIGINALS[language()][ready.kind]) setText("ready", ready.kind, "");
    else if (!textProblem(ready.kind, text)) setText("ready", ready.kind, text);
  },
  readyNotice(notice) {
    ready = { ...ready, notice };
    if (!noticeProblem(notice)) setText("notices", ready.kind, notice.trim());
  },
  original() {
    setText("ready", ready.kind, "");
    showReady(ready.kind);
  },
  useReady(text) {
    if (!textProblem(draft.when.kind, text)) setText("ready", draft.when.kind, text === ORIGINALS[language()][draft.when.kind] ? "" : text);
  },
  again(id) {
    const entry = log.find((one) => one.id === id);
    (looksFirst(entry) ? lookFirst(entry) : tryAgain(id)).catch((error) => console.log(error.message));
  },
  agree() {
    const { entry: id } = trial;
    toList();
    tryAgain(id, true).catch((error) => console.log(error.message));
  },
  asks: (asks) => edit({ asks }),
  out(rule) {
    toList();
    [page, out] = ["out", { ids: rule ? [rule.id] : rules.map((one) => one.id), isCopied: false }];
  },
  outOf: (ids) => { out = { ids, isCopied: false }; },
  copy() {
    weavr.copy(asText(outPage().chosen)).then(() => { if (out) out = { ...out, isCopied: true }; }, (error) => console.log(error.message));
  },
  incoming() {
    toList();
    [page, incoming] = ["in", { got: null, not: [], n: (number += 1) }];
    findAccounts().catch(() => {});
  },
  read(text) { incoming = { ...incoming, got: text.trim() ? fromText(text) : null, not: [] }; },
  want: (ids) => { incoming = { ...incoming, not: incoming.got.rules.map((_, i) => i).filter((i) => !ids.includes(String(i))) }; },
  inAs: (more) => { incoming = { ...incoming, ...more }; },
  take() {
    const { canTake, wanted } = inPage();
    if (!canTake) return;
    setRules([...rules, ...wanted.map((rule) => ({ ...rule, id: `${Date.now()} ${(number += 1)}`, since: 0 }))]);
    toList();
  },
  open: (address) => weavr.open(address),
  try: tryOut,
  tryDraft: () => tryOut(whole()),
  name: (name) => edit({ name }),
  account(login) {
    edit({ login });
    prepare();
  },
  when(more) {
    const [was, kind] = [draft.when.kind, more.kind ?? draft.when.kind];
    // A ready text belongs to its event; what the owner wrote stays. As a new step, for a field keeps its text.
    const then = draft.then.map((step) => (kind !== was && step.text === readyNow(was) ? withKeys([{ ...step, text: readyNow(kind) }])[0] : step));
    edit({ when: { ...draft.when, ...more }, then });
    prepare();
  },
  where: editWhere,
  repositories(names) {
    editWhere({ repositories: names.length ? names : null });
    prepare();
  },
  more() {
    isMore = !isMore;
    prepare();
  },
  add(kind) {
    const text = readyNow(draft.when.kind);
    const more = { send: { workspace: null, text }, start: { open: true, agent: agents()?.[0]?.id ?? "", workspace: null, text }, add: { label: "" }, remove: { label: "" } }[kind];
    edit({ then: [...draft.then, ...withKeys([{ kind, ...more }])] });
    prepare();
  },
  step: (key, more) => edit({ then: draft.then.map((step) => (step.key === key ? { ...step, ...more } : step)) }),
  order(from, to) {
    const then = [...draft.then];
    then.splice(to, 0, ...then.splice(from, 1));
    edit({ then });
  },
  removeStep: (key) => edit({ then: draft.then.filter((step) => step.key !== key) }),
  save() {
    const rule = begin(whole());
    if (problems(rule).length || (!canStart() && startsAgent(rule))) return;
    forget(rule.id);
    keepMind();
    setRules(rules.some((one) => one.id === rule.id) ? rules.map((one) => (one.id === rule.id ? rule : one)) : [...rules, rule].slice(0, MOST_RULES));
    toList();
    if (isOfGitHub(rule)) lookFor(rule);
    else watch();
  },
  delete() {
    if (!isSure) return void (isSure = true);
    const { id } = draft;
    forget(id);
    keepMind();
    setRules(rules.filter((one) => one.id !== id));
    toList();
  },
};

/** What is wrong now, `{login, trouble}`: with a login only where it is not about all of them. */
function troubles() {
  const its = new Set([...atGitHub(), ...(draft ? [whole()] : [])].map(loginOf));
  return [cannotKeep && { trouble: ["noStore"] }, trouble && { trouble }, ...[...known.values()].filter((of) => of.trouble && its.has(of.login))].filter(Boolean);
}

weavr.view(() =>
  draw({
    page, rules, paused, log, accounts, isGone, troubles: troubles(), account: draft && loginOfDraft(), places: ofDraft()?.places ?? null, canAsk: Boolean(ofDraft()), agents: agents() ?? [], terminals: weavr.terminals(), workspaces, isMore: draft && isUnfolded(), labels: draft && labelsNow(), isSure, trial, left: mind.left, isFull: rules.length >= MOST_RULES,
    draft: draft && { ...draft, problems: problems(whole()) }, canStart: canStart(), isActive, nameOf, may: may(), reason, canTry: (entry) => Boolean(toTry(entry)),
    out: page === "out" && outPage(), incoming: page === "in" && inPage(), looksFirst,
    ready: page === "ready" && readyPage(), canBeReady: (text) => text !== readyNow(draft.when.kind) && !textProblem(draft.when.kind, text),
    templates: templates(language(), { agent: agents()?.[0]?.id, canStart: canStart(), text: readyNow }), words: words(), now: Date.now(),
  }, does));

async function begins() {
  // Once the app can start agents, such a rule does not begin with it by itself.
  if (!canStart() && rules.some((rule) => rule.on && startsAgent(rule))) setRules(rules.map((rule) => (startsAgent(rule) ? { ...rule, on: false } : rule)));
  weavr.on("terminals", watch);
  setInterval(watch, OFTEN);
  setInterval(follow, OFTEN);
  // An event of this moment would find no agent to start, and be over.
  const isWaiting = () => canStart() && !agents().length && rules.some((rule) => rule.on && startsAgent(rule));
  for (let i = 0; i < AGENTS_COME && isWaiting(); i += 1) await new Promise((done) => setTimeout(done, 1000));
  look();
  watch();
}
begins();
