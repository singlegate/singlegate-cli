/** how `env set --secret` takes a secret's value, for its errors and help */
export const SECRET_VALUE_WAYS =
  "Give the value with --from-file <path>, on stdin (`… | singlegate env set NAME --secret`), or at the prompt.";

/** what a database's or store's `info` says when no workload in its stamp receives its variables */
export const NO_VARIABLE_CONSUMERS = "none in this stamp";

/** how `env list` shows a secret with no value, which a copy of a stamp leaves until someone sets it */
export const MISSING_SECRET_VALUE = "(missing)";

/** versions the history lists */
export const HISTORY_LIMIT = 20;
