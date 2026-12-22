import { checkbox, confirm, input, password, search } from "@inquirer/prompts";
import { CANCELLED_EXIT, SELECT_PAGE_SIZE } from "../constants/inputs";
import { CliError } from "../errors";
import type { PromptChoice, Prompter } from "../inputs/prompter";

/** questions are drawn on stderr, so stdout stays clean for the command's own output */
const PROMPT_CONTEXT = { output: process.stderr };

/** the name of the error a prompt rejects with when the person presses Ctrl+C */
const EXIT_PROMPT_ERROR = "ExitPromptError";

/** an answer must hold something: an empty line names nothing */
const notEmpty = (answer: string) =>
  answer.trim().length > 0 || "Type a value.";

/** a choice as the prompt library takes it */
function toPromptChoice(choice: PromptChoice) {
  return {
    value: choice.value,
    name: choice.label,
    disabled: choice.unavailable ?? false,
  };
}

/** the choices whose label or value holds what was typed, in their own order, each answering with itself */
function narrowed<Option extends PromptChoice>(
  choices: Option[],
  typed: string | undefined,
) {
  const wanted = (typed ?? "").trim().toLowerCase();
  return choices
    .filter(
      (choice) =>
        choice.label.toLowerCase().includes(wanted) ||
        choice.value.toLowerCase().includes(wanted),
    )
    .map((choice) => ({ ...toPromptChoice(choice), value: choice }));
}

/** runs one question; Ctrl+C ends the command as an interrupted one, with nothing done */
async function asked<Answer>(question: () => Promise<Answer>): Promise<Answer> {
  try {
    return await question();
  } catch (error) {
    if (error instanceof Error && error.name === EXIT_PROMPT_ERROR) {
      throw new CliError("Cancelled; nothing was done.", CANCELLED_EXIT);
    }
    throw error;
  }
}

/**
 * the questions as the terminal asks them. Whether a question may be asked at all is the caller's to decide
 * (CommandInputs: a terminal on both ends and no --no-input); nothing here is reached without one
 */
export const terminalPrompter: Prompter = {
  select: <Option extends PromptChoice>(question: string, choices: Option[]) =>
    asked(() =>
      search<Option>(
        {
          message: question,
          pageSize: SELECT_PAGE_SIZE,
          source: (typed) => narrowed(choices, typed),
        },
        PROMPT_CONTEXT,
      ),
    ),
  selectMany: (question, choices) =>
    asked(() =>
      checkbox(
        {
          message: question,
          pageSize: SELECT_PAGE_SIZE,
          choices: choices.map(toPromptChoice),
          required: true,
        },
        PROMPT_CONTEXT,
      ),
    ),
  text: (question) =>
    asked(async () =>
      (
        await input({ message: question, validate: notEmpty }, PROMPT_CONTEXT)
      ).trim(),
    ),
  secret: (question) =>
    asked(() =>
      password(
        { message: question, mask: false, validate: notEmpty },
        PROMPT_CONTEXT,
      ),
    ),
  confirm: (question) =>
    asked(() => confirm({ message: question, default: false }, PROMPT_CONTEXT)),
};
