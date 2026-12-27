// What a rule would do for one event, step by step, without doing it. Trying a rule shows this, and
// running it does this. No calls to Weavr here.
import { eventsOf, hasLabels, isLeftOut } from "./events.js";
import { fill, isTooLong } from "./rules.js";

// Who is free gets a line first. One that waits for the person is the last to be disturbed.
const FREE = ["done", "quiet", "background", "working", "waiting"];
const isSame = (a, b) => a?.toLowerCase() === b?.toLowerCase();

/** `what`: a pull request in `pr`, or an agent in `terminal`. */
function where(step, { pr, terminal }) {
  return step.workspace ?? (pr ? pr.repository.split("/")[1] : terminal.workspace);
}

function planOne(step, what, { terminals, workspaces, agents, canStart }) {
  const { kind } = step;
  if (kind === "add" || kind === "remove") return { kind, label: step.label };
  if (kind !== "send" && kind !== "start") return { kind };
  // Without a chosen workspace it is the one named like a repository in which the owner may write.
  if (step.workspace === null && what.pr && !what.pr.write) return { kind, workspace: what.pr.repository, why: "notYours" };
  const workspace = where(step, what);
  if (kind === "start" && !canStart) return { kind, workspace, why: "noStart" };
  const { text, why } = fill(step.text, what.pr ?? null);
  if (why) return { kind, workspace, why };
  if (isTooLong(kind, text)) return { kind, workspace, why: "longText" };
  if (kind === "send") {
    const [terminal] = terminals.filter((one) => one.agent && isSame(one.workspace, workspace)).sort((a, b) => FREE.indexOf(a.state) - FREE.indexOf(b.state));
    return terminal ? { kind, workspace, terminal, text } : { kind, workspace, why: "nobody" };
  }
  const there = workspaces.find((name) => isSame(name, workspace));
  if (!there) return { kind, workspace, why: "noWorkspace" };
  if (!agents.some((one) => one.id === step.agent)) return { kind, workspace, why: "agentGone" };
  return { kind, workspace: there, agent: step.agent, name: what.pr ? `${what.pr.repository.split("/")[1]} #${what.pr.number}` : workspace, text };
}

export const plan = (rule, what, context) => rule.then.map((step) => planOne(step, what, context));

/** Why something at GitHub is not changed after all, asked right before it. `done`: the steps this
 * rule has done already; a label it goes by can have been one of them. `isAgain`: a rule started
 * the checks of this commit again, so they have not failed any more. */
export function notNow(rule, { pr: was, event }, { me, pr }, { done = [], isAgain = false } = {}) {
  if (me !== rule.login) return "login";
  if (!pr) return "gone";
  const isSame = ["failed", "passed"].includes(rule.when.kind) && pr.state === was.state && pr.oid === was.oid;
  const still = eventsOf(rule, pr).find((one) => one.key === event.key) ?? (isAgain && isSame ? { ...event, isStranger: event.isStranger || pr.isStranger } : null);
  if (!still) return "over";
  if (isLeftOut(rule, still)) return "stranger";
  return done.some((kind) => kind === "add" || kind === "remove") || hasLabels(rule, pr) ? null : "labels";
}
