// What the panel shows. It is given what is known and what a press does, and keeps nothing itself.
import { isSameLogin } from "./account.js";
import { chosen } from "./plan.js";
import { MOST_STEPS, doesMore, givesLine, isEither, isOfGitHub, OF_AGENTS, OF_GITHUB, startsAgent, stepsFor, whoseOf, asKept, labelsIn } from "./rules.js";
import { COUNTS, MINUTES } from "./share.js";

/** Nothing is called so. */
const ALL = "*";

const KINDS = {
  requested: "people", approvals: "check", changes: "comment", failed: "cross", passed: "check", opened: "pull-request", merged: "merged", comment: "comment", finished: "check", waited: "clock",
};
/** A choice takes 200 rows. */
const MOST_ROWS = 200;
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
  const { repositories, workspace } = rule.where;
  if (!isOfGitHub(rule)) return workspace ?? words.everywhere;
  const place = repositories === null ? words.all : repositories.length === 1 ? repositories[0] : words.places(repositories.length);
  return [["requested", "comment"].includes(rule.when.kind) ? null : words.whose[whoseOf(rule)], place].filter(Boolean).join(" · ");
}
const oneOf = (labels, words) => labels.map((label) => `“${label}”`).join(` ${words.or} `);
function labelsOf(rule, words) {
  if (!isOfGitHub(rule)) return [];
  const [some, none] = [labelsIn(rule.where.with), labelsIn(rule.where.without)];
  return [some.length > 0 && words.onlyWith(oneOf(some, words)), none.length > 0 && words.notWith(oneOf(none, words))].filter(Boolean);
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
    rule.asks === true && doesMore(rule) && ui.row({ gap: 7, align: "start" }, ui.icon("question", { size: 12 }), small(words.yes.foreign, { grow: true })),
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
    labelsOf(rule, words).map((said) => ui.row({ gap: 7, align: "start" }, ui.icon("tag", { size: 12 }), small(said, { grow: true }))),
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
  const toReady = ui.button(words.ready.title, does.ready);
  const toIn = ui.button(words.in.open, does.incoming);
  if (!rules.length) return [ui.text(words.intro, { colour: "muted" }), beginnings(state, does), ui.row({ gap: 6, wrap: true }, toReady, toIn)];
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
    ui.row({ gap: 6, wrap: true }, !isFull && ui.button(words.make, does.make), toReady, ui.button(words.out.open, () => does.out()), toIn),
    log.length > 0 && ui.column({ gap: 7 }, ui.line(), title(words.log.title), log.slice(0, 3).map((one) => happened(one, state, does)), log.length > 3 && ui.row(ui.button(words.log.all, does.log))),
  ];
}

// ---- what happened ----

function stepLine(step, { words, reason }) {
  const isBad = Boolean(step.why);
  const text = isBad ? reason(step) : step.waits ? words.log.wait : words.log[step.did ?? "next"];
  const [icon, colour] = step.why === "yes" ? ["clock", "warning"] : isBad ? ["cross", "warning"] : step.waits ? ["clock", "warning"] : step.did ? ["check", "working"] : ["right", "muted"];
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
    state.canTry(one) && ui.row(ui.button(state.looksFirst(one) ? words.yes.look : words.log.again, () => does.again(one.id))),
  );
}

const logPage = (state, does) => [top(state.words.log.title, state.words, does), state.log.length ? state.log.map((one) => happened(one, state, does)) : small(state.words.log.none)];
const newPage = (state, does) => [top(state.words.make, state.words, does), small(state.words.intro), beginnings(state, does), ui.row(ui.button(state.words.in.open, does.incoming))];

// ---- one of them ----

/** For whom it works, asked only where there is something to choose. */
function whom({ account, accounts, words: { form } }, does) {
  const logins = accounts?.logins ?? [];
  const all = [...new Set([...(account && !logins.some((one) => isSameLogin(one, account)) ? [account] : []), ...logins])];
  if (all.length < 2) return null;
  const value = all.find((one) => isSameLogin(one, account));
  return choice("account", form.account, value, all.map((id) => ({ id, title: `@${id}`, ...(!logins.includes(id) && { about: form.notInGh }) })), does.account);
}

