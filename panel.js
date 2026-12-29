// What the panel shows. It is given what is known and what a press does, and keeps nothing itself.
import { isSameLogin } from "./account.js";
import { chosen } from "./plan.js";
import { MOST_STEPS, doesMore, givesLine, isEither, isOfGitHub, OF_AGENTS, OF_GITHUB, startsAgent, stepsFor, whoseOf } from "./rules.js";

/** With so many repositories one can look for a name. */
const MANY = 10;
/** Nothing is called so. */
const ALL = "*";
const COUNTS = [1, 2, 3, 4, 5, 6];
const MINUTES = [2, 5, 10, 15, 30, 60];

const KINDS = {
  requested: "people", approvals: "check", changes: "comment", failed: "cross", passed: "check", opened: "pull-request", merged: "merged", comment: "comment", finished: "check", waited: "clock",
};
/** A choice takes 200. */
const MOST_AGENTS = 150;
const STEPS = { send: "terminal", start: "play", add: "tag", remove: "tag", again: "bolt", tell: "bell" };

const small = (text, how = {}) => ui.text(text, { size: 11, colour: "muted", ...how });
const note = (icon, colour, text) => ui.row({ gap: 7, align: "start" }, ui.icon(icon, { size: 14, colour }), ui.text(text, { colour, grow: true }));
const title = (text) => ui.text(text, { size: 12, weight: "bold" });
// What a rule is about, never how it is: a rule for failed checks is not itself in trouble.
const sign = (kind, colour = "accent", size = 14) => ui.icon(KINDS[kind], { size, colour });
const top = (text, words, does) => ui.row({ gap: 6 }, ui.icon("back", { label: words.back, press: does.back }), ui.text(text, { weight: "bold", cut: true, grow: true }));
const choice = (id, label, value, choices, change) => ui.column({ gap: 3 }, small(label), ui.choice(id, { label, value, choices, change }));

function ago(at, { words, now }) {
  const minutes = Math.floor((now - at) / 60000);
  if (minutes < 1) return words.now;
  if (minutes < 60) return words.ago(minutes, words.min);
  return minutes < 48 * 60 ? words.ago(Math.floor(minutes / 60), words.h) : words.ago(Math.floor(minutes / 1440), words.d);
}

const whenOf = ({ when: { kind, count, minutes } }, words) => words.exactly[kind]?.(kind === "approvals" ? count : minutes) ?? words.kinds[kind];
function whereOf(rule, words) {
  const { repositories, workspace, with: has, without } = rule.where;
  if (!isOfGitHub(rule)) return workspace ?? words.everywhere;
  const place = repositories === null ? words.all : repositories.length === 1 ? repositories[0] : words.places(repositories.length);
  return [["requested", "comment"].includes(rule.when.kind) ? null : words.whose[whoseOf(rule)], place, has && `+ ${has}`, without && `− ${without}`].filter(Boolean).join(" · ");
}

/** Whether it has to be said for whom each rule works. */
const hasSeveral = ({ accounts, rules }) => new Set([...(accounts?.logins ?? []), ...rules.map((rule) => rule.login).filter(Boolean)].map((login) => login.toLowerCase())).size > 1;

// ---- the rules ----

function status(rule, state) {
  const { words, isGone, canStart, left } = state;
  return [
    Boolean(rule.stopped) && note("pause", "danger", words.tired),
    !canStart && startsAgent(rule) && note("pause", "warning", words.noStart),
    rule.on && isGone(rule) && note("pause", "warning", words.rests(rule.login)),
    left[rule.id] > 0 && small(words.keptOut(left[rule.id])),
  ];
}

