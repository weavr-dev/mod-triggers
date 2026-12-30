// Rules as a text that one person gives another. What comes in was written by somebody else and ends
// up in front of an agent, so only what is known here is taken, and one thing that is not refuses all
// of it. No calls to Weavr here.
import { EMPTY, OF_AGENTS, OF_GITHUB, STEPS, isAtGitHub, isLabel, isOfGitHub, isPlace, labelsIn, problems } from "./rules.js";

const MARK = "weavr-triggers";
const VERSION = 1;
const LONGEST_NAME = 100;
const MOST_NAMES = 100;
const MOST_LABELS = 50;
export const MOST_RULES = 30;
export const MOST_SIGNS = 200000;
export const COUNTS = [1, 2, 3, 4, 5, 6];
export const MINUTES = [2, 5, 10, 15, 30, 60];
const WHOSE = ["mine", "others", "both"];

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const flat = (text) => text.replace(/\s+/g, " ").trim();

// ---- out ----

const stepOut = ({ kind, text, open, label }) => ({ kind, ...((kind === "send" || kind === "start") && { text: flat(text) }), ...(kind === "start" && { open: open === true }), ...((kind === "add" || kind === "remove") && { label }) });

/** What a rule is about, and nothing of whose it is: no account, no terminal, no workspace, no
 * agent, no memory, and not that it takes people from outside. */
function ruleOut(rule) {
  const { name, when: { kind, count, minutes }, where: { repositories, whose, with: has, without }, then } = rule;
  return {
    name: [...flat(name)].slice(0, LONGEST_NAME).join("").trim(),
    when: { kind, ...(kind === "approvals" && { count }), ...(kind === "waited" && { minutes }) },
    ...(isOfGitHub(rule) && { where: { repositories, whose, with: has, without } }),
    then: then.map(stepOut),
  };
}
/** One line, for a field of the app takes one. */
export const asText = (rules) => JSON.stringify({ [MARK]: VERSION, rules: rules.map(ruleOut) });

// ---- in ----

class Refused extends Error {
  constructor(why, problem) { super(why); this.about = { why, ...(problem && { problem }) }; }
}
const refuse = (why, problem) => { throw new Refused(why, problem); };
const need = (isSo) => { if (!isSo) refuse("value"); };
function only(value, names) {
  need(isObject(value));
  if (Object.keys(value).some((name) => !names.includes(name))) refuse("field");
}

/** A sign that nobody sees, or that turns the order of the others: the agent would read it and the
 * person would not. What joins two pictures to one is none. */
function seen(text) {
  need(typeof text === "string");
  const without = text.replace(/(?<=[\p{Extended_Pictographic}\p{Emoji_Modifier}\ufe0f])\u200d(?=\p{Extended_Pictographic})/gu, "").replace(/(?<=\p{Emoji})\ufe0f/gu, "");
  if (/[\p{C}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\u2800]/u.test(without)) refuse("unseen");
  return text;
}
const words = (text) => { need(typeof text === "string"); return flat(seen(text.replace(/[\t\n\r]/g, " "))); };

function listOfLabels(value) {
  const all = Array.isArray(value) ? value : [value];
  need(all.length <= MOST_LABELS && all.every((label) => typeof label === "string"));
  all.forEach(seen);
  need(value === "" || (all.length > 0 && all.every(isLabel)));
  return Array.isArray(value) ? [...new Set(labelsIn(value))] : value;
}

function stepIn(step) {
  need(isObject(step) && STEPS.includes(step.kind));
  const { kind } = step;
  only(step, ["kind", ...(kind === "send" || kind === "start" ? ["text"] : []), ...(kind === "start" ? ["open"] : []), ...(isAtGitHub(step) && kind !== "again" ? ["label"] : [])]);
  if (kind === "send") return { kind, workspace: null, text: words(step.text) };
  if (kind === "start") {
    need(typeof step.open === "boolean");
    return { kind, open: step.open, agent: "", workspace: null, text: words(step.text) };
  }
  return "label" in step ? { kind, label: seen(step.label) } : { kind };
}

function whereIn(where) {
  only(where, ["repositories", "whose", "with", "without"]);
  const { repositories, whose } = where;
  need(WHOSE.includes(whose));
  need(repositories === null || (Array.isArray(repositories) && repositories.length <= MOST_NAMES && repositories.every(isPlace) && new Set(repositories).size === repositories.length));
  return { ...EMPTY.where, repositories, whose, with: listOfLabels(where.with), without: listOfLabels(where.without) };
}

/** It is off and asks, whatever the text says, and has neither an account nor an agent. */
function ruleIn(from) {
  only(from, ["name", "when", "where", "then"]);
  need(isObject(from.when) && [...OF_GITHUB, ...OF_AGENTS].includes(from.when.kind) && Array.isArray(from.then));
  const { kind } = from.when;
  only(from.when, ["kind", ...(kind === "approvals" ? ["count"] : []), ...(kind === "waited" ? ["minutes"] : [])]);
  if (kind === "approvals") need(COUNTS.includes(from.when.count));
  if (kind === "waited") need(MINUTES.includes(from.when.minutes));
  const isPull = OF_GITHUB.includes(kind);
  if (!isPull && "where" in from) refuse("field");
  const name = words(from.name);
  need([...name].length <= LONGEST_NAME);
  const rule = { name, on: false, asks: true, login: null, when: { ...EMPTY.when, ...from.when }, where: isPull ? whereIn(from.where) : { ...EMPTY.where }, then: from.then.map(stepIn) };
  // What the person chooses here is no mistake of the text. With it in its place all else is looked at.
  const chosen = { ...rule, login: "x", then: rule.then.map((step) => (step.kind === "start" ? { ...step, agent: "x" } : step)) };
  const [problem] = problems(chosen);
  if (problem) refuse("problem", problem);
  return rule;
}

/** The `rules` in a text, or `why` not, and in which `rule` of it, from 1. There may be words
 * around it, as in a chat. */
export function fromText(text) {
  if (text.length > MOST_SIGNS) return { why: "long" };
  const from = text.search(/\{\s*"weavr-triggers"/);
  if (from < 0) return { why: /[\u201c\u201d\u201e\u00ab\u00bb]\s*weavr-triggers/.test(text) ? "quotes" : "none" };
  let all = null;
  try { all = JSON.parse(text.slice(from, text.lastIndexOf("}") + 1)); } catch { return { why: "broken" }; }
  if (all[MARK] !== VERSION) return { why: "version" };
  let at = 0;
  try {
    only(all, [MARK, "rules"]);
    need(Array.isArray(all.rules));
    if (!all.rules.length) return { why: "none" };
    if (all.rules.length > MOST_RULES) return { why: "many" };
    return { rules: all.rules.map((rule, i) => { at = i + 1; return ruleIn(rule); }) };
  } catch (error) {
    if (!(error instanceof Refused)) throw error;
    return { ...error.about, ...(at && { rule: at }) };
  }
}

/** Why nobody could take this rule from a text, as `fromText` says it; `null` if they can. */
export function whyNotOut(rule) {
  const { why, problem } = fromText(asText([rule]));
  return why ? { why, problem } : null;
}