function repositories(draft, { words: { all, form }, places, canAsk, troubles }, does) {
  const chosen = draft.where.repositories ?? [];
  const names = (places ?? []).map((place) => place.name);
  // One that GitHub does not list stays in the rule until its owner takes it out.
  const missing = chosen.filter((name) => !names.includes(name)).map((name) => ({ id: name, title: name, ...(places && { about: form.notListed }) }));
  let room = MOST_ROWS - chosen.length;
  const listed = names.filter((name) => chosen.includes(name) || (room -= 1) >= 0).map((name) => ({ id: name, title: name }));
  const rows = [...missing, ...listed];
  return [
    rows.length > 0 && ui.column({ gap: 3 }, small(form.repositories), ui.choice("repositories", { label: all, many: true, value: chosen, choices: rows, change: does.repositories })),
    !places && canAsk && !troubles.length && small(form.askingPlaces),
    Boolean(places) && !rows.length && small(form.noPlaces),
    !chosen.length && rows.length > 0 && small(form.allOfThem),
  ];
}

const idOf = (label) => `label ${label.toLowerCase()}`;
/** The labels that GitHub has. What is chosen is always among them. */
function labelRows(chosen, { labels, words: { form } }) {
  const rows = labels.list.map(({ name, colour }) => ({ id: idOf(name), title: name, ...(colour && { colour }) }));
  const missing = chosen.filter((label) => !rows.some((row) => row.id === idOf(label)));
  return [...missing.map((label) => ({ id: idOf(label), title: label, ...(labels.isAsked && { about: form.noSuchLabel }) })), ...rows];
}
/** The one that a step adds or removes. */
function labelChoice(id, { label, value }, state, change) {
  const rows = labelRows(value ? [value] : [], state);
  return rows.length ? choice(id, label, value ? idOf(value) : undefined, rows, (chosen) => change(rows.find((row) => row.id === chosen).title)) : null;
}
/** Those of a condition; `none`: the words where there is none. */
function labelTicks(id, { label, value, none }, state, change) {
  const chosen = labelsIn(value);
  const rows = labelRows(chosen, state);
  return rows.length > 0 && ui.column({ gap: 3 }, small(label), ui.choice(id, { label: none, many: true, value: chosen.map(idOf), choices: rows, change: (ids) => change(asKept(rows.filter((row) => ids.includes(row.id)).map((row) => row.title))) }));
}
/** What is to be known about the labels beside the choice. */
const aboutLabels = ({ labels, canAsk, troubles, words: { form } }) => [
  !labels.isAsked && canAsk && !troubles.length && small(form.askingLabels), labels.isAsked && !labels.list.length && small(form.noLabels), labels.isAsked && !labels.isAll && small(form.notAll),
];

/** Conditions that few rules need, folded until one is set. */
function more(draft, state, does) {
  const { words: { form }, isMore } = state;
  const { with: has, without } = draft.where;
  return [
    ui.row({ gap: 6, radius: 4, press: does.more }, ui.icon(isMore ? "down" : "right", { size: 12 }), ui.text(form.more, { size: 12, grow: true })),
    isMore && [
      labelTicks("with", { label: form.with, value: has, none: form.withNone }, state, (label) => does.where({ with: label })), small(form.withWhat),
      labelTicks("without", { label: form.without, value: without, none: form.withoutNone }, state, (label) => does.where({ without: label })), small(form.withoutWhat),
      aboutLabels(state),
    ],
  ];
}

/** Forks and bots count as from outside in a private repository as well, and nobody else does. On
 * one's own pull requests there is then nobody left to skip, unless somebody was. */
