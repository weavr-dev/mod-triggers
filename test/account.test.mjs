import assert from "node:assert/strict";
import { test } from "node:test";
import { inside, usual } from "../account.js";

test("a login is found whatever its capital letters, and written as `gh` does", () => {
  assert.deepEqual([inside(["Deniz", "elif"], "deniz"), inside(["deniz"], "deni"), inside(["deniz"], null), inside([], "deniz")], ["Deniz", undefined, undefined, undefined]);
});

test("a new rule is for the login of Weavr, else for the active one", () => {
  const gh = { logins: ["deniz", "elif"], active: "elif" };
  assert.deepEqual([usual(gh, "DENIZ"), usual(gh, "can"), usual(gh, null), usual({ ...gh, active: null }, null), usual({ logins: [], active: null }, "deniz")], ["deniz", "elif", "elif", "deniz", null]);
});