function card(rule, state, does) {
  const { words, paused, isActive, nameOf } = state;
  return ui.column(
    { gap: 6, pad: 9, back: "raised", border: "line", radius: 6 },
    ui.row({ gap: 7 }, sign(rule.when.kind, isActive(rule) && !paused ? "accent" : "muted"), ui.column({ grow: true }, ui.switch(nameOf(rule), rule.on, (isOn) => does.turn(rule, isOn)))),
    status(rule, state),
    Boolean(rule.name || words.exactly[rule.when.kind]) && ui.text(whenOf(rule, words), { size: 12, cut: true, colour: isActive(rule) && !paused ? "text" : "muted" }),
    small(whereOf(rule, words), { cut: true }),
    hasSeveral(state) && Boolean(rule.login) && ui.row({ gap: 7 }, ui.icon("people", { size: 12 }), small(`@${rule.login}`, { cut: true })),
    ui.row({ gap: 7, align: "start" }, ui.icon("right", { size: 12 }), small(rule.then.map((step) => (step.to ? words.whoFor(step.to.name) : words.steps[isEither(step) ? "either" : step.kind])).join(" → "), { grow: true })),
    ui.row({ gap: 6, wrap: true }, ui.button(words.change, () => does.edit(rule)), ui.button(words.try, () => does.try(rule))),
  );
}

const beginnings = ({ templates, words }, does) => [
  templates.map((rule) => ui.row({ gap: 8, pad: 9, back: "raised", border: "line", radius: 6, press: () => does.template(rule) }, sign(rule.when.kind), ui.text(rule.name, { grow: true }))),
  ui.row({ gap: 8, pad: 9, back: "raised", border: "line", radius: 6, press: does.empty }, ui.icon("plus", { size: 14 }), ui.text(words.empty, { grow: true })),
];

function listPage(state, does) {
  const { rules, log, words, paused, troubles, isActive, isFull, may } = state;
  if (!rules.length) return [ui.text(words.intro, { colour: "muted" }), beginnings(state, does)];
  const active = rules.filter(isActive);
  return [
    ui.row({ gap: 6, wrap: true }, ui.button(paused ? words.goOn : words.pause, does.pause, { main: paused })),
    paused && note("pause", "warning", words.paused),
    !paused && !active.length && small(words.noneOn),
    !paused && active.length > 0 && !log.length && !troubles.length && note("check", "muted", words.calm),
    active.some(givesLine) && small(words.lines[may.lines] ?? words.lines.unknown),
    active.some(startsAgent) && may.start !== "unseen" && small(words.startsAsk),
    // One that turned itself off needs somebody to look at it.
    [...rules].sort((a, b) => Boolean(b.stopped) - Boolean(a.stopped)).map((rule) => card(rule, state, does)),
    !isFull && ui.row(ui.button(words.make, does.make)),
    log.length > 0 && ui.column({ gap: 7 }, ui.line(), title(words.log.title), log.slice(0, 3).map((one) => happened(one, state, does)), log.length > 3 && ui.row(ui.button(words.log.all, does.log))),
  ];
}

// ---- what happened ----

function stepLine(step, { words, reason }) {
  const isBad = Boolean(step.why);
  const text = isBad ? reason(step) : step.waits ? words.log.wait : words.log[step.did ?? "next"];
  const [icon, colour] = isBad ? ["cross", "warning"] : step.waits ? ["clock", "warning"] : step.did ? ["check", "working"] : ["right", "muted"];
  return ui.row({ gap: 6, align: "start" }, ui.icon(icon, { size: 11, colour }), small(`${words.steps[step.kind] ?? ""} · ${text}`, { grow: true, colour: isBad ? "text" : "muted" }));
}

function happened(one, state, does) {
  const { words } = state;
  return ui.column(
    { gap: 3 },
    ui.row(
      { gap: 6, radius: 4, ...(one.address && { tip: words.log.open, press: () => does.open(one.address) }) },
      KINDS[one.kind] && sign(one.kind, "muted", 12), ui.text(one.what, { size: 12, cut: true, grow: true }), small(ago(one.at, state)),
    ),
    small(one.name || words.kinds[one.kind], { cut: true }),
    one.steps.map((step) => stepLine(step, state)),
    state.canTry(one) && ui.row(ui.button(words.log.again, () => does.again(one.id))),
  );
}