function strangers(draft, { words, places, left }, does) {
  const { repositories: chosen, strangers: isOn } = draft.where;
  if (!doesMore(draft)) return null;
  const isPrivate = Boolean(chosen?.length) && chosen.every((name) => places?.find((place) => place.name === name)?.isPrivate);
  const isOnlyMe = whoseOf(draft) === "mine" && !["comment", "changes"].includes(draft.when.kind);
  if (isPrivate && isOnlyMe && !isOn && !left[draft.id]) return null;
  const [name, off] = isPrivate ? [words.botsAndForks, words.botsOff] : [words.strangers, words.strangersOff];
  return [ui.switch(name, isOn, (on) => does.where({ strangers: on })), note("people", isOn ? "danger" : "muted", isOn ? words.risk : off)];
}

function where(draft, state, does) {
  const { words, workspaces, accounts, account, isGone } = state;
  const { form } = words;
  const at = draft.where;
  if (!isOfGitHub(draft)) {
    const names = [...new Set([...(at.workspace ? [at.workspace] : []), ...workspaces])];
    return choice("workspace", form.workspace, at.workspace ?? ALL, [{ id: ALL, title: words.everywhere }, ...names.map((name) => ({ id: name, title: name }))], (id) => does.where({ workspace: id === ALL ? null : id }));
  }
  return [
    whom(state, does),
    isGone({ ...draft, login: account }) && note("pause", "warning", words.rests(account)),
    accounts?.logins.length === 0 && !account && note("cross", "warning", words.noGhLogin),
    !["requested", "comment"].includes(draft.when.kind) && choice("whose", form.whose, at.whose, Object.entries(words.whose).map(([id, name]) => ({ id, title: name })), (whose) => does.where({ whose })),
    repositories(draft, state, does),
    more(draft, state, does),
    strangers(draft, state, does),
  ];
}

/** Who does a step: one question for all there is to choose. */
function who(step, { words: { form }, terminals }, change) {
  const { to } = step;
  const isStart = step.kind === "start";
  const open = terminals.filter((one) => one.agent);
  // Known by its name after it was opened anew, as when the rule runs.
  const now = to && chosen(to, terminals);
  const all = [...(to && !now ? [{ ...to, agent: null }] : []), ...open].slice(0, MOST_AGENTS);
  const value = to ? `to ${(now ?? to).id}` : isStart && !isEither(step) ? "always" : "any";
  const rowOf = (one) => ({ id: `to ${one.id}`, title: one.name, ...(one.workspace && { group: one.workspace }), about: one.agent ?? form.notOpen, ...(one.state && { state: one.state }) });
  const choices = [{ id: "any", title: isStart ? form.any : form.anyLine, group: form.nobody }, isStart && { id: "always", title: form.always, group: form.nobody }, ...all.map(rowOf)].filter(Boolean);
  const said = to ? (isStart ? form.busyNew : form.busyNone) : isEither(step) && form.free;
  return [
    choice(`who ${step.key}`, form.who, value, choices, (id) => {
      const one = all.find((agent) => `to ${agent.id}` === id);
      change({ ...(isStart && { open: id !== "always" }), to: one ? { id: one.id, name: one.name, workspace: one.workspace } : null });
    }),
    Boolean(said) && small(said),
  ];
}

const nameOfStep = (kind, words) => words.steps[kind === "start" ? "task" : kind];

