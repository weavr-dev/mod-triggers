// What counts as an event, and that it counts once. No calls to Weavr here.
import { doesMore, labelsIn, whoseOf } from "./rules.js";

const HOUR = 3600000;
/** What nobody has seen for so long is forgotten; it is too old to run anyway. */
const FORGET = 7 * 24 * HOUR;
export const TIMES = 10;

const nameOf = (pr) => `${pr.repository}#${pr.number}`;
/** Under this name it is kept that a rule started the checks of a commit again. */
export const checksOf = (pr) => `${nameOf(pr)} ${pr.oid}`;

/** The events of this kind that a pull request has now. `at`: `null` where GitHub did not say. */
export function eventsOf({ when: { kind, count } }, pr) {
  const one = (key, at, isStranger = false) => ({ key, at, isStranger: pr.isStranger || isStranger });
  if (kind === "merged") return pr.state === "merged" ? [one("merged", pr.merged)] : [];
  if (pr.state !== "open") return [];
  const each = (all) => all.map(({ id, at, isStranger }) => one(`${kind} ${id}`, at, isStranger));
  switch (kind) {
    case "requested": return each(pr.requests.slice(-1));
    case "approvals": return pr.approvals.length >= count ? [one(`approvals ${count} ${pr.oid}`, pr.approvals[count - 1])] : [];
    case "changes": return each(pr.wishes);
    case "comment": return each(pr.comments);
    case "opened": return [one("opened", pr.created)];
    case "failed": return ["FAILURE", "ERROR"].includes(pr.checks) ? [one(`failed ${pr.oid}`, null)] : [];
    case "passed": return pr.checks === "SUCCESS" ? [one(`passed ${pr.oid}`, null)] : [];
    default: return [];
  }
}

/** Whether a rule is about this repository, and about pull requests of this person. */
export function isPlaceOf(rule, pr) {
  const whose = whoseOf(rule);
  return (rule.where.repositories?.includes(pr.repository) ?? true) && (whose === "both" || (whose === "mine") === pr.own);
}
/** Of several labels one is enough, to run and to be left out. */
export function hasLabels({ where }, pr) {
  const has = (label) => pr.labels.includes(label.toLowerCase());
  const [some, none] = [labelsIn(where.with), labelsIn(where.without)];
  return (!some.length || some.some(has)) && !none.some(has);
}
export const fits = (rule, pr) => isPlaceOf(rule, pr) && hasLabels(rule, pr);

/** People from outside write what an agent would read, and a label can start checks with their code. */
export const isLeftOut = (rule, event) => event.isStranger && !rule.where.strangers && doesMore(rule);

/** Whether its time is one at which the rule was at work, and not long ago. */
export const isInTime = (rule, at, now) => at >= rule.since && at >= now - HOUR;

const tidy = (seen, now) => Object.fromEntries(Object.entries(seen).filter(([, at]) => at > now - FORGET));

/**
 * What runs now. `memory` has for each rule what it has seen; a rule without one was made or turned
 * on just now, and what is there now is where it starts from. `caused`: the commits whose checks a
 * rule started again. `all`: the rules whose memory stays. `out`: what runs not, because somebody
 * from outside is behind it, and `left` how much that is.
 */
export function look({ rules, prs, memory, now, caused, all = rules.map((rule) => rule.id) }) {
  const next = Object.fromEntries(Object.entries(memory).filter(([id]) => all.includes(id)));
  // Not to the millisecond, so that a look at which nothing happened changes nothing in it.
  const hour = Math.floor(now / HOUR) * HOUR;
  const [runs, out, left] = [[], [], {}];
  for (const rule of rules) {
    const before = memory[rule.id];
    const seen = tidy(Object.fromEntries(Object.entries(before ?? {}).filter(([key]) => !key.startsWith("still "))), now);
    for (const pr of prs.filter((one) => isPlaceOf(rule, one))) {
      for (const event of eventsOf(rule, pr)) {
        const key = `${nameOf(pr)} ${event.key}`;
        const isNew = before && !(key in seen);
        // Between two checks nothing may run for a moment, and then all of them seem to have passed.
        if (isNew && rule.when.kind === "passed" && !(`still ${key}` in before)) {
          seen[`still ${key}`] = hour;
          continue;
        }
        // Whatever comes of it, it is over: a label that comes later does not bring it back.
        seen[key] = hour;
        if (!isNew || !hasLabels(rule, pr) || (event.at !== null && !isInTime(rule, event.at, now))) continue;
        if (["failed", "passed"].includes(rule.when.kind) && checksOf(pr) in caused) continue;
        if (!isLeftOut(rule, event)) runs.push({ rule, pr, event });
        else {
          out.push({ rule, pr, event });
          left[rule.id] = (left[rule.id] ?? 0) + 1;
        }
      }
    }
    next[rule.id] = seen;
  }
  return { runs, out, left, memory: next };
}

export const recent = (times, now) => times.filter((at) => at > now - HOUR);
export const onlyOften = (times, now) => recent(times, now).length < TIMES;

/** For trying: the newest that fits, first of all one where it would run now. */
export function newest(rule, prs) {
  const all = prs.filter((pr) => fits(rule, pr)).sort((a, b) => b.updated - a.updated);
  const pr = all.find((one) => eventsOf(rule, one).length) ?? all[0];
  const event = pr && eventsOf(rule, pr).at(-1);
  return pr ? { pr, event: event ?? { key: "", at: null, isStranger: pr.isStranger }, isEvent: Boolean(event) } : null;
}

// ---- agents ----

const works = (state) => state === "working" || state === "background";
const hasStopped = (state) => state === "done" || state === "quiet";

/**
 * Who has finished since `before`, the states of the last look; `null` at the first one. `given`:
 * the terminals that work for a rule now, and until when they must have begun. The end of that work
 * is no event.
 */
export function finished(before, terminals, given, now) {
  const next = {};
  for (const { id, agent, state } of terminals) {
    const one = given[id];
    if (!one || !agent) continue;
    const hasBegun = one.hasBegun || works(state);
    if (!hasStopped(state) || (!hasBegun && now <= one.until)) next[id] = { ...one, hasBegun };
  }
  const isOver = ({ id, agent, state }) => agent && works(before?.get(id)) && hasStopped(state) && !given[id]?.hasBegun;
  return { ended: terminals.filter(isOver), given: next, states: new Map(terminals.map((one) => [one.id, one.state])) };
}

export const isWhere = ({ where }, { workspace }) => where.workspace === null || where.workspace === workspace;

/** Who has waited for the person as long as a rule says, once for each time. */
export function waited({ rules, terminals, memory, given, now }) {
  const [next, runs] = [{ ...memory }, []];
  const hour = Math.floor(now / HOUR) * HOUR;
  for (const rule of rules) {
    const before = memory[rule.id];
    const seen = tidy(before ?? {}, now);
    for (const terminal of terminals) {
      // Without a time nobody knows how long it is, and it may have been told before a restart.
      if (terminal.state !== "waiting" || !terminal.agent || !terminal.since || !isWhere(rule, terminal)) continue;
      const at = terminal.since + rule.when.minutes * 60000;
      const key = `${terminal.id} ${terminal.since}`;
      if (at > now) continue;
      const isNew = before && !(key in seen);
      seen[key] = hour;
      if (isNew && isInTime(rule, at, now) && !(given[terminal.id] && doesMore(rule))) runs.push({ rule, terminal, event: { key, at, isStranger: false } });
    }
    next[rule.id] = seen;
  }
  return { runs, memory: next };
}
