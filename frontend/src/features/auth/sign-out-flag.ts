const KEY = "ledgerx.signed-out";

/**
 * Remembers in this tab that the user signed out. It survives a reload, which would otherwise start a demo session for
 * somebody who has just left.
 */
export const signOutFlag = {
  isSet: () => sessionStorage.getItem(KEY) !== null,
  set: () => sessionStorage.setItem(KEY, "true"),
  clear: () => sessionStorage.removeItem(KEY),
};