function stepForm(step, i, draft, state, does) {
  const { words, workspaces, agents } = state;
  const { form } = words;
  const change = (more) => does.step(step.key, more);
  const [isLine, isStart, canBeBoth] = [step.kind === "send", step.kind === "start", isEither(step)];
  const names = [...new Set([...(step.workspace ? [step.workspace] : []), ...workspaces])];
  const started = agents.some((one) => one.id === step.agent) ? step.agent : undefined;
  return ui.column(
    { gap: 6, pad: 9, border: "line", radius: 6 },
    ui.row(
      { gap: 6 },
      ui.icon(STEPS[step.kind], { size: 13 }), ui.text(`${i + 1}. ${nameOfStep(step.kind, words)}`, { size: 12, weight: "bold", cut: true, grow: true }),
      ui.icon("bin", { label: form.removeStep, press: () => does.removeStep(step.key) }),
    ),
    (isLine || isStart) && who(step, state, change),
    (isLine || isStart) && [
      !(isLine && step.to) && choice(`workspace ${step.key}`, form.workspace, step.workspace ?? ALL, [{ id: ALL, title: isOfGitHub(draft) ? words.sameName : words.sameOne }, ...names.map((name) => ({ id: name, title: name }))], (id) => change({ workspace: id === ALL ? null : id })),
      isStart && agents.length > 0 && choice(`agent ${step.key}`, canBeBoth ? form.newAgent : form.agent, started, agents.map(({ id, name }) => ({ id, title: name })), (agent) => change({ agent })),
      ui.column({ gap: 3 }, small(form.text), ui.field(`text ${step.key}`, { wrap: true, label: form.text, hint: form.text, value: step.text, change: (text) => change({ text }) })),
      isOfGitHub(draft) && small(form.fill),
      state.canBeReady(step.text) && ui.row(ui.button(form.useReady, () => does.useReady(step.text))),
    ],
    (step.kind === "add" || step.kind === "remove") && isOfGitHub(draft) && [labelChoice(`label ${step.key}`, { label: form.label, value: step.label }, state, (label) => change({ label })), aboutLabels(state)],
  );
}

function editPage(state, does) {
  const { draft, words, canStart, isSure, may } = state;
  const { form } = words;
  const more = { send: form.onlyOpen, start: form.orNew };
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
    ui.line(), title(isOfGitHub(draft) ? form.where : form.whereAgent),
    where(draft, state, does),
    ui.line(), title(words.then),
    // Alone in its column: the app counts what stands in it.
    ui.column({ gap: 10, order: does.order }, draft.then.map((step, i) => stepForm(step, i, draft, state, does))),
    draft.then.length < MOST_STEPS && ui.choice("add", { label: form.add, choices: steps.map((id) => ({ id, title: nameOfStep(id, words), ...(id in more && { about: more[id] }) })), change: does.add }),
    givesLine(draft) && small(words.lines[may.lines] ?? words.lines.unknown),
    "asks" in draft && doesMore(draft) && [ui.switch(words.yes.each, draft.asks, does.asks), small(words.yes.eachWhat)],
    startsAgent(draft) && (may.start !== "unseen" ? small(canStart ? words.startsAsk : words.noStart) : draft.then.some(isEither) && small(words.startsUnseen)),
    ui.line(),
    draft.problems.map((name) => note("cross", "warning", words.problems[name])),
    small(form.isNew),
    ui.row({ gap: 6, wrap: true }, ui.button(form.save, does.save, { main: true, off: isOff }), ui.button(words.try, does.tryDraft, { off: isOff })),
    !draft.isNew && ui.row({ gap: 6, wrap: true }, ui.button(words.out.open, () => does.out(draft)), ui.button(isSure ? form.deleteReally : form.delete, does.delete, { danger: isSure })),
  ];
}

// ---- rules for others, and those of others ----

const written = (text) => ui.column({ pad: 8, back: "raised", radius: 5 }, ui.text(text, { size: 12, mono: true }));
/** All that a rule says, with nothing cut or counted. */
function inFull(rule, words) {
  const { repositories } = rule.where;
  return [
    ui.text(whenOf(rule, words), { size: 12 }),
    !isOfGitHub(rule) && small(words.everywhere),
    isOfGitHub(rule) && !["requested", "comment"].includes(rule.when.kind) && small(words.whose[whoseOf(rule)]),
    isOfGitHub(rule) && (repositories === null ? small(words.all) : repositories.map((name) => small(name))),
    labelsOf(rule, words).map((said) => small(said)),
    rule.then.map((step, i) => ui.column(
      { gap: 4 },
      ui.text(`${i + 1}. ${words.steps[isEither(step) ? "either" : step.kind]}${step.label ? `: “${step.label}”` : ""}`, { size: 12, weight: "bold" }),
      Boolean(step.text) && written(step.text),
    )),
  ];
}
const headOf = (rule, colour, nameOf) => ui.row({ gap: 7 }, sign(rule.when.kind, colour), ui.text(nameOf(rule), { weight: "bold", grow: true, ...(colour === "muted" && { colour }) }));
const box = (...of) => ui.column({ gap: 6, pad: 9, border: "line", radius: 6 }, ...of);
const whyNot = ({ why, problem }, words) => (why === "problem" ? words.problems[problem] : words.in.why[why]);

