// Stands in for the app: gives a mod its `weavr` and `ui`, keeps what it asked for, and says what
// its panel shows as text. It fails where the app fails: for an icon, a colour or a part that does
// not exist, for too many parts, and for a press that nobody made.
import { readFile } from "node:fs/promises";

const ICONS = new Set("close split plus find settings right down up column folder people question pin back terminal menu pull-request draft merged branch check cross clock comment tag bolt filter play pause bell bin".split(" "));
const COLOURS = new Set("text muted accent working warning danger border line screen base raised select chosen on-fill".split(" "));
const MOST_PARTS = 3000;
const DEEPEST = 40;
const AT_ONCE = 8;
const BETWEEN_NOTICES = 3000;
const tick = setImmediate;

const flat = (of) => of.flat(9);
const isLook = (value) => value !== null && typeof value === "object" && !Array.isArray(value) && !("is" in value);
const group = (is) => (...of) => (isLook(of[0]) ? { ...of[0], is, of: flat(of.slice(1)) } : { is, of: flat(of) });

export const ui = {
  column: group("column"), row: group("row"), scroll: group("scroll"),
  text: (text, how = {}) => ({ ...how, is: "text", text: String(text ?? "") }),
  badge: (text, how = {}) => ({ ...how, is: "badge", text: String(text ?? "") }),
  button: (text, press, how = {}) => ({ ...how, is: "button", text: String(text ?? ""), press }),
  icon: (name, how = {}) => ({ ...how, is: "icon", name }),
  sign: (state) => ({ is: "sign", state }),
  bar: (value, how = {}) => ({ ...how, is: "bar", value }),
  field: (id, how = {}) => ({ ...how, is: "field", id }),
  switch: (label, on, press) => ({ is: "switch", label, on, press }),
  choice: (id, how = {}) => ({ ...how, is: "choice", id }),
  ring: (parts, how = {}) => ({ ...how, is: "ring", parts }),
  bars: (bars, how = {}) => ({ ...how, is: "bars", bars }),
  line: () => ({ is: "line" }),
  space: () => ({ is: "space" }),
};

const STATES = ["waiting", "working", "background", "done", "quiet"];
const isColour = (name) => COLOURS.has(name) || /^#[0-9a-f]{6}$/i.test(name);
/** What the mod asks its owner for. The app gives nothing beyond that. */
const MAY = JSON.parse(await readFile(new URL("../mod.json", import.meta.url), "utf8")).permissions;
const wrong = (why) => { throw new Error(why); };
const longest = (text) => Math.max(0, ...text.split(/\s+/).map((word) => word.length));

