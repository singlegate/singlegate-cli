/** the global flag that turns questions off: a missing value is then an error that names it, as in a script */
export const NO_INPUT_FLAG = "--no-input";

/** what stands for a secret's value in the command printed after an interactive run; the value itself is never printed */
export const SECRET_PLACEHOLDER = "<secret>";

/** the name the CLI is run by, which starts the command printed after an interactive run */
export const CLI_COMMAND_NAME = "singlegate";

/** the flag that answers a confirmation without a question */
export const CONFIRM_FLAG = "--yes";

/** the exit status of a process stopped by Ctrl-C, for a question that was cancelled */
export const CANCELLED_EXIT = 130;

/** the exit status of a command stopped by Ctrl-C while it waited on the platform */
export const INTERRUPTED_EXIT = 130;

/** the word that ends a command line's options: every word after it is an argument, taken as it is */
export const END_OF_OPTIONS = "--";

/** options a searchable list shows at once; typing narrows the rest */
export const SELECT_PAGE_SIZE = 12;

/** how Singlegate's own stamps are marked where a stamp is chosen, as in the console */
export const PLATFORM_CLOUD_NAME = "Singlegate's cloud";

/** how the organization's own stamps are marked where a stamp is chosen, as in the console */
export const OWN_CLOUD_NAME = "Your cloud";

/** how many existing names an error lists when a given name matches none; the rest are counted */
export const LISTED_NAMES_LIMIT = 10;