function outPage({ out: { can, cannot, chosen, isCopied }, words, nameOf }, does) {
  const { out: said } = words;
  return [
    top(said.title, words, does),
    small(said.intro),
    can.length > 0 && ui.column({ gap: 3 }, small(said.which), ui.choice("export", { label: said.none, many: true, value: chosen.map((rule) => rule.id), choices: can.map((rule) => ({ id: rule.id, title: nameOf(rule) })), change: does.outOf })),
    cannot.map(({ rule, not }) => note("cross", "warning", `${nameOf(rule)}: ${said.cannot} ${whyNot(not, words)}`)),
    small(said.goes), small(said.stays),
    ui.row(ui.button(said.copy, does.copy, { main: true, off: !chosen.length })),
    isCopied && note("check", "working", said.copied),
    chosen.length > 0 && [ui.line(), title(said.seen), chosen.map((rule) => box(headOf(rule, "accent", nameOf), inFull(rule, words)))],
  ];
}

function inPage({ incoming, words, nameOf }, does) {
  const { in: said, form } = words;
  const { n, got, all, not, login, agent, logins, agents, asksLogin, asksAgent, wanted, room, canTake } = incoming;
  if (!all.length) {
    return [
      top(said.title, words, does),
      small(said.intro),
      ui.field(`import ${n}`, { wrap: true, label: said.field, hint: said.field, value: "", change: does.read }),
      Boolean(got) && note("cross", "warning", [got.rule && said.rule(got.rule), whyNot(got, words), said.nothing].filter(Boolean).join(" ")),
    ];
  }
  return [
    top(said.title, words, does),
    note("question", "warning", said.careful),
    small(said.off),
    ui.column({ gap: 3 }, small(said.which), ui.choice("import", { label: words.out.none, many: true, value: all.map((_, i) => String(i)).filter((id) => !not.includes(Number(id))), choices: all.map((rule, i) => ({ id: String(i), title: nameOf(rule) })), change: does.want })),
    all.map((rule, i) => box(headOf(rule, not.includes(i) ? "muted" : "accent", nameOf), not.includes(i) && small(said.not), inFull(rule, words))),
    ui.line(),
    asksLogin && choice("import account", form.account, login ?? undefined, logins.map((id) => ({ id, title: `@${id}` })), (id) => does.inAs({ login: id })),
    asksAgent && choice("import agent", form.newAgent, agents.some((one) => one.id === agent) ? agent : undefined, agents.map(({ id, name }) => ({ id, title: name })), (id) => does.inAs({ agent: id })),
    small(said.target),
    wanted.length > room && note("cross", "warning", said.room(room)),
    ui.row(ui.button(said.take(wanted.length), does.take, { main: true, off: !canTake })),
  ];
}

// ---- the ready texts ----

const labelled = (label, part) => ui.column({ gap: 3 }, small(label), part);

function readyPage({ ready, words }, does) {
  const { ready: said, problems } = words;
  const isPull = OF_GITHUB.includes(ready.kind);
  const notKept = (name) => Boolean(name) && note("cross", "warning", `${said.notKept} ${problems[name]}`);
  return [
    top(said.title, words, does),
    small(said.intro),
    choice("ready kind", said.kind, ready.kind, [...OF_GITHUB, ...OF_AGENTS].map((id) => ({ id, title: words.kinds[id] })), does.readyKind),
    labelled(said.text, ui.field(`ready text ${ready.id}`, { wrap: true, label: said.text, hint: said.text, value: ready.text, change: does.readyText })),
    notKept(ready.textProblem),
    ready.isOwn ? ui.row(ui.button(said.original, does.original)) : !ready.textProblem && small(said.isOriginal),
    isPull ? ui.column({ gap: 3 }, small(said.words), Object.entries(said.what).map(([word, about]) => small(`{${word}}: ${about}`))) : small(said.noWords),
    ui.line(),
    labelled(said.notice, ui.field(`ready notice ${ready.id}`, { wrap: true, label: said.notice, hint: said.notice, value: ready.notice, change: does.readyNotice })),
    notKept(ready.noticeProblem),
    small(`${said.empty} ${ready.noticeOriginal}`),
    small(said.whatWord),
  ];
}