/** Checks a part as the app does and says how narrow it can become, in the lengths of a panel. */
function check(part, depth, count) {
  count.n += 1;
  if (count.n > MOST_PARTS) wrong(`more than ${MOST_PARTS} parts in one view`);
  if (depth > DEEPEST) wrong("too deep");
  if (part === null || typeof part === "boolean") return 0;
  if (typeof part === "string" || typeof part === "number") return longest(String(part)) * 7;
  if (part === undefined || !("is" in part)) wrong(`not a part: ${JSON.stringify(part)}`);
  for (const name of ["colour", "back", "border"]) if (part[name] !== undefined && !isColour(part[name])) wrong(`${part[name]} is not a colour`);
  // Each piece of a picture is drawn, so each counts.
  count.n += part.is === "ring" ? part.parts.length : part.is === "bars" ? part.bars.length : 0;
  // The app passes over an order anywhere else, and then nothing can be moved.
  if (part.order !== undefined && (part.is !== "column" || typeof part.order !== "function")) wrong("only a column has an order");
  const size = (part.size ?? 13) * 0.56;
  switch (part.is) {
    case "column": case "scroll": case "row": {
      const all = part.of.map((inner) => check(inner, depth + 1, count));
      const shown = part.of.map((inner, i) => [inner, all[i]]).filter(([inner]) => inner !== null && typeof inner !== "boolean").map(([, width]) => width);
      const inner = part.is === "row" && !part.wrap ? shown.reduce((sum, width) => sum + width, 0) + (part.gap ?? 0) * Math.max(0, shown.length - 1) : Math.max(0, ...shown);
      return Math.max(part.width ?? 0, inner + 2 * (part.pad ?? 0) + (part.order && shown.length > 1 ? 20 : 0));
    }
    // A word that is longer than its line is broken by the app.
    case "text": return part.cut ? 24 : Math.min(longest(part.text), 26) * size;
    case "badge": return part.text.length * 6.2 + 16;
    case "button": return part.text.length * 7.2 + 22;
    case "icon": if (!ICONS.has(part.name)) wrong(`${part.name} is not an icon`); return part.press ? 26 : part.size ?? 16;
    case "sign": return 14;
    case "bar": return 20;
    case "field": return 80;
    case "switch": return longest(part.label) * 7 + 46;
    case "choice": {
      if (!part.choices?.length || part.choices.length > 200) wrong("a choice has between 1 and 200 choices");
      if (new Set(part.choices.map((one) => one.id).filter(Boolean)).size !== part.choices.length) wrong("the app leaves out a choice without an id of its own");
      const isThere = (id) => part.choices.some((one) => one.id === id);
      if (part.many !== undefined && part.many !== true) wrong("`many` is true or not there");
      if (part.many) {
        if (part.value !== undefined && !Array.isArray(part.value)) wrong(`the choice ${part.id} takes several: its value is a list`);
        // The app passes over them, and with the next tick they are lost.
        for (const id of part.value ?? []) if (!isThere(id)) wrong(`the choice ${part.id} has no ${id}`);
        if (new Set(part.value).size !== (part.value ?? []).length) wrong(`the choice ${part.id} has something twice`);
      } else if (part.value !== undefined && !isThere(part.value)) wrong(`the choice ${part.id} has no ${part.value}`);
      for (const row of part.choices) {
        for (const name of ["title", "group", "about"]) if (row[name] !== undefined && typeof row[name] !== "string") wrong(`the ${name} of a row is a text: ${JSON.stringify(row)}`);
        if (!row.title) wrong(`a row without a title: ${JSON.stringify(row)}`);
        if (row.colour !== undefined && !isColour(row.colour)) wrong(`${row.colour} is not a colour`);
        if (row.state !== undefined && !STATES.includes(row.state)) wrong(`${row.state} is not a state`);
        for (const name of Object.keys(row)) if (!["id", "title", "group", "about", "state", "colour"].includes(name)) wrong(`a row has no ${name}`);
      }
      if (typeof part.change !== "function") wrong("a choice changes something");
      return 110;
    }
    case "ring":
      if (part.parts.length > 12) wrong("a ring has at most 12 parts");
      part.parts.forEach((one) => (one.label && COLOURS.has(one.colour) && Number.isFinite(one.value)) || wrong(`part of a ring: ${JSON.stringify(one)}`));
      return part.size ?? 64;
    case "bars":
      if (part.bars.length > 60) wrong("at most 60 bars");
      part.bars.forEach((one) => (one.label && COLOURS.has(one.colour) && Number.isFinite(one.value)) || wrong(`a bar: ${JSON.stringify(one)}`));
      return part.bars.length * 4;
    case "line": case "space": return 0;
    default: return wrong(`${part.is} is not a part`);
  }
}

const isDrawn = (part) => part !== null && typeof part !== "boolean";
function words(part) {
  if (!isDrawn(part)) return "";
  if (typeof part !== "object") return String(part);
  switch (part.is) {
    case "row": return part.of.filter(isDrawn).map(words).filter(Boolean).join(" ").replaceAll("\n", " / ");
    case "column": case "scroll": return part.of.filter(isDrawn).map(words).filter(Boolean).join("\n");
    case "text": return part.text;
    case "badge": return `(${part.text})`;
    case "button": return `[${part.text}]${part.off ? "-" : ""}`;
    case "icon": return part.press ? `[${part.label}]` : `<${part.name}>`;
    case "sign": return `<${part.state}>`;
    case "switch": return `[${part.on ? "x" : " "}] ${part.label}`;
    case "field": return `[${part.label ?? part.hint}: ${part.now ?? part.value ?? ""}]`;
    case "choice": return part.many ? `${part.label}: ${part.choices.filter((one) => part.value?.includes(one.id)).map((one) => one.title).join(", ")}` : `${part.label}: ${part.choices.find((one) => one.id === part.value)?.title ?? ""}`;
    case "ring": return `ring ${part.text}: ${part.parts.map((one) => `${one.label} ${one.value}`).join(", ")}`;
    case "bars": return `bars ${part.bars.map((one) => one.value).join(" ")}`;
    default: return "";
  }
}

