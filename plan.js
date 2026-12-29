// What a rule would do for one event, step by step, without doing it. Trying a rule shows this, and
// running it does this. No calls to Weavr here.
import { isSameLogin } from "./account.js";
import { eventsOf, hasLabels, isLeftOut } from "./events.js";
import { fill, isEither, isTooLong } from "./rules.js";

// Who is free gets a line first. One that waits for the person is the last to be disturbed.
const FREE = ["done", "quiet", "background"];
const ORDER = [...FREE, "working", "waiting"];
const isSame = (a, b) => a?.toLowerCase() === b?.toLowerCase();

/** `what`: a pull request in `pr`, or an agent in `terminal`. */
function where(step, { pr, terminal }) {
  return step.workspace ?? (pr ? pr.repository.split("/")[1] : terminal.workspace);
}

/** The terminal of the agent that the owner chose. One that was opened anew has another id. */
export function chosen({ id, name, workspace }, terminals) {
  const open = terminals.filter((one) => one.agent).sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state));
  return open.find((one) => one.id === id) ?? open.find((one) => one.name === name && isSame(one.workspace, workspace));
}

function planOne(step, what, { terminals, workspaces, agents, canStart, taken }) {
  const { kind } = step;
  if (kind === "add" || kind === "remove") return { kind, label: step.label };
  if (kind !== "send" && kind !== "start") return { kind };
  const to = step.to && chosen(step.to, terminals);
  if (to) {
    const { text, why = isTooLong("send", text) && "longText" } = fill(step.text, what.pr ?? null);
    return why ? { kind: "send", workspace: to.workspace, why } : { kind: "send", workspace: to.workspace, terminal: to, text };
  }
  if (step.to && kind === "send") return { kind, workspace: step.to.name, why: "notOpen" };
  // Without a chosen workspace it is the one named like a repository in which the owner may write.
  if (step.workspace === null && what.pr && !what.pr.write) return { kind, workspace: what.pr.repository, why: "notYours" };
  const workspace = where(step, what);
  if (kind === "start" && !canStart) return { kind, workspace, why: "noStart" };
  const { text, why } = fill(step.text, what.pr ?? null);
  if (why) return { kind, workspace, why };
  if (isTooLong(kind, text)) return { kind, workspace, why: "longText" };
  const open = terminals.filter((one) => one.agent && isSame(one.workspace, workspace)).sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state));
  if (kind === "send") return open.length ? { kind, workspace, terminal: open[0], text } : { kind, workspace, why: "nobody" };
  // Without the one that was chosen it is a new one, and nobody else is disturbed.
  const free = isEither(step) && !step.to && !isTooLong("send", text) && open.find((one) => FREE.includes(one.state) && !taken.has(one.id));
  // From here on it is a line like any other.
  if (free) return { kind: "send", workspace, terminal: free, text };
  const there = workspaces.find((name) => isSame(name, workspace));
  if (!there) return { kind, workspace, why: "noWorkspace" };
  if (!agents.some((one) => one.id === step.agent)) return { kind, workspace, why: "agentGone" };
  return { kind, workspace: there, agent: step.agent, name: what.pr ? `${what.pr.repository.split("/")[1]} #${what.pr.number}` : workspace, text };
}

/** `taken` in the context: the terminals for which a line is on its way. They are free no more, and
 * neither is one that gets the line of an earlier step. */
export function plan({ then }, what, context) {
  const taken = new Set(context.taken);
  return then.map((step) => {
    const planned = planOne(step, what, { ...context, taken });
    if (planned.terminal) taken.add(planned.terminal.id);
    return planned;
  });
}

/** Why something at GitHub is not changed after all, asked right before it. `done`: the steps this
 * rule has done already; a label it goes by can have been one of them. `isAgain`: a rule started
 * the checks of this commit again, so they have not failed any more. */
export function notNow(rule, { pr: was, event }, { me, pr }, { done = [], isAgain = false } = {}) {
  if (!isSameLogin(me, rule.login)) return "login";
  if (!pr) return "gone";
  const isSame = ["failed", "passed"].includes(rule.when.kind) && pr.state === was.state && pr.oid === was.oid;
  const still = eventsOf(rule, pr).find((one) => one.key === event.key) ?? (isAgain && isSame ? { ...event, isStranger: event.isStranger || pr.isStranger } : null);
  if (!still) return "over";
  if (isLeftOut(rule, still)) return "stranger";
  return done.some((kind) => kind === "add" || kind === "remove") || hasLabels(rule, pr) ? null : "labels";
}
