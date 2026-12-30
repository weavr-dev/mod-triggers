// Whether what was not done can be tried again, and what has to be kept for that. No calls to Weavr
// here.
import { isSameLogin } from "./account.js";
import { isNumber, isPlace } from "./rules.js";

/** The step was surely not done, and a moment later it can be otherwise. A no of the person stays
 * one, and what GitHub refused or nobody knows is not done a second time. */
const PASSES = ["notFree", "notOpen", "nobody", "noWorkspace", "agentGone", "noStart", "login", "unasked", "noStore", "yes"];
/** What the app says when it did nothing for such a reason. What is not known here may have been done. */
const APP_PASSES = /no such terminal|terminal is gone|no agent in this terminal|wait already|requests at once|was not started|no such workspace|an hour go|an hour are started|mods started are open/i;

/** Why the app gave no line and started nobody, as a step says it. */
export function refused(said) {
  if (/said no/i.test(said)) return { why: "saidNo" };
  if (/not free/i.test(said)) return { why: "notFree" };
  if (/nobody knows/i.test(said)) return { why: "unsure" };
  return { why: "app", said };
}

/** Of the steps of a rule: other ones, or another order, give another one. Short, for the texts are long. */
export function mark(then) {
  let sum = 0x811c9dc5;
  for (const sign of JSON.stringify(then)) sum = Math.imul(sum ^ sign.codePointAt(0), 0x01000193) >>> 0;
  return sum.toString(36);
}

/** What an entry of the log needs beside what it shows. */
export const whatIsKept = (rule, { pr, terminal, event }) => ({
  rule: rule.id, login: rule.login, steps: mark(rule.then), event: { key: event.key, at: event.at, isStranger: event.isStranger },
  ...(pr && { pr: { repository: pr.repository, number: pr.number, oid: pr.oid, state: pr.state } }), ...(terminal && { terminal: { id: terminal.id, name: terminal.name, workspace: terminal.workspace } }),
});

/** How many steps of an entry were done. They are the first ones. */
export const doneOf = ({ steps }) => steps.filter((step) => step.did).length;

/** `rule`: the one of the entry as it is now, if it is still there. */
export function canTry({ kind, steps, again }, rule) {
  if (!rule || !again?.event || !(again.pr ? isPlace(again.pr.repository) && isNumber(again.pr.number) : again.terminal)) return false;
  if (rule.when.kind !== kind || !(rule.login === again.login || isSameLogin(rule.login, again.login))) return false;
  const not = steps.find((step) => step.why);
  if (!not || steps.some((step) => step.waits) || !(PASSES.includes(not.why) || (not.why === "app" && APP_PASSES.test(not.said ?? "")))) return false;
  // Where something was done already, the rest belongs to the steps as they were.
  return doneOf({ steps }) ? mark(rule.then) === again.steps : rule.then.length > 0;
}
