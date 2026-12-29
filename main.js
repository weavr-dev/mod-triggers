// Watches, and does what the rules of its owner say. What a rule is, is in `rules.js`; what counts
// as an event in `events.js`; what a rule would do in `plan.js`; what GitHub is asked in
// `github.js`. Everything goes to GitHub through `gh`, which its owner has logged in: this mod
// never sees the key. That a rule runs is kept before it runs, so it runs at most once.
import { TIMES, checksOf, finished, isInTime, isLeftOut, isWhere, look as lookAt, newest, onlyOften, recent, waited } from "./events.js";
import { againLine, askLine, beforeLine, labelLine, needsPlaces, question, questionPlaces, read, readBefore, readPlaces } from "./github.js";
import { draw } from "./panel.js";
import { notNow, plan } from "./plan.js";
import { EMPTY, isAtGitHub, isEither, isOfGitHub, isPlace, isRule, problems, startsAgent, templates } from "./rules.js";
import { WORDS } from "./words.js";

const OFTEN = 30000;
const SELDOM = 300000;
const RARE = 900000;
const DAY = 86400000;
/** An agent that got work from a rule begins with it in this time, or it was not for that. */
const BEGINS = 120000;
const STARTS = 600000;
/** The app shows one notice of a mod in three seconds. */
const BETWEEN_NOTICES = 4000;
const LOG = 50;
const MOST_RULES = 30;
/** So many are named in one notice. */
const MOST_NAMED = 3;
/** Nobody has to hear of these: the person did it, or it settled itself. */
const QUIET = ["saidNo", "stopped", "over", "gone", "labels"];

const words = () => WORDS[weavr.language] ?? WORDS.en;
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

// ---- what is known ----

/** Whose `gh` is; `null` until GitHub said so. */
let login = null;
let places = null;
let placesAt = 0;
let trouble = null;
let looked = 0;
let looking = false;
let isWanted = false;
let soon = null;
/** The agents that can be started; `null` where a mod cannot do that. Asked for each time: the app
 * has none to tell for a moment after the mod has started. */
const agents = () => { try { return weavr.agents(); } catch { return null; } };
/** So long, in seconds, it is waited for them before the first look. */
const AGENTS_COME = 10;

// ---- the page ----

let page = "list";
let draft = null;
let find = "";
let isSure = false;
let trial = null;
let number = 0;

/** What the app lets this mod do now, `start` and `lines`, each `no`, `asks` or `unseen`. An app
 * that does not say it gives nothing here. */
const may = () => weavr.may ?? {};
const canStart = () => agents() !== null && may().start !== "no";
const isActive = (rule) => rule.on && !problems(rule).length && (canStart() || !startsAgent(rule));
const nameOf = (rule) => rule.name.trim() || words().kinds[rule.when.kind];