const logPage = (state, does) => [top(state.words.log.title, state.words, does), state.log.length ? state.log.map((one) => happened(one, state, does)) : small(state.words.log.none)];
const newPage = (state, does) => [top(state.words.make, state.words, does), small(state.words.intro), beginnings(state, does)];

// ---- one of them ----

/** For whom it works, asked only where there is something to choose. */
function whom({ account, accounts, words: { form } }, does) {
  const logins = accounts?.logins ?? [];
  const all = [...new Set([...(account && !logins.some((one) => isSameLogin(one, account)) ? [account] : []), ...logins])];
  if (all.length < 2) return null;
  const value = all.find((one) => isSameLogin(one, account));
  return choice("account", form.account, value, all.map((id) => ({ id, title: `@${id}`, ...(!logins.includes(id) && { about: form.notInGh }) })), does.account);
}

function repositories(draft, state, does) {
  const { words, places, find } = state;
  const chosen = draft.where.repositories;
  const known = [...new Set([...(chosen ?? []), ...(places ?? [])])];
  const fitting = known.filter((name) => name.toLowerCase().includes(find.trim().toLowerCase()));
  return [
    choice("repositories", words.form.repositories, chosen === null ? ALL : "some", [{ id: ALL, title: words.all }, { id: "some", title: words.some }], (id) => does.where({ repositories: id === ALL ? null : [] })),
    chosen !== null && [
      !places && small(words.form.askingPlaces),
      known.length > MANY && ui.field(`find ${draft.id}`, { label: words.form.find, hint: words.form.find, change: does.find }),
      fitting.map((name) => ui.switch(name, chosen.includes(name), (isOn) => does.place(name, isOn))),
      ui.field(`other ${draft.id}`, { label: words.form.other, hint: words.form.other, enter: does.other }),
    ],
  ];
}

function where(draft, state, does) {
  const { words, workspaces } = state;
  const { form } = words;
  const at = draft.where;
  if (!isOfGitHub(draft)) {
    const names = [...new Set([...(at.workspace ? [at.workspace] : []), ...workspaces])];
    return choice("workspace", form.workspace, at.workspace ?? ALL, [{ id: ALL, title: words.everywhere }, ...names.map((name) => ({ id: name, title: name }))], (id) => does.where({ workspace: id === ALL ? null : id }));
  }
  return [
    whom(state, does),
    !["requested", "comment"].includes(draft.when.kind) && choice("whose", form.whose, at.whose, Object.entries(words.whose).map(([id, name]) => ({ id, title: name })), (whose) => does.where({ whose })),
    repositories(draft, state, does),
    ui.field(`with ${draft.id}`, { label: form.with, hint: form.with, value: at.with, change: (text) => does.where({ with: text }) }),
    ui.field(`without ${draft.id}`, { label: form.without, hint: form.without, value: at.without, change: (text) => does.where({ without: text }) }),
    doesMore(draft) && [ui.switch(words.strangers, at.strangers, (isOn) => does.where({ strangers: isOn })), note("people", at.strangers ? "danger" : "muted", words.risk)],
  ];
}

/** Who does a step: one question for all there is to choose. */
function who(step, { words: { form }, terminals }, change) {
  const { to } = step;
  const isStart = step.kind === "start";
  const nameOf = (one) => `${one.name} · ${one.workspace} · ${one.agent ?? form.notOpen}`;
  const open = terminals.filter((one) => one.agent);
  // Known by its name after it was opened anew, as when the rule runs.
  const now = to && chosen(to, terminals);
  const all = [...(to && !now ? [{ ...to, agent: null }] : []), ...open].slice(0, MOST_AGENTS);
  const value = to ? `to ${(now ?? to).id}` : isStart && !isEither(step) ? "always" : "any";
  const choices = [{ id: "any", title: isStart ? form.any : form.anyLine }, isStart && { id: "always", title: form.always }, ...all.map((one) => ({ id: `to ${one.id}`, title: nameOf(one) }))].filter(Boolean);
  return [
    choice(`who ${step.key}`, form.who, value, choices, (id) => {
      const one = all.find((agent) => `to ${agent.id}` === id);
      change({ ...(isStart && { open: id !== "always" }), to: one ? { id: one.id, name: one.name, workspace: one.workspace } : null });
    }),
    to ? [small(form.ifBusy(to.name)), small(isStart ? form.elseNew : form.elseNone)] : isEither(step) && small(form.free),
  ];
}

