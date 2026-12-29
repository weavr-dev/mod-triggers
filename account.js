// Which login of `gh` a rule works for. No calls to Weavr here.

/** GitHub makes no difference between small and capital letters. */
export const isSameLogin = (a, b) => typeof a === "string" && typeof b === "string" && a.toLowerCase() === b.toLowerCase();

/** As `gh` writes it, for it tells capital letters apart and GitHub does not. `undefined` if it has none. */
export const inside = (logins, name) => logins.find((one) => isSameLogin(one, name));

/** The login of a new rule: the one that Weavr uses if `gh` has it, else the one that `gh` uses by itself. */
export const usual = ({ logins, active }, ofWeavr) => inside(logins, ofWeavr) ?? inside(logins, active) ?? logins[0] ?? null;