const keep = (key, value) => weavr.store.set(key, value).catch(() => { trouble = ["noStore"]; });
/** Says whether it was kept: what is not kept may run twice, so it does not run. */
async function keepMind() {
  const now = JSON.stringify(mind);
  if (now === written) return true;
  try {
    await weavr.store.set("mind", mind);
    written = now;
    if (trouble?.[0] === "noStore") trouble = null;
    return true;
  } catch {
    trouble = ["noStore"];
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

// ---- asking GitHub ----

let last = Promise.resolve();
/** One after the other: the app does not let a mod ask for many things at once. */
function gh(args) {
  const next = last.then(() => weavr.exec("gh", args));
  last = next.catch(() => {});
  return next;
}

async function ask(line) {
  const { out, err } = await gh(line);
  // With a part of the answer missing `gh` fails as well, and still says the rest.
  const answer = out.trim().startsWith("{") ? JSON.parse(out) : {};
  if (!answer.data?.viewer?.login) throw new Error(err);
  return answer;
}

function wrong(said) {
  if (/program .* was not found/i.test(said)) return ["noGh"];
  if (/auth login|not logged|HTTP 401/i.test(said)) return ["noGhLogin"];
  if (/rate limit/i.test(said)) return ["limit"];
  if (/error connecting|no such host|dial tcp|timeout|network/i.test(said)) return ["noNet"];
  return ["noAnswer", said.split("\n").find(Boolean) ?? ""];
}

function belongsTo(name) {
  if (name === login) return;
  [login, places, placesAt] = [name, null, 0];
  if (name) keep("login", name);
}

async function lookForPlaces() {
  const got = readPlaces(await ask(askLine(questionPlaces())));
  belongsTo(got.me);
  [places, placesAt] = [got.places, Date.now()];
}

async function look() {
  if (looking) return void (isWanted = true);
  [looking, isWanted] = [true, false];
  if (soon !== null) clearTimeout(soon);
  let [again, isOpen] = [false, false];
  try {
    const all = paused ? [] : rules.filter((rule) => isActive(rule) && isOfGitHub(rule));
    if (!all.length) return;
    // Only the answer says whose it is. Until then it is asked for whoever it was the last time.
    const guess = login ?? weavr.store.get("login");
    const own = all.filter((rule) => rule.login === guess);
    if (needsPlaces(own) && Date.now() - placesAt > RARE) await lookForPlaces();
    const answer = await ask(askLine(question(own, { known: places ?? [], now: Date.now() }) ?? "query { viewer { login } }"));
    const { me, prs } = read(answer);
    belongsTo(me);
    [trouble, looked, again] = [trouble?.[0] === "noStore" ? trouble : null, Date.now(), me !== guess];
    if (again) return;
    isOpen = prs.length > 0;
    await take(own, prs);
  } catch (error) {
    trouble = wrong(error.message);
    if (trouble[0] === "noGhLogin") belongsTo(null);
  } finally {
    looking = false;
    soon = setTimeout(look, again || isWanted ? 0 : isOpen && trouble?.[0] !== "limit" ? OFTEN : SELDOM);
  }
}

let heard = null;
/** Any program can change the login. This asks the settings of `gh` on this computer, not GitHub. */
async function follow() {
  if (looking || paused || trouble?.[0] === "limit" || !rules.some((rule) => isActive(rule) && isOfGitHub(rule))) return;
  const said = await gh(["config", "get", "user", "-h", "github.com"]).catch(() => null);
  const name = said?.code === 0 ? said.out.trim() : "";
  if (looking || !name || name === heard) return;
  heard = name;
  if (name !== login) look();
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
  try {
    const { code, err } = await gh(line);
    return code === 0 ? { did: "done" } : { why: "refused", said: err.split("\n").find(Boolean) ?? "" };
  } catch {
    return { why: "unsure" };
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
const refused = ({ message }) => (/said no/.test(message) ? { why: "saidNo" } : /not free/.test(message) ? { why: "notFree" } : { why: "app", said: message });

/** What came of a step: `did`, or `why` it was not done and what was `said`. */
const DO = {
  tell(rule, step, got, what) {
    tell(words().events[rule.when.kind](whatOf(what)), nameOf(rule));
    return { did: "done" };
  },
  async send(rule, { terminal, text }) {
    coming.push(terminal.id);
    try { await weavr.send(terminal.id, text); } catch (error) { return refused(error); } finally { coming.splice(coming.indexOf(terminal.id), 1); }
    await give(terminal.id, BEGINS);
    return { did: "done" };
  },
  async start(rule, { agent, workspace, name, text }) {
    let made = null;
    try { made = await weavr.start({ agent, workspace, name, task: text }); } catch (error) { return refused(error); }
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
  let got = null;
  try { got = readBefore(await ask(beforeLine(rule, what.pr, name))); } catch { return { why: "unasked" }; }
  const why = notNow(rule, what, got, { done, isAgain: checksOf(what.pr) in mind.caused });
  if (why === "login") look();
  return { why, got };
}

const timesOf = (rule) => recent(mind.times[rule.id] ?? [], Date.now());

/** One run in the list of what happened. */
function begun(rule, what) {
  let entry = { id: `${Date.now()} ${(number += 1)}`, at: Date.now(), name: rule.name, kind: rule.when.kind, what: whatOf(what), address: what.pr?.address ?? null, steps: rule.then.map((step) => ({ kind: isEither(step) ? "either" : step.kind })) };
  const say = (at, result) => {
    entry = { ...entry, steps: entry.steps.map((step, i) => (i === at ? { kind: step.kind, ...result } : step)) };
    report(entry);
  };
  const end = (at, result) => {
    say(at, result);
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

async function run(rule, what) {
  const { say, end } = begun(rule, what);
  // If one step cannot be done as it is written, none is.
  const planned = plan(rule, what, context());
  const cannot = planned.findIndex((step) => step.why);
  if (cannot >= 0) return end(cannot, { kind: planned[cannot].kind, why: planned[cannot].why, place: planned[cannot].workspace });
  if (!(await keepMind())) return end(0, { why: "noStore" });

  const done = [];
  const doStep = async (at) => {
    const before = isAtGitHub(rule.then[at]) ? await askBefore(rule, what, rule.then[at], done) : {};
    if (before.why) return { why: before.why };
    if (!isStill(rule)) return { why: "stopped" };
    // Since then a terminal may have gone, or an agent may have begun with something else.
    const [step] = plan({ ...rule, then: [rule.then[at]] }, what, context());
    if (step.why) return { kind: step.kind, why: step.why, place: step.workspace };
    // Now it is known which of the two it is, and it stays that: a line that is refused starts nobody.
    if (isEither(rule.then[at])) say(at, { kind: step.kind, waits: true });
    return DO[step.kind](rule, step, before.got, what);
  };
  for (let at = 0; at < rule.then.length; at += 1) {
    say(at, { waits: true });
    const result = await (isAtGitHub(rule.then[at]) ? inTurn(() => doStep(at)) : doStep(at));
    if (result.why) return end(at, result);
    say(at, result);
    done.push(rule.then[at].kind);
  }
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
    if (needsPlaces([rule]) && !places) await lookForPlaces();
    const line = question([rule], { known: places ?? [], now: Date.now() - (rule.when.kind === "merged" ? 14 * DAY : 0) });
    const { me, prs } = line ? read(await ask(askLine(line))) : { me: login, prs: [] };
    belongsTo(me);
    if (rule.login !== me) return show({ other: me });
    const found = newest(rule, prs);
    return found ? with_({ pr: found.pr }, found.isEvent, isLeftOut(rule, found.event)) : show({ isNone: true });
  } catch (error) {
    return show({ trouble: wrong(error.message) });
  }
}

// ---- what a press does ----

const edit = (more) => { [draft, isSure] = [{ ...draft, ...more }, false]; };
const editWhere = (more) => edit({ where: { ...draft.where, ...more } });
const withKeys = (then) => then.map((step) => ({ ...step, key: `${(number += 1)}` }));
/** The rule as it would be kept. It stays with the login under which it was made. */
function whole() {
  const { isNew: _, then, where, ...rest } = draft;
  const trimmed = { ...where, with: where.with.trim(), without: where.without.trim() };
  return { ...rest, name: rest.name.trim(), where: trimmed, then: then.map(({ key: __, ...step }) => step), login: isOfGitHub(draft) ? (draft.login ?? login) : null };
}

function open(rule, isNew) {
  [page, draft, find, isSure] = ["edit", { id: `${Date.now()} ${(number += 1)}`, login: null, since: 0, ...rule, isNew, then: withKeys(rule.then) }, "", false];
  // Whose it is and in which repositories it can be: only GitHub knows.
  if (!places) lookForPlaces().then(() => { if (trouble?.[0] !== "noStore") trouble = null; }).catch((error) => { trouble = wrong(error.message); });
}
function toList() {
  [page, draft, trial, isSure] = ["list", null, null, false];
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
    forget(rule.id);
    keepMind();
    setRules(rules.map((one) => (one.id === rule.id ? (on ? begin(one) : { ...one, on: false, stopped: false }) : one)));
    if (on) (isOfGitHub(rule) ? look : watch)();
  },
  make: () => { page = "new"; },
  template: (rule) => open(rule, true),
  empty: () => open(EMPTY, true),
  edit: (rule) => open(rule, false),
  log: () => { page = "log"; },
  open: (address) => weavr.open(address),
  try: tryOut,
  tryDraft: () => tryOut(whole()),
  name: (name) => edit({ name }),
  when: (more) => edit({ when: { ...draft.when, ...more } }),
  where: editWhere,
  place(name, isOn) {
    const now = draft.where.repositories ?? [];
    editWhere({ repositories: isOn ? [...new Set([...now, name])] : now.filter((one) => one !== name) });
  },
  other: (name) => { if (isPlace(name.trim())) does.place(name.trim(), true); },
  find: (text) => { find = text; },
  add(kind) {
    const more = { send: { workspace: null, text: "" }, start: { open: true, agent: agents()?.[0]?.id ?? "", workspace: null, text: "" }, add: { label: "" }, remove: { label: "" } }[kind];
    edit({ then: [...draft.then, ...withKeys([{ kind, ...more }])] });
  },
  step: (key, more) => edit({ then: draft.then.map((step) => (step.key === key ? { ...step, ...more } : step)) }),
  up(key) {
    const at = draft.then.findIndex((step) => step.key === key);
    const then = [...draft.then];
    then.splice(at - 1, 0, ...then.splice(at, 1));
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
    (isOfGitHub(rule) ? look : watch)();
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

weavr.view(() =>
  draw({
    page, rules, paused, log, login, places, trouble, looked, agents: agents() ?? [], terminals: weavr.terminals(), workspaces, find, isSure, trial, left: mind.left, isFull: rules.length >= MOST_RULES,
    draft: draft && { ...draft, problems: problems(whole()) }, canStart: canStart(), isActive, nameOf, may: may(), reason,
    templates: templates(weavr.language, { agent: agents()?.[0]?.id, canStart: canStart() }), words: words(), now: Date.now(),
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