function stepForm(step, i, draft, state, does) {
  const { words, workspaces, agents, may } = state;
  const { form } = words;
  const change = (more) => does.step(step.key, more);
  const [isLine, isStart, canBeBoth] = [step.kind === "send", step.kind === "start", isEither(step)];
  const names = [...new Set([...(step.workspace ? [step.workspace] : []), ...workspaces])];
  const started = agents.some((one) => one.id === step.agent) ? step.agent : undefined;
  return ui.column(
    { gap: 6, pad: 9, border: "line", radius: 6 },
    ui.row(
      { gap: 6 },
      ui.icon(STEPS[step.kind], { size: 13 }), ui.text(`${i + 1}. ${words.steps[step.kind]}`, { size: 12, weight: "bold", cut: true, grow: true }),
      i > 0 && ui.icon("up", { label: form.up, press: () => does.up(step.key) }), ui.icon("bin", { label: form.removeStep, press: () => does.removeStep(step.key) }),
    ),
    (isLine || isStart) && who(step, state, change),
    isStart && agents.length > 0 && choice(`agent ${step.key}`, canBeBoth ? form.newAgent : form.agent, started, agents.map(({ id, name }) => ({ id, title: name })), (agent) => change({ agent })),
    (isLine || isStart) && [
      !(isLine && step.to) && choice(`workspace ${step.key}`, form.workspace, step.workspace ?? ALL, [{ id: ALL, title: isOfGitHub(draft) ? words.sameName : words.sameOne }, ...names.map((name) => ({ id: name, title: name }))], (id) => change({ workspace: id === ALL ? null : id })),
      ui.field(`text ${step.key}`, { label: isLine ? form.text : form.task, hint: isLine ? form.text : form.task, value: step.text, change: (text) => change({ text }) }),
      isOfGitHub(draft) && small(form.fill),
    ],
    (isLine || canBeBoth) && small(words.lines[may.lines] ?? words.lines.unknown),
    isStart && may.start !== "unseen" && small(state.canStart ? words.startsAsk : words.noStart),
    canBeBoth && may.start === "unseen" && small(words.startsUnseen),
    (step.kind === "add" || step.kind === "remove") && ui.field(`label ${step.key}`, { label: form.label, hint: form.label, value: step.label, change: (text) => change({ label: text.trim() }) }),
  );
}

function editPage(state, does) {
  const { draft, words, canStart, isSure } = state;
  const { form } = words;
  const { kind, count, minutes } = draft.when;
  const steps = stepsFor(draft).filter((one) => one !== "start" || canStart);
  const isOff = draft.problems.length > 0 || (!canStart && startsAgent(draft));
  return [
    top(draft.isNew ? form.new : form.change, words, does),
    ui.field(`name of ${draft.id}`, { label: form.name, hint: form.name, value: draft.name, change: does.name }),
    ui.line(), title(form.when),
    ui.choice("kind", { label: form.when, value: kind, choices: [...OF_GITHUB, ...OF_AGENTS].map((id) => ({ id, title: words.kinds[id] })), change: (id) => does.when({ kind: id }) }),
    kind === "approvals" && choice("count", form.count, String(count), COUNTS.map((n) => ({ id: String(n), title: words.exactly.approvals(n) })), (id) => does.when({ count: Number(id) })),
    kind === "waited" && choice("minutes", form.minutes, String(minutes), MINUTES.map((n) => ({ id: String(n), title: form.for(n) })), (id) => does.when({ minutes: Number(id) })),
    ui.line(), title(form.where),
    where(draft, state, does),
    ui.line(), title(words.then),
    draft.then.map((step, i) => stepForm(step, i, draft, state, does)),
    draft.then.length < MOST_STEPS && ui.choice("add", { label: form.add, choices: steps.map((id) => ({ id, title: words.steps[id] })), change: does.add }),
    ui.line(),
    draft.problems.map((name) => note("cross", "warning", words.problems[name])),
    small(form.isNew),
    ui.row({ gap: 6, wrap: true }, ui.button(form.save, does.save, { main: true, off: isOff }), ui.button(words.try, does.tryDraft, { off: isOff })),
    !draft.isNew && ui.row(ui.button(isSure ? form.deleteReally : form.delete, does.delete, { danger: isSure })),
  ];
}

