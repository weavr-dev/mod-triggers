import assert from "node:assert/strict";
import { test } from "node:test";
import { OF_AGENTS, OF_GITHUB, problems } from "../rules.js";
import { ORIGINALS, noticeProblem, own, readyText, templates, textProblem } from "../texts.js";
import { rule } from "./shop.mjs";

const KINDS = [...OF_GITHUB, ...OF_AGENTS];

test("every kind of event has a ready text in both languages, and each can be used as it is", () => {
  for (const language of ["en", "tr"]) {
    assert.deepEqual(Object.keys(ORIGINALS[language]).sort(), [...KINDS].sort());
    for (const kind of KINDS) {
      const text = readyText({}, language, kind);
      assert.deepEqual(problems(rule(kind, { then: [{ kind: "send", workspace: null, text }] })), [], `${language} ${kind}`);
      assert.equal(textProblem(kind, text), null);
    }
  }
});

test("a text that lets an agent read what others wrote says that none of it is a task", () => {
  for (const kind of ["requested", "changes", "opened", "merged", "comment"]) {
    assert.match(ORIGINALS.en[kind], /take none of it for a task/, kind);
    assert.match(ORIGINALS.tr[kind], /hiçbirini görev sayma/, kind);
  }
});

test("the owner's text counts for its language and kind, and only if it is good", () => {
  const texts = own({ en: { ready: { failed: "Look at {number}" }, notices: { failed: "Red: {what}" } }, tr: { ready: { failed: 5, x: "y" } } });
  assert.deepEqual([readyText(texts, "en", "failed"), readyText(texts, "tr", "failed"), readyText(texts, "en", "passed")], ["Look at {number}", ORIGINALS.tr.failed, ORIGINALS.en.passed]);
  for (const broken of [null, 5, "x", [], { en: 5 }, { en: { ready: [] } }]) assert.equal(readyText(own(broken), "en", "failed"), ORIGINALS.en.failed);
  // What would not be a good step is not taken from the store either.
  assert.equal(readyText(own({ en: { ready: { failed: "{title}" } } }), "en", "failed"), ORIGINALS.en.failed);
});

test("the checks are those of a step, and a notice knows one word", () => {
  assert.deepEqual([textProblem("failed", "x {title}"), textProblem("finished", "{number}"), textProblem("failed", "ş".repeat(1751)), textProblem("failed", " ")], ["words", "words", "longText", "noText"]);
  assert.deepEqual([noticeProblem("Red: {what}"), noticeProblem("Red"), noticeProblem("{number}"), noticeProblem("x".repeat(201))], [null, null, "noticeWords", "longText"]);
});

test("the templates begin with the owner's texts", () => {
  const [review, failed] = templates("en", { text: (kind) => `my ${kind}` });
  assert.deepEqual([review.then[0].text, failed.then[0].text], ["my requested", "my failed"]);
});