const all = (part) => (part && typeof part === "object" ? [part, ...(part.of ?? []).flatMap(all)] : []);

/** Starts the mod in this folder. `exec(args, app, as)` answers for `gh`, `send(terminal, line)` for an
 * agent; `calls` has all that was asked, and `as` for which login each start of `gh` was. `login` is
 * that of Weavr, `accounts` what `gh` has; an error in its place is what it fails with. With `agents` the app can start agents; as
 * in the app the list may be empty for a moment and is filled later. */
export async function start({ now, language = "en", settings = {}, store = {}, terminals = [], workspace = null, exec, send = () => true, agents = null, login = "deniz", accounts = { logins: ["deniz"], active: "deniz" }, more = {} }) {
  const hears = { terminals: [], command: [], settings: [], login: [] };
  const app = { calls: [], as: [], login, accounts, store: new Map(Object.entries(store)), language, settings, terminals, agents, now, said: [] };
  let [draw, pressed, timers, number, outside, noticed] = [null, false, [], 0, 0, -Infinity];
  const call = (name, ...about) => { app.calls.push([name, ...about]); return Promise.resolve(true); };
  const byPress = (name) => (...about) => (pressed ? call(name, ...about) : wrong(`${name} without a press`));
  /** A field keeps what stands in it for as long as its id is drawn: another `value` changes nothing. */
  let typed = new Map();
  const view = () => {
    const tree = draw();
    const fields = all(tree).filter((part) => part.is === "field");
    typed = new Map(fields.map((part) => [part.id, typed.get(part.id) ?? part.value ?? ""]));
    fields.forEach((part) => { part.now = typed.get(part.id); });
    return tree;
  };
  globalThis.ui = Object.freeze(ui);
  globalThis.weavr = Object.freeze({
    get language() { return app.language; },
    view: (how) => { draw = how; },
    on: (what, how) => { hears[what].push(how); return () => {}; },
    terminals: () => structuredClone(app.terminals),
    workspace: () => workspace,
    settings: () => structuredClone(app.settings),
    store: {
      get: (key, otherwise = null) => (app.store.has(key) ? structuredClone(app.store.get(key)) : otherwise),
      set: (key, value) => { app.store.set(key, JSON.parse(JSON.stringify(value ?? null))); return call("keep", key); },
      remove: (key) => { app.store.delete(key); return call("keep", key); },
      keys: () => [...app.store.keys()],
    },
    go: byPress("go"), open: byPress("open"), copy: byPress("copy"),
    notify: async (title, body = "") => {
      if (app.now - noticed < BETWEEN_NOTICES) wrong("a notice was shown a moment ago");
      noticed = app.now;
      return call("notify", title, body);
    },
    send: async (terminal, line, ...how) => { app.calls.push(["send", terminal.id ?? terminal, line, ...how]); return send(terminal.id ?? terminal, line, app); },
    login: () => (MAY.logins ? app.login : wrong("the permission `logins` is missing")),
    logins: async () => {
      if (!MAY.logins) wrong("the permission `logins` is missing");
      app.calls.push(["logins"]);
      if (app.accounts instanceof Error) throw app.accounts;
      return structuredClone(app.accounts);
    },
    exec: async (program, args, { as } = {}) => {
      if (!MAY.run?.includes(program) || (as !== undefined && !MAY.logins)) wrong("a permission is missing");
      if (outside >= AT_ONCE) wrong(`more than ${AT_ONCE} requests at once`);
      outside += 1;
      app.calls.push([program, ...args]);
      app.as.push([args[0], as]);
      // It tells capital letters apart.
      if (as !== undefined && !app.accounts.logins?.includes(as)) { outside -= 1; wrong("`gh` has no such login"); }
      try { return await exec(args, app, as); } finally { outside -= 1; }
    },
    ...(agents && { agents: () => structuredClone(app.agents), start: async (how) => { app.calls.push(["start", how]); return { id: `new${app.of("start").length}`, name: how.name }; } }),
    ...more,
  });
  globalThis.console = { ...globalThis.console, log: (...what) => app.said.push(what.join(" ")) };
  Date.now = () => app.now;
  const later = (every) => (how, wait = 0) => { timers.push({ id: ++number, at: app.now + Math.max(1000, wait), every: every && Math.max(1000, wait), how }); return number; };
  const stop = (id) => { timers = timers.filter((one) => one.id !== id); };
  Object.assign(globalThis, { setTimeout: later(false), setInterval: later(true), clearTimeout: stop, clearInterval: stop });

  app.settle = async () => {
    for (let i = 0; i < 40; i += 1) await new Promise((done) => tick(done));
    if (draw) view();
  };
  /** Time goes by, one timer after the other. */
  app.pass = async (ms) => {
    const end = app.now + ms;
    for (;;) {
      const next = timers.filter((one) => one.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!next) break;
      app.now = next.at;
      if (next.every) next.at += next.every; else stop(next.id);
      next.how();
      await app.settle();
    }
    app.now = end;
  };
  app.tree = () => view();
  app.shows = () => {
    const tree = view();
    app.count = { n: 0 };
    app.least = check(tree, 0, app.count);
    return words(tree);
  };
  const press = async (how, value) => { pressed = true; try { how(value); } finally { pressed = false; } await app.settle(); };
  const nameOf = (part) => part.label ?? part.text ?? words(part);
  /** Presses what is called so, or begins so. */
  app.press = async (name, nth = 0) => {
    const can = all(view()).filter((part) => part.press && !part.off);
    const fits = can.filter((part) => nameOf(part) === name);
    const part = (fits.length ? fits : can.filter((one) => nameOf(one).includes(name)))[nth] ?? wrong(`nothing to press is called ${name}: ${can.map(nameOf).join(" | ")}`);
    await press(part.press, part.is === "switch" ? !part.on : null);
  };
  const choiceOf = (id, many) => all(view()).find((part) => part.is === "choice" && part.id === id && Boolean(part.many) === many) ?? wrong(`no such choice: ${id}`);
  app.choose = (id, value) => {
    const part = choiceOf(id, false);
    if (!part.choices.some((one) => one.id === value)) wrong(`the choice ${id} has no ${value}`);
    return press(part.change, value);
  };
  /** Ticks a row of a choice that takes several, or takes the tick away. */
  app.tick = (id, value) => {
    const { choices, value: now = [], change } = choiceOf(id, true);
    if (!choices.some((one) => one.id === value)) wrong(`the choice ${id} has no ${value}`);
    return press(change, choices.map((one) => one.id).filter((one) => (one === value) !== now.includes(one)));
  };
  /** Drags what is drawn at `from` to `to`. */
  app.drag = (from, to) => {
    const part = all(view()).find((one) => one.order) ?? wrong("nothing has an order");
    const count = part.of.filter(isDrawn).length;
    if (count < 2 || from >= count || to >= count || from === to) wrong(`there is nothing to drag from ${from} to ${to}`);
    return press(({ from, to }) => part.order(from, to), { from, to });
  };
  app.type = (id, text) => {
    const part = all(view()).find((one) => one.is === "field" && one.id === id) ?? wrong(`no such field: ${id}`);
    typed.set(id, text);
    return press(part.change, text);
  };
  app.parts = (is) => all(view()).filter((part) => part.is === is);
  app.hear = async (what, value) => { hears[what].forEach((how) => how(value)); await app.settle(); };
  app.of = (name) => app.calls.filter((one) => one[0] === name).map((one) => one.slice(1));
  await import(`../main.js?${app.id = Math.random()}`);
  await app.settle();
  return app;
}