// ---- trying ----

function would(step, { words, reason, agents }) {
  const { trial } = words;
  if (step.why) return note("cross", "warning", `${words.steps[step.kind]} · ${reason({ why: step.why, place: step.workspace })}`);
  const said = {
    send: () => trial.send(step.terminal.name), start: () => trial.start(agents.find((one) => one.id === step.agent)?.name ?? step.agent, step.workspace),
    add: () => trial.add(step.label), remove: () => trial.remove(step.label), again: () => trial.again, tell: () => trial.tell,
  }[step.kind]();
  return ui.column({ gap: 4 }, note(STEPS[step.kind], "text", said), Boolean(step.text) && ui.column({ pad: 8, back: "raised", radius: 5 }, ui.text(step.text, { size: 12, mono: true })));
}

function trialPage(state, does) {
  const { trial, words, nameOf } = state;
  const { rule, isAsking, isNone, isGone, trouble, what, isEvent, isLeft, steps } = trial;
  return [
    top(words.trial.title, words, does),
    ui.row({ gap: 7 }, sign(rule.when.kind), ui.text(nameOf(rule), { weight: "bold", cut: true, grow: true })),
    Boolean(isAsking) && note("clock", "muted", words.trial.asking),
    Boolean(trouble) && note("cross", "warning", troubleOf(trouble, words)),
    Boolean(isGone) && note("pause", "warning", words.rests(rule.login)),
    Boolean(isNone) && note("find", "muted", isOfGitHub(rule) ? words.trial.none : words.trial.noAgent),
    Boolean(what) && [
      small(words.trial.with),
      ui.column({ gap: 3 }, ui.text(what.pr ? `${what.pr.repository} #${what.pr.number}` : what.terminal.name, { weight: "bold", cut: true }), Boolean(what.pr) && small(what.pr.title, { cut: true })),
      isLeft ? note("people", "warning", words.trial.left) : [!isEvent && small(words.trial.isNot, { colour: "text" }), steps.map((step) => would(step, state))],
    ],
    !isAsking && ui.text(words.trial.nothing, { colour: "muted" }),
  ];
}

// ---- all of it ----

const troubleOf = ([name, said], words) => [words[name], said].filter(Boolean).join(" ");
const PAGES = { list: listPage, new: newPage, edit: editPage, trial: trialPage, log: logPage };

export function draw(state, does) {
  const { accounts, troubles, page, words, rules } = state;
  return ui.scroll(
    { gap: 10, pad: 12, grow: true },
    page === "list" && accounts?.logins.length === 1 && !hasSeveral(state) && rules.some((rule) => rule.login) && ui.row({ gap: 6 }, ui.icon("people", { size: 13 }), ui.text(`@${accounts.logins[0]}`, { size: 12, cut: true })),
    page !== "trial" && troubles.map(({ login, trouble }) => note("cross", "warning", `${login && accounts?.logins.length > 1 ? `@${login}: ` : ""}${troubleOf(trouble, words)}`)),
    PAGES[page](state, does),
  );
}