// ---- trying ----

function would(step, { words, reason, agents, trial: { entry } }) {
  const trial = entry ? words.yes.will : words.trial;
  if (step.why) return note("cross", "warning", `${words.steps[step.kind]} · ${reason({ why: step.why, place: step.workspace })}`);
  const said = {
    send: () => trial.send(step.terminal.name), start: () => trial.start(agents.find((one) => one.id === step.agent)?.name ?? step.agent, step.workspace),
    add: () => trial.add(step.label), remove: () => trial.remove(step.label), again: () => trial.again, tell: () => trial.tell,
  }[step.kind]();
  return ui.column({ gap: 4 }, note(STEPS[step.kind], "text", said), Boolean(step.text) && written(step.text));
}

function trialPage(state, does) {
  const { trial, words, nameOf } = state;
  const { rule, isAsking, isNone, isGone, trouble, what, isEvent, isLeft, steps, entry, why } = trial;
  return [
    top(entry ? words.yes.title : words.trial.title, words, does),
    ui.row({ gap: 7 }, sign(rule.when.kind), ui.text(nameOf(rule), { weight: "bold", cut: true, grow: true })),
    Boolean(isAsking) && note("clock", "muted", words.trial.asking),
    Boolean(trouble) && note("cross", "warning", troubleOf(trouble, words)),
    Boolean(isGone) && note("pause", "warning", words.rests(rule.login)),
    Boolean(isNone) && note("find", "muted", isOfGitHub(rule) ? words.trial.none : words.trial.noAgent),
    Boolean(what) && [
      small(entry ? words.yes.with : words.trial.with),
      ui.column({ gap: 3 }, ui.text(what.pr ? `${what.pr.repository} #${what.pr.number}` : what.terminal.name, { weight: "bold", cut: true }), Boolean(what.pr) && small(what.pr.title, { cut: true })),
      isLeft ? note("people", "warning", words.trial.left) : [!isEvent && small(words.trial.isNot, { colour: "text" }), steps.map((step) => would(step, state))],
    ],
    Boolean(why) && note("cross", "warning", state.reason({ why })),
    Boolean(entry) && Boolean(what) && !steps.some((step) => step.why) && ui.row(ui.button(words.yes.do, does.agree, { main: true })),
    !isAsking && !(entry && what) && ui.text(words.trial.nothing, { colour: "muted" }),
  ];
}

// ---- all of it ----

const troubleOf = ([name, said], words) => [words[name], said].filter(Boolean).join(" ");
const PAGES = { out: outPage, in: inPage, ready: readyPage, list: listPage, new: newPage, edit: editPage, trial: trialPage, log: logPage };

export function draw(state, does) {
  const { accounts, troubles, page, words, rules } = state;
  return ui.scroll(
    { gap: 10, pad: 12, grow: true },
    page === "list" && accounts?.logins.length === 1 && !hasSeveral(state) && rules.some((rule) => rule.login) && ui.row({ gap: 6 }, ui.icon("people", { size: 13 }), ui.text(`@${accounts.logins[0]}`, { size: 12, cut: true })),
    page !== "trial" && troubles.map(({ login, trouble }) => note("cross", "warning", `${login && accounts?.logins.length > 1 ? `@${login}: ` : ""}${troubleOf(trouble, words)}`)),
    PAGES[page](state, does),
  );
}
